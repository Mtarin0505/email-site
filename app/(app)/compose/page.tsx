import type { Metadata } from "next";
import { cookies } from "next/headers";
import {
  ComposeForm,
  type ComposeOriginal,
} from "@/components/compose/compose-form";
import { fileAttachments, resolveCidImages } from "@/lib/attachments";
import { SESSION_COOKIE, verifySessionToken } from "@/lib/auth";
import { getEmail, listSenderAddresses } from "@/lib/data";
import { formatAddress, formatFullTime } from "@/lib/format";
import { getSignature } from "@/lib/signature";
import { renderSignatureHtml } from "@/lib/signature-html";
import type { Mailbox } from "@/lib/types";

export const metadata: Metadata = { title: "New message" };

export default async function ComposePage({ searchParams }: PageProps<"/compose">) {
  const sp = await searchParams;
  const replyId = typeof sp.reply === "string" ? sp.reply : undefined;
  const forwardId = typeof sp.forward === "string" ? sp.forward : undefined;

  const store = await cookies();
  const session = await verifySessionToken(store.get(SESSION_COOKIE)?.value);

  const [senders, source, signature] = await Promise.all([
    listSenderAddresses(),
    replyId || forwardId ? getEmail((replyId ?? forwardId) as string) : null,
    // A missing signature should never block writing a message.
    session ? getSignature(session.u).catch(() => null) : null,
  ]);

  let initial = { to: "", subject: "" };
  let mode: "new" | "reply" | "forward" = "new";
  let original: ComposeOriginal | undefined;

  if (source) {
    const mailbox: Mailbox = source.direction === "inbound" ? "inbox" : "sent";
    const date = formatFullTime(source.createdAt);
    const preview = {
      mailbox,
      emailId: source.id,
      text: source.text,
      // Preview only; the server re-reads the original when sending.
      html: source.html
        ? resolveCidImages(source.html, source.attachments, mailbox, source.id)
        : undefined,
    };

    if (replyId) {
      mode = "reply";
      // Replying to your own sent message goes back to its recipients.
      const to =
        source.direction === "outbound"
          ? source.to.map((a) => a.email).join(", ")
          : (source.replyTo[0] ?? source.from).email;
      initial = {
        to,
        subject: /^re:/i.test(source.subject) ? source.subject : `Re: ${source.subject}`,
      };
      original = {
        ...preview,
        mode: "reply",
        header: [`On ${date}, ${formatAddress(source.from)} wrote:`],
        attachments: [],
      };
    } else {
      mode = "forward";
      initial = {
        to: "",
        subject: /^fwd?:/i.test(source.subject) ? source.subject : `Fwd: ${source.subject}`,
      };
      original = {
        ...preview,
        mode: "forward",
        header: [
          "---------- Forwarded message ----------",
          `From: ${formatAddress(source.from)}`,
          `Date: ${date}`,
          `Subject: ${source.subject}`,
          `To: ${source.to.map(formatAddress).join(", ")}`,
        ],
        // Forwarding keeps the original files (removable in the form).
        attachments: fileAttachments(source.attachments, Boolean(source.html?.trim())),
      };
    }
  }

  // Discard returns to the message being answered, not always the inbox.
  const backHref = source
    ? `/${source.direction === "inbound" ? "inbox" : "sent"}/${encodeURIComponent(source.id)}`
    : "/inbox";

  return (
    <ComposeForm
      senders={senders}
      initial={initial}
      mode={mode}
      backHref={backHref}
      original={original}
      signatureHtml={signature ? renderSignatureHtml(signature) : null}
    />
  );
}
