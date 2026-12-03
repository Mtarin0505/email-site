"use server";

import { cookies } from "next/headers";
import { Resend } from "resend";
import { MAX_ATTACHMENT_BYTES, MAX_ATTACHMENT_LABEL } from "@/lib/attachments";
import { SESSION_COOKIE, verifySessionToken } from "@/lib/auth";
import { getAttachment, getEmail, noteSentAttachments } from "@/lib/data";
import {
  base64Bytes,
  buildQuote,
  referencedCids,
  styleEditorHtml,
  wrapDocument,
  type OutgoingAttachment,
} from "@/lib/outgoing";
import { getSignature } from "@/lib/signature";
import { renderSignatureHtml, renderSignatureText } from "@/lib/signature-html";
import type { Email, Mailbox } from "@/lib/types";

export type SendState = {
  ok?: boolean;
  id?: string;
  error?: string;
  fieldErrors?: Partial<
    Record<"from" | "to" | "subject" | "body" | "attachments", string>
  >;
};

const EMAIL_RE = /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/;
const LIMIT_MESSAGE = `Attachments are limited to ${MAX_ATTACHMENT_LABEL} in total. Remove some and try again.`;

function parseAddresses(raw: string): string[] {
  return raw
    .split(/[,;\n]/)
    .map((s) => s.trim())
    .filter(Boolean);
}

/** Files picked in the compose form. */
function readUploads(formData: FormData): File[] {
  return formData
    .getAll("attachments")
    .filter((v): v is File => typeof v !== "string" && v.size > 0);
}

async function encodeUploads(files: File[]): Promise<OutgoingAttachment[]> {
  return Promise.all(
    files.map(async (file) => ({
      filename: file.name || "attachment",
      content: Buffer.from(await file.arrayBuffer()).toString("base64"),
      contentType: file.type || undefined,
    })),
  );
}

/** The message being replied to or forwarded, as posted by the form. */
function readSource(formData: FormData) {
  const mailbox = String(formData.get("sourceMailbox") ?? "");
  const emailId = String(formData.get("sourceEmailId") ?? "");
  const mode = String(formData.get("sourceMode") ?? "");
  if ((mailbox !== "inbox" && mailbox !== "sent") || !emailId) return null;
  if (mode !== "reply" && mode !== "forward") return null;
  return {
    mailbox: mailbox as Mailbox,
    emailId,
    mode: mode as "reply" | "forward",
    includeOriginal: formData.get("includeOriginal") === "1",
  };
}

/** Downloads one attachment of the original message from Resend. */
async function fetchOriginalAttachment(
  mailbox: Mailbox,
  emailId: string,
  attachmentId: string,
  contentId?: string,
): Promise<OutgoingAttachment> {
  const att = await getAttachment(mailbox, emailId, attachmentId);
  if (!att) throw new Error("An attachment on the original message is no longer available.");
  const res = await fetch(att.downloadUrl, { cache: "no-store" });
  if (!res.ok) throw new Error(`Could not fetch "${att.filename}" from Resend (${res.status}).`);
  return {
    filename: att.filename,
    content: Buffer.from(await res.arrayBuffer()).toString("base64"),
    contentType: att.contentType || undefined,
    contentId,
  };
}

function bracketed(messageId: string): string {
  const id = messageId.trim();
  return id.startsWith("<") ? id : `<${id}>`;
}

export async function sendEmail(
  _prev: SendState,
  formData: FormData,
): Promise<SendState> {
  // Server Actions are reachable without the UI, so check the session here
  // rather than relying on proxy.ts having guarded the page.
  const session = await verifySessionToken(
    (await cookies()).get(SESSION_COOKIE)?.value,
  );
  if (!session) {
    return { error: "Your session has expired. Sign in again, then send." };
  }

  const from = String(formData.get("from") ?? "").trim();
  const to = parseAddresses(String(formData.get("to") ?? ""));
  const cc = parseAddresses(String(formData.get("cc") ?? ""));
  const bcc = parseAddresses(String(formData.get("bcc") ?? ""));
  const subject = String(formData.get("subject") ?? "").trim();
  const bodyText = String(formData.get("body") ?? "");
  const bodyHtml = String(formData.get("html") ?? "");
  const includeSignature = formData.get("includeSignature") === "on";
  const source = readSource(formData);
  const uploads = readUploads(formData);
  const uploadBytes = uploads.reduce((sum, f) => sum + f.size, 0);
  const forwardIds = formData.getAll("forwardAttachment").map(String).filter(Boolean);

  const fieldErrors: SendState["fieldErrors"] = {};
  if (!from || !EMAIL_RE.test(from)) fieldErrors.from = "Choose a sender address.";
  if (to.length === 0) fieldErrors.to = "Add at least one recipient.";
  const bad = [...to, ...cc, ...bcc].find((a) => !EMAIL_RE.test(a));
  if (bad) fieldErrors.to = `"${bad}" is not a valid email address.`;
  if (!subject) fieldErrors.subject = "Add a subject.";
  // A forward can go without a note when it carries the original message.
  const forwardingOriginal = source?.mode === "forward" && source.includeOriginal;
  if (!bodyText.trim() && !forwardingOriginal) fieldErrors.body = "Write a message.";
  if (uploadBytes > MAX_ATTACHMENT_BYTES) fieldErrors.attachments = LIMIT_MESSAGE;

  if (Object.keys(fieldErrors).length > 0) {
    return { fieldErrors };
  }

  const apiKey = process.env.RESEND_API_KEY;
  if (!apiKey) {
    return {
      error:
        "RESEND_API_KEY is not set on the server, so nothing was sent. Add it to .env to enable sending.",
    };
  }

  // The form only says whether to include the signature; its content is
  // loaded here for the signed-in user so it cannot be swapped client-side.
  let signatureHtml = "";
  let signatureText = "";
  if (includeSignature) {
    try {
      const signature = await getSignature(session.u);
      if (signature) {
        signatureHtml = renderSignatureHtml(signature);
        signatureText = renderSignatureText(signature);
      }
    } catch {
      return {
        error:
          "Your signature could not be loaded, so nothing was sent. Try again, or turn off Include signature.",
      };
    }
  }

  // Load the original once: it supplies the quote, the forwarded files and
  // the threading headers.
  let original: Email | null = null;
  if (source) {
    original = await getEmail(source.emailId, source.mailbox);
    if (!original) {
      return { error: "The original message could not be found, so nothing was sent." };
    }
  }

  const quote = original && source?.includeOriginal ? buildQuote(original, source.mode) : null;

  // Forwarded files (only ids that belong to the original) and, when the
  // original is quoted, the inline images its HTML refers to by cid:.
  const fromOriginal: OutgoingAttachment[] = [];
  if (original && source) {
    const wanted = original.attachments.filter((a) => forwardIds.includes(a.id));
    const cids = quote ? referencedCids(quote.html) : new Set<string>();
    const inline = original.attachments.filter(
      (a) =>
        !forwardIds.includes(a.id) &&
        a.contentId &&
        cids.has(a.contentId.toLowerCase()),
    );
    try {
      fromOriginal.push(
        ...(await Promise.all([
          ...wanted.map((a) => fetchOriginalAttachment(source.mailbox, original.id, a.id)),
          ...inline.map((a) =>
            fetchOriginalAttachment(source.mailbox, original.id, a.id, a.contentId),
          ),
        ])),
      );
    } catch (err) {
      return {
        fieldErrors: {
          attachments:
            err instanceof Error ? err.message : "Could not load the original attachments.",
        },
      };
    }
  }

  const attachments = [
    ...fromOriginal,
    ...(quote?.images ?? []),
    ...(await encodeUploads(uploads)),
  ];
  const totalBytes = attachments.reduce((sum, a) => sum + base64Bytes(a.content), 0);
  if (totalBytes > MAX_ATTACHMENT_BYTES) {
    return { fieldErrors: { attachments: LIMIT_MESSAGE } };
  }

  const noteHtml = bodyHtml.trim() ? styleEditorHtml(bodyHtml) : "";
  // The signature sits between the note and any quoted or forwarded original.
  const signatureBlock = signatureHtml
    ? `<div style="margin-top:${noteHtml ? "24px" : "0"}">${signatureHtml}</div>`
    : "";
  const html = wrapDocument(`${noteHtml}${signatureBlock}${quote?.html ?? ""}`, quote?.styles);
  const text = [
    bodyText.trim() ? bodyText : "",
    signatureText && `-- \n${signatureText}`,
    quote?.text ?? "",
  ]
    .filter(Boolean)
    .join("\n\n");

  const headers =
    source?.mode === "reply" && original?.messageId
      ? {
          "In-Reply-To": bracketed(original.messageId),
          References: bracketed(original.messageId),
        }
      : undefined;

  const resend = new Resend(apiKey);
  const { data, error } = await resend.emails.send({
    from,
    to,
    cc: cc.length ? cc : undefined,
    bcc: bcc.length ? bcc : undefined,
    subject,
    html,
    text,
    headers,
    attachments: attachments.length ? attachments : undefined,
  });

  if (error) {
    return { error: error.message };
  }

  if (data?.id) {
    noteSentAttachments(data.id, attachments.some((a) => !a.contentId));
  }
  return { ok: true, id: data?.id };
}
