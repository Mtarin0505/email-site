import "server-only";
import { formatAddress, formatFullTime } from "@/lib/format";
import type { Email } from "@/lib/types";

/**
 * Builds the HTML and plain-text bodies of outgoing mail: the compose
 * editor's HTML plus, for replies and forwards, the original message.
 * Used by the sendEmail Server Action.
 */

export type OutgoingAttachment = {
  filename: string;
  /** base64. A raw Buffer would be JSON-encoded as a number array (~4x size). */
  content: string;
  contentType?: string;
  /** Set for inline images referenced from the HTML as cid:<contentId>. */
  contentId?: string;
};

const FONT_STACK = `-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif`;
const QUOTE_STYLE = "margin:0.5em 0 0 0.8ex;border-left:2px solid #d0d0d0;padding-left:1ex";
const MUTED = "color:#555555";

export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

/** Plain text as HTML, keeping line breaks. */
export function textToHtml(text: string): string {
  return escapeHtml(text).replace(/\r?\n/g, "<br>");
}

/**
 * Inline styles for the editor's HTML so it looks the same in mail clients
 * (which ignore the app's CSS) as it did in the editor: no paragraph margins,
 * so Enter is a new line; empty paragraphs keep their height.
 */
export function styleEditorHtml(fragment: string): string {
  return fragment
    // The editor keeps an empty paragraph at the end; don't send blank lines.
    .replace(/(?:<p>(?:\s|<br[^>]*>)*<\/p>)+\s*$/, "")
    .replace(/<p>\s*<\/p>/g, "<p><br></p>")
    .replace(/<p>/g, '<p style="margin:0">')
    .replace(/<(ul|ol)>/g, '<$1 style="margin:0.25em 0;padding-left:1.5em">')
    .replace(/<blockquote>/g, `<blockquote style="${QUOTE_STYLE}">`);
}

/**
 * Splits a full HTML document into its <style> blocks (for our <head>) and
 * the inside of <body>, dropping scripts and document-level tags.
 */
export function extractBody(html: string): { styles: string; body: string } {
  const clean = html
    .replace(/<script\b[\s\S]*?<\/script\s*>/gi, "")
    .replace(/<!--[\s\S]*?-->/g, "");
  const styles = (clean.match(/<style\b[\s\S]*?<\/style\s*>/gi) ?? []).join("\n");
  const bodyMatch = /<body\b[^>]*>([\s\S]*?)(?:<\/body\s*>|$)/i.exec(clean);
  const body = (bodyMatch ? bodyMatch[1] : clean)
    .replace(/<style\b[\s\S]*?<\/style\s*>/gi, "")
    .replace(/<\/?(?:html|head|body)\b[^>]*>/gi, "")
    .replace(/<(?:meta|base|link)\b[^>]*>/gi, "")
    .replace(/<title\b[\s\S]*?<\/title\s*>/gi, "");
  return { styles, body };
}

/** Rough plain text of an HTML body, for originals that have no text part. */
export function htmlToText(html: string): string {
  return extractBody(html)
    .body.replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(p|div|tr|h[1-6]|li|blockquote)>/gi, "\n")
    .replace(/<li\b[^>]*>/gi, "- ")
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/g, " ")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, "&")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/**
 * Gmail and Outlook don't show data: URI images, and Resend hands inbound
 * HTML over with inline images converted to data: URIs. Turn them back into
 * cid: references plus inline attachments so forwarded and quoted images
 * still display.
 */
export function dataImagesToCid(html: string): { html: string; images: OutgoingAttachment[] } {
  const images: OutgoingAttachment[] = [];
  const out = html.replace(
    /(\bsrc\s*=\s*)(["'])data:(image\/[a-z0-9.+-]+);base64,([a-z0-9+/=\s]+)\2/gi,
    (_m, attr: string, quote: string, type: string, data: string) => {
      const contentId = `img${images.length + 1}.${crypto.randomUUID()}@resend-mail`;
      const ext = type.split("/")[1].replace("jpeg", "jpg").replace(/\+.*$/, "");
      images.push({
        filename: `image-${images.length + 1}.${ext}`,
        content: data.replace(/\s+/g, ""),
        contentType: type,
        contentId,
      });
      return `${attr}${quote}cid:${contentId}${quote}`;
    },
  );
  return { html: out, images };
}

/** Bytes represented by a base64 string. */
export function base64Bytes(b64: string): number {
  const padding = b64.endsWith("==") ? 2 : b64.endsWith("=") ? 1 : 0;
  return Math.floor((b64.length * 3) / 4) - padding;
}

/** cid values referenced from the HTML (lowercased, without brackets). */
export function referencedCids(html: string): Set<string> {
  const found = new Set<string>();
  for (const m of html.matchAll(/cid:([^"'\s)>]+)/gi)) {
    found.add(m[1].replace(/^<|>$/g, "").toLowerCase());
  }
  return found;
}

export type Quote = {
  html: string;
  text: string;
  styles: string;
  /** Inline images that were data: URIs in the original. */
  images: OutgoingAttachment[];
};

/** The original message, quoted under a reply or attached below a forward. */
export function buildQuote(original: Email, mode: "reply" | "forward"): Quote {
  const hasHtml = Boolean(original.html?.trim());
  const extracted = hasHtml ? extractBody(original.html as string) : null;
  const converted = extracted ? dataImagesToCid(extracted.body) : null;
  const bodyHtml = converted ? converted.html : textToHtml(original.text);
  const bodyText = original.text.trim() || (hasHtml ? htmlToText(original.html as string) : "");
  const date = formatFullTime(original.createdAt);
  const from = formatAddress(original.from);

  if (mode === "reply") {
    return {
      html: `<div style="margin-top:1em"><div style="${MUTED}">On ${escapeHtml(date)}, ${escapeHtml(from)} wrote:</div><blockquote style="${QUOTE_STYLE}">${bodyHtml}</blockquote></div>`,
      text: `On ${date}, ${from} wrote:\n\n${bodyText
        .split("\n")
        .map((line) => `> ${line}`)
        .join("\n")}`,
      styles: extracted?.styles ?? "",
      images: converted?.images ?? [],
    };
  }

  const headerLines = [
    `From: ${from}`,
    `Date: ${date}`,
    `Subject: ${original.subject}`,
    `To: ${original.to.map(formatAddress).join(", ")}`,
    ...(original.cc.length ? [`Cc: ${original.cc.map(formatAddress).join(", ")}`] : []),
  ];
  return {
    html: `<div style="margin-top:1em"><div style="${MUTED}">---------- Forwarded message ----------<br>${headerLines
      .map(escapeHtml)
      .join("<br>")}</div><br>${bodyHtml}</div>`,
    text: `---------- Forwarded message ----------\n${headerLines.join("\n")}\n\n${bodyText}`,
    styles: extracted?.styles ?? "",
    images: converted?.images ?? [],
  };
}

/** The full HTML document sent to Resend. */
export function wrapDocument(contentHtml: string, styles = ""): string {
  return `<!DOCTYPE html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">${styles}</head><body style="margin:0;padding:0"><div style="font-family:${FONT_STACK};font-size:15px;line-height:1.6;color:#111111">${contentHtml}</div></body></html>`;
}
