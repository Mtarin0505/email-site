import "server-only";
import { cache } from "react";
import { Resend } from "resend";
import type {
  AttachmentFile,
  Domain,
  Email,
  EmailSummary,
  Mailbox,
} from "@/lib/types";
import {
  hasFileAttachments,
  mapAttachment,
  mapDomainStatus,
  mapLastEvent,
  parseAddress,
  parseAddresses,
  worstStatus,
} from "./parse";

/**
 * Live adapter over the Resend API.
 *
 * Every call is wrapped in React `cache()` so the layout and the page share
 * one request per render instead of hitting the API twice.
 */

const PAGE_LIMIT = 100;

export class ResendDataError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ResendDataError";
  }
}

function client(): Resend {
  const key = process.env.RESEND_API_KEY;
  if (!key) throw new ResendDataError("RESEND_API_KEY is not set.");
  return new Resend(key);
}

function fail(context: string, error: { message: string; name?: string }): never {
  throw new ResendDataError(`${context}: ${error.message}`);
}

/* ---------- Sent attachment flags ---------- */

/**
 * Resend's sent-mail list has no attachment data, so each Sent row needs its
 * own `emails.attachments.list` call. A sent message's attachments never
 * change, so answers are kept for the life of the server process, and
 * lookups run one at a time to stay under Resend's API rate limit.
 */
const sentAttachmentFlags = new Map<string, boolean>();
const FLAG_LOOKUP_GAP_MS = 350;
let flagQueue: Promise<unknown> = Promise.resolve();

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

function lookupSentFlag(id: string): Promise<boolean | null> {
  const cached = sentAttachmentFlags.get(id);
  if (cached !== undefined) return Promise.resolve(cached);
  const run = flagQueue.then(async () => {
    const again = sentAttachmentFlags.get(id);
    if (again !== undefined) return again;
    for (let attempt = 0; attempt < 3; attempt++) {
      const { data, error } = await client().emails.attachments.list({ emailId: id });
      await sleep(FLAG_LOOKUP_GAP_MS);
      if (!error) {
        const flag = hasFileAttachments(data.data);
        sentAttachmentFlags.set(id, flag);
        return flag;
      }
      if (error.name !== "rate_limit_exceeded") return null;
      await sleep(1000 * (attempt + 1));
    }
    return null;
  });
  flagQueue = run.catch(() => null);
  return run;
}

/* ---------- Sent (outbound) ---------- */

const fetchSent = cache(async (): Promise<EmailSummary[]> => {
  const { data, error } = await client().emails.list({ limit: PAGE_LIMIT });
  if (error) fail("Could not load sent mail", error);
  return data.data.map((e) => ({
    id: e.id,
    direction: "outbound",
    from: parseAddress(e.from),
    to: parseAddresses(e.to),
    subject: e.subject ?? "",
    snippet: "",
    createdAt: e.created_at,
    status: mapLastEvent(e.last_event),
    unread: false,
    hasAttachments: sentAttachmentFlags.get(e.id) ?? null,
  }));
});

const fetchSentEmail = cache(async (id: string): Promise<Email | null> => {
  const resend = client();
  const [{ data, error }, attachmentList] = await Promise.all([
    resend.emails.get(id),
    resend.emails.attachments.list({ emailId: id }),
  ]);
  if (error) {
    if (error.name === "not_found") return null;
    fail("Could not load the message", error);
  }
  // A failed attachment lookup shouldn't hide the message itself.
  const attachments = (attachmentList.data?.data ?? []).map(mapAttachment);
  if (attachmentList.data) {
    sentAttachmentFlags.set(id, attachments.some((a) => !a.inline));
  }
  return {
    id: data.id,
    messageId: data.message_id || undefined,
    direction: "outbound",
    from: parseAddress(data.from),
    to: parseAddresses(data.to),
    cc: parseAddresses(data.cc),
    bcc: parseAddresses(data.bcc),
    replyTo: parseAddresses(data.reply_to),
    subject: data.subject ?? "",
    snippet: "",
    createdAt: data.created_at,
    status: mapLastEvent(data.last_event),
    unread: false,
    hasAttachments: attachments.some((a) => !a.inline),
    text: data.text ?? "",
    html: data.html ?? undefined,
    attachments,
  };
});

/* ---------- Inbox (inbound / receiving) ---------- */

const fetchInbox = cache(async (): Promise<EmailSummary[]> => {
  const { data, error } = await client().emails.receiving.list({
    limit: PAGE_LIMIT,
  });
  if (error) fail("Could not load the inbox", error);
  return data.data.map((e) => ({
    id: e.id,
    direction: "inbound",
    from: parseAddress(e.from),
    to: parseAddresses(e.to),
    subject: e.subject ?? "",
    snippet: "",
    createdAt: e.created_at,
    status: "received",
    unread: false,
    hasAttachments: hasFileAttachments(e.attachments),
  }));
});

const fetchInboundEmail = cache(async (id: string): Promise<Email | null> => {
  const { data, error } = await client().emails.receiving.get(id);
  if (error) {
    if (error.name === "not_found") return null;
    fail("Could not load the message", error);
  }
  return {
    id: data.id,
    messageId: data.message_id || undefined,
    direction: "inbound",
    from: parseAddress(data.from),
    to: parseAddresses(data.to),
    cc: parseAddresses(data.cc),
    bcc: parseAddresses(data.bcc),
    replyTo: parseAddresses(data.reply_to),
    subject: data.subject ?? "",
    snippet: "",
    createdAt: data.created_at,
    status: "received",
    unread: false,
    hasAttachments: hasFileAttachments(data.attachments),
    text: data.text ?? "",
    html: data.html ?? undefined,
    attachments: data.attachments.map(mapAttachment),
  };
});

/* ---------- Attachments ---------- */

async function fetchAttachment(
  mailbox: Mailbox,
  emailId: string,
  attachmentId: string,
): Promise<AttachmentFile | null> {
  const resend = client();
  const options = { emailId, id: attachmentId };
  const { data, error } =
    mailbox === "inbox"
      ? await resend.emails.receiving.attachments.get(options)
      : await resend.emails.attachments.get(options);
  if (error) {
    // A malformed id comes back as a 422 validation_error; treat it as missing.
    if (error.name === "not_found" || error.name === "validation_error") {
      return null;
    }
    fail("Could not load the attachment", error);
  }
  return {
    filename: data.filename ?? "attachment",
    contentType: data.content_type,
    downloadUrl: data.download_url,
  };
}

/* ---------- Domains ---------- */

const fetchDomains = cache(async (): Promise<Domain[]> => {
  const resend = client();
  const { data, error } = await resend.domains.list();
  if (error) fail("Could not load domains", error);

  const detailed = await Promise.all(
    data.data.map(async (d) => {
      const { data: full } = await resend.domains.get(d.id);
      const records = full?.records ?? [];
      const byType = (type: "SPF" | "DKIM" | "MX" | "DMARC") =>
        worstStatus(
          records
            .filter((r) => r.record === type)
            .map((r) => mapDomainStatus(r.status)),
        );
      return {
        id: d.id,
        name: d.name,
        status: mapDomainStatus(d.status),
        region: d.region,
        createdAt: d.created_at,
        capabilities: {
          sending: d.capabilities?.sending === "enabled",
          receiving: d.capabilities?.receiving === "enabled",
        },
        records: (["SPF", "DKIM", "MX", "DMARC"] as const).map((type) => ({
          type,
          status: byType(type),
        })),
      } satisfies Domain;
    }),
  );
  return detailed;
});

/* ---------- Public adapter ---------- */

function matches(e: EmailSummary, q: string): boolean {
  const haystack = [
    e.subject,
    e.snippet,
    e.from.name,
    e.from.email,
    ...e.to.map((t) => `${t.name ?? ""} ${t.email}`),
  ]
    .join(" ")
    .toLowerCase();
  return haystack.includes(q);
}

export const resendAdapter = {
  async listEmails(mailbox: Mailbox, query?: string): Promise<EmailSummary[]> {
    const rows = mailbox === "inbox" ? await fetchInbox() : await fetchSent();
    const q = query?.trim().toLowerCase();
    return (q ? rows.filter((e) => matches(e, q)) : rows)
      .slice()
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  },

  async getEmail(id: string, mailbox?: Mailbox): Promise<Email | null> {
    if (mailbox === "inbox") return fetchInboundEmail(id);
    if (mailbox === "sent") return fetchSentEmail(id);
    return (await fetchInboundEmail(id)) ?? (await fetchSentEmail(id));
  },

  async getAttachment(
    mailbox: Mailbox,
    emailId: string,
    attachmentId: string,
  ): Promise<AttachmentFile | null> {
    return fetchAttachment(mailbox, emailId, attachmentId);
  },

  async sentAttachmentFlags(ids: string[]): Promise<Record<string, boolean>> {
    const out: Record<string, boolean> = {};
    for (const id of ids) {
      const flag = await lookupSentFlag(id);
      if (flag !== null) out[id] = flag;
    }
    return out;
  },

  noteSentAttachments(id: string, hasAttachments: boolean): void {
    sentAttachmentFlags.set(id, hasAttachments);
  },

  async countUnread(): Promise<number> {
    // Resend does not track read state for inbound mail.
    return 0;
  },

  async mailboxCounts(): Promise<Record<Mailbox, number>> {
    const [inbox, sent] = await Promise.all([fetchInbox(), fetchSent()]);
    return { inbox: inbox.length, sent: sent.length };
  },

  async listDomains(): Promise<Domain[]> {
    return fetchDomains();
  },

  async listSenderAddresses(): Promise<{ label: string; email: string }[]> {
    const [sent, domains] = await Promise.all([fetchSent(), fetchDomains()]);
    const seen = new Map<string, { label: string; email: string }>();
    for (const e of sent) {
      if (!seen.has(e.from.email)) {
        seen.set(e.from.email, {
          label: e.from.name ?? e.from.email,
          email: e.from.email,
        });
      }
    }
    for (const d of domains) {
      if (d.status !== "verified") continue;
      const email = `hello@${d.name}`;
      if (!seen.has(email)) seen.set(email, { label: d.name, email });
    }
    return [...seen.values()];
  },
};
