import Link from "next/link";
import {
  ArrowBendUpLeftIcon,
  ArrowBendUpRightIcon,
  PaperclipIcon,
} from "@phosphor-icons/react/ssr";
import { AttachmentList } from "@/components/mail/attachment-list";
import { InitialsAvatar } from "@/components/mail/initials-avatar";
import { EmailBody } from "@/components/mail/email-body";
import { MailActions } from "@/components/mail/mail-actions";
import { StatusChip } from "@/components/mail/status-chip";
import { Button } from "@/components/ui/button";
import { Separator } from "@/components/ui/separator";
import type { Address, Email, Mailbox } from "@/lib/types";
import { fileAttachments, resolveCidImages } from "@/lib/attachments";
import { displayName, formatFullTime } from "@/lib/format";

function AddressList({ label, list }: { label: string; list: Address[] }) {
  if (list.length === 0) return null;
  return (
    <div className="flex gap-2 text-sm">
      <span className="w-10 shrink-0 text-muted-foreground">{label}</span>
      <span className="min-w-0 [overflow-wrap:anywhere] font-mono text-[0.8125rem] leading-relaxed text-foreground/90">
        {list.map((a, i) => (
          <span key={a.email}>
            {a.name ? `${a.name} <${a.email}>` : a.email}
            {i < list.length - 1 ? ", " : ""}
          </span>
        ))}
      </span>
    </div>
  );
}

/**
 * Detail pane: fixed top bar, scrolling article, and on phones a fixed
 * Reply / Forward bar at the bottom (the tab bar is hidden on this screen).
 */
export function MailDetail({ email, mailbox }: { email: Email; mailbox: Mailbox }) {
  const subject = email.subject.trim() || "(no subject)";
  const primary = mailbox === "inbox" ? email.from : (email.to[0] ?? email.from);
  const files = fileAttachments(email.attachments, Boolean(email.html?.trim()));
  const html = email.html
    ? resolveCidImages(email.html, email.attachments, mailbox, email.id)
    : undefined;
  const attachmentCount = files.length;
  const attachmentLabel = `${attachmentCount} attachment${attachmentCount === 1 ? "" : "s"}`;

  return (
    <div className="grid h-full min-h-0 grid-rows-[auto_minmax(0,1fr)_auto] motion-safe:animate-in motion-safe:fade-in-0 motion-safe:duration-200 lg:animate-none!">
      <MailActions email={email} mailbox={mailbox} />

      <article className="scroll-owner">
        <div className="mx-auto flex w-full max-w-3xl flex-col gap-4 py-4 lg:gap-5 lg:p-6">
          <header className="flex flex-col gap-4 px-4 lg:px-0">
            <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
              <h2 className="min-w-0 flex-1 text-lg font-medium leading-snug tracking-[-0.01em] text-balance">
                {subject}
              </h2>
              <StatusChip status={email.status} className="mt-1" />
            </div>

            <div className="flex items-start gap-3">
              <InitialsAvatar address={primary} size="lg" className="mt-0.5" />
              <div className="flex min-w-0 flex-1 flex-col gap-1">
                <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5">
                  <span className="text-sm font-semibold">
                    {displayName(email.from)}
                  </span>
                  <time
                    dateTime={email.createdAt}
                    className="text-xs font-medium tracking-[0.02em] text-muted-foreground"
                  >
                    {formatFullTime(email.createdAt)}
                  </time>
                </div>
                <div className="flex flex-col gap-0.5">
                  <AddressList label="From" list={[email.from]} />
                  <AddressList label="To" list={email.to} />
                  <AddressList label="Cc" list={email.cc} />
                  <AddressList label="Bcc" list={email.bcc} />
                  <AddressList label="Reply" list={email.replyTo} />
                </div>
                {attachmentCount > 0 && (
                  <a
                    href="#attachments"
                    className="-ml-2 inline-flex min-h-11 items-center gap-1.5 self-start rounded-md px-2 text-sm font-medium text-foreground outline-none transition-colors duration-150 ease-out hover:bg-muted active:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50 md:min-h-8"
                  >
                    <PaperclipIcon className="size-4 text-muted-foreground" aria-hidden="true" />
                    {attachmentLabel}
                  </a>
                )}
              </div>
            </div>
          </header>

          <Separator className="mx-4 w-auto! lg:mx-0" />

          <div className="border-y bg-card p-3 sm:mx-4 sm:rounded-lg sm:border sm:p-4 lg:mx-0 lg:p-6">
            <EmailBody text={email.text} html={html} />
          </div>

          {attachmentCount > 0 && (
            <AttachmentList mailbox={mailbox} emailId={email.id} attachments={files} />
          )}

          <p className="px-4 font-mono text-[0.6875rem] text-muted-foreground break-all lg:px-0">
            id {email.id}
          </p>
        </div>
      </article>

      <footer className="pb-safe grid shrink-0 grid-cols-2 gap-2 border-t bg-card px-3 pt-2 lg:hidden">
        <Button
          variant="outline"
          className="h-11 text-[0.9375rem]"
          render={<Link href={`/compose?reply=${encodeURIComponent(email.id)}`} />}
          nativeButton={false}
        >
          <ArrowBendUpLeftIcon data-icon="inline-start" />
          Reply
        </Button>
        <Button
          variant="outline"
          className="h-11 text-[0.9375rem]"
          render={<Link href={`/compose?forward=${encodeURIComponent(email.id)}`} />}
          nativeButton={false}
        >
          <ArrowBendUpRightIcon data-icon="inline-start" />
          Forward
        </Button>
      </footer>
    </div>
  );
}
