/**
 * Domain types. Shaped to line up with the Resend API so the mock adapter
 * can be swapped for the real client without touching the UI.
 */

export type EmailDirection = "inbound" | "outbound";

/** Mirrors Resend's `last_event` values plus `received` for inbound mail. */
export type EmailStatus =
  | "received"
  | "queued"
  | "sent"
  | "delivered"
  | "delivery_delayed"
  | "opened"
  | "clicked"
  | "bounced"
  | "complained"
  | "failed"
  | "canceled";

export type Address = {
  name?: string;
  email: string;
};

export type Attachment = {
  id: string;
  filename: string;
  contentType: string;
  /** bytes */
  size: number;
  /** Content-ID without angle brackets, when the part has one. */
  contentId?: string;
  /**
   * An inline part (signature logo, pasted image) shown inside the HTML body
   * rather than offered as a file. Hidden from attachment lists.
   */
  inline?: boolean;
};

/** A short-lived link to an attachment's bytes, resolved server-side. */
export type AttachmentFile = {
  filename: string;
  contentType: string;
  /** Signed upstream URL. Never sent to the browser. */
  downloadUrl: string;
};

export type EmailSummary = {
  id: string;
  direction: EmailDirection;
  from: Address;
  to: Address[];
  subject: string;
  snippet: string;
  /** ISO 8601 */
  createdAt: string;
  status: EmailStatus;
  unread: boolean;
  /**
   * Whether the message carries real (non-inline) attachments. `null` means
   * not known yet: Resend's sent-mail list has no attachment data, so Sent
   * rows are looked up lazily (`components/mail/attachment-flags.tsx`).
   */
  hasAttachments: boolean | null;
};

export type Email = EmailSummary & {
  /** RFC 5322 Message-ID, used for In-Reply-To / References on replies. */
  messageId?: string;
  cc: Address[];
  bcc: Address[];
  replyTo: Address[];
  text: string;
  html?: string;
  attachments: Attachment[];
};

export type Mailbox = "inbox" | "sent";

export type DomainStatus = "verified" | "pending" | "failed" | "not_started";

export type Domain = {
  id: string;
  name: string;
  status: DomainStatus;
  region: string;
  createdAt: string;
  capabilities: { sending: boolean; receiving: boolean };
  records: {
    type: "SPF" | "DKIM" | "MX" | "DMARC";
    status: DomainStatus;
  }[];
};
