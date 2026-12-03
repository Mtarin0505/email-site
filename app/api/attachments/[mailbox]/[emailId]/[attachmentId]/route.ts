import type { NextRequest } from "next/server";
import { SESSION_COOKIE, verifySessionToken } from "@/lib/auth";
import { isViewableInline, normalizeContentType } from "@/lib/attachments";
import { getAttachment } from "@/lib/data";
import type { Mailbox } from "@/lib/types";

/**
 * Streams one attachment through this server.
 *
 * Resend hands out short-lived signed URLs, so the URL is resolved per
 * request and the bytes are proxied: the browser never sees the signed URL,
 * and we control Content-Disposition (inline view vs download).
 */

function isMailbox(value: string): value is Mailbox {
  return value === "inbox" || value === "sent";
}

function text(status: number, message: string): Response {
  return new Response(message, {
    status,
    headers: {
      "Content-Type": "text/plain; charset=utf-8",
      "Cache-Control": "no-store",
    },
  });
}

/** RFC 6266 header with an ASCII fallback and a UTF-8 filename*. */
function contentDisposition(kind: "inline" | "attachment", filename: string) {
  const fallback = filename.replace(/[^\x20-\x7e]|["\\]/g, "_") || "attachment";
  return `${kind}; filename="${fallback}"; filename*=UTF-8''${encodeURIComponent(filename)}`;
}

export async function GET(
  request: NextRequest,
  ctx: RouteContext<"/api/attachments/[mailbox]/[emailId]/[attachmentId]">,
) {
  // proxy.ts also guards this path; checked again because this serves files.
  const session = await verifySessionToken(
    request.cookies.get(SESSION_COOKIE)?.value,
  );
  if (!session) return text(401, "Sign in to download attachments.");

  const { mailbox, emailId, attachmentId } = await ctx.params;
  if (!isMailbox(mailbox)) return text(404, "Attachment not found.");

  let file;
  try {
    file = await getAttachment(mailbox, emailId, attachmentId);
  } catch (err) {
    console.error("Attachment lookup failed", err);
    return text(502, "Could not reach Resend to load this attachment.");
  }
  if (!file) return text(404, "Attachment not found.");

  // Pass byte ranges through: Safari won't play video without 206 responses,
  // and seeking in long audio/video needs them everywhere.
  const range = request.headers.get("range");
  const upstream = await fetch(file.downloadUrl, {
    cache: "no-store",
    headers: range ? { Range: range } : undefined,
  }).catch(() => null);
  if (upstream?.status === 416) {
    return new Response(null, {
      status: 416,
      headers: { "Content-Range": upstream.headers.get("content-range") ?? "bytes */0" },
    });
  }
  if (!upstream?.ok || !upstream.body) {
    return text(502, "Could not download this attachment from Resend.");
  }

  const contentType = normalizeContentType(file.contentType) || "application/octet-stream";
  const wantsDownload = request.nextUrl.searchParams.has("download");
  const inline = !wantsDownload && isViewableInline(contentType);

  const headers = new Headers({
    "Content-Type": contentType,
    "Content-Disposition": contentDisposition(
      inline ? "inline" : "attachment",
      file.filename,
    ),
    // Attachments never change. A short private cache lets thumbnails and
    // the lightbox share one download; nothing is stored by shared caches.
    "Cache-Control": "private, max-age=600",
    "X-Content-Type-Options": "nosniff",
  });
  // Belt and braces for anything rendered in a tab. Chrome's PDF viewer
  // refuses to load under a sandbox CSP, and it doesn't run page script.
  if (contentType !== "application/pdf") {
    headers.set("Content-Security-Policy", "sandbox; default-src 'none'; img-src 'self'; media-src 'self'; style-src 'unsafe-inline'");
  }
  for (const name of ["content-length", "content-range", "accept-ranges"]) {
    const value = upstream.headers.get(name);
    if (value) headers.set(name, value);
  }

  const status = upstream.status === 206 ? 206 : 200;
  return new Response(upstream.body, { status, headers });
}
