import type { Attachment, Mailbox } from "@/lib/types";

/**
 * Attachment helpers shared by the detail pane (links) and the download
 * route (headers). Safe to import from server or client code.
 */

/**
 * Total size of all attachments on one outgoing message, in raw bytes.
 * Resend caps a message at 40MB after base64 encoding (about 30MB raw); 25MB
 * leaves room for the body and matches what most mail clients allow.
 *
 * Keep `serverActions.bodySizeLimit` and `proxyClientMaxBodySize` in
 * next.config.ts a little above this, or uploads are rejected or truncated.
 */
export const MAX_ATTACHMENT_BYTES = 25 * 1024 * 1024;
export const MAX_ATTACHMENT_LABEL = "25 MB";

/**
 * Types the browser may render in a tab. Everything else is forced to
 * download: an HTML or SVG attachment served inline from this origin could
 * run script with the session cookie.
 */
const INLINE_TYPES = new Set([
  "application/pdf",
  "image/png",
  "image/jpeg",
  "image/gif",
  "image/webp",
  "image/avif",
  "text/plain",
]);

export function normalizeContentType(contentType: string | undefined): string {
  return (contentType ?? "").split(";")[0].trim().toLowerCase();
}

export function isViewableInline(contentType: string | undefined): boolean {
  const type = normalizeContentType(contentType);
  return (
    INLINE_TYPES.has(type) ||
    type.startsWith("audio/") ||
    type.startsWith("video/")
  );
}

export function attachmentUrl(
  mailbox: Mailbox,
  emailId: string,
  attachmentId: string,
  opts: { download?: boolean } = {},
): string {
  const path = `/api/attachments/${mailbox}/${encodeURIComponent(emailId)}/${encodeURIComponent(attachmentId)}`;
  return opts.download ? `${path}?download=1` : path;
}

/**
 * Attachments to list under a message: real files only. Inline parts
 * (signature logos, pasted images) are shown inside the body instead, unless
 * there is no HTML body to show them in.
 */
export function fileAttachments(list: Attachment[], hasHtml: boolean): Attachment[] {
  return hasHtml ? list.filter((a) => !a.inline) : list;
}

/**
 * Points `cid:` image references at this app's attachment route so inline
 * images render. Resend already turns them into data: URIs for inbound mail;
 * sent mail (including our own replies and forwards) keeps the cid: links.
 */
export function resolveCidImages(
  html: string,
  attachments: Attachment[],
  mailbox: Mailbox,
  emailId: string,
): string {
  const byCid = new Map(
    attachments
      .filter((a) => a.contentId)
      .map((a) => [a.contentId!.toLowerCase(), a.id] as const),
  );
  if (byCid.size === 0) return html;
  return html.replace(/cid:([^"'\s)>]+)/gi, (match, raw: string) => {
    let cid = raw;
    try {
      cid = decodeURIComponent(raw);
    } catch {
      // keep raw
    }
    const id = byCid.get(cid.replace(/^<|>$/g, "").toLowerCase());
    return id ? attachmentUrl(mailbox, emailId, id) : match;
  });
}

export type PreviewKind = "image" | "pdf" | "text" | "audio" | "video";

/**
 * How the attachment viewer shows a file, or null for download-only.
 * Exactly the types the route will serve inline (`isViewableInline`), so a
 * preview can never be HTML, SVG or anything that runs script.
 */
export function previewKind(contentType: string | undefined): PreviewKind | null {
  const type = normalizeContentType(contentType);
  if (!isViewableInline(type)) return null;
  if (type === "application/pdf") return "pdf";
  if (type === "text/plain") return "text";
  if (type.startsWith("image/")) return "image";
  if (type.startsWith("audio/")) return "audio";
  if (type.startsWith("video/")) return "video";
  return null;
}

/** Archives, installers, programs and scripts: flagged with a caution. */
const RISKY_EXTENSIONS = new Set([
  "zip", "rar", "7z", "tar", "gz", "tgz", "bz2", "xz", "cab", "iso", "img", "dmg",
  "exe", "msi", "msix", "appx", "bat", "cmd", "com", "scr", "pif", "cpl", "dll",
  "js", "jse", "vbs", "vbe", "wsf", "wsh", "hta", "ps1", "psm1", "sh", "jar",
  "apk", "app", "pkg", "deb", "rpm", "lnk", "reg",
  "docm", "xlsm", "pptm", "html", "htm", "svg",
]);

export function isRiskyFile(filename: string, contentType?: string): boolean {
  const ext = filename.toLowerCase().split(".").pop() ?? "";
  if (RISKY_EXTENSIONS.has(ext)) return true;
  const type = normalizeContentType(contentType);
  return (
    type.includes("zip") ||
    type.includes("x-msdownload") ||
    type.includes("x-executable") ||
    type.includes("javascript") ||
    type === "text/html" ||
    type === "image/svg+xml"
  );
}
