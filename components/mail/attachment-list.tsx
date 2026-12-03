"use client";

import { useState } from "react";
import {
  DownloadSimpleIcon,
  EyeIcon,
  FileImageIcon,
  PaperclipIcon,
  WarningIcon,
} from "@phosphor-icons/react";
import { AttachmentViewer, type PreviewItem } from "@/components/mail/attachment-viewer";
import { attachmentUrl, isRiskyFile, previewKind } from "@/lib/attachments";
import { formatBytes } from "@/lib/format";
import type { Attachment, Mailbox } from "@/lib/types";
import { cn } from "@/lib/utils";

/** Images bigger than this get a file chip instead of a thumbnail (thumbnails load the full file). */
const THUMBNAIL_MAX_BYTES = 15 * 1024 * 1024;

const chipClass =
  "flex min-h-11 min-w-0 items-center gap-2 px-3 text-left outline-none transition-colors duration-150 ease-out hover:bg-muted active:bg-muted focus-visible:ring-3 focus-visible:ring-inset focus-visible:ring-ring/50 md:min-h-9";

/**
 * Attachments under a message. Images show as thumbnails; images, PDFs,
 * text, audio and video open in the lightbox; everything else downloads.
 */
export function AttachmentList({
  mailbox,
  emailId,
  attachments,
}: {
  mailbox: Mailbox;
  emailId: string;
  attachments: Attachment[];
}) {
  const [open, setOpen] = useState<number | null>(null);

  const isThumb = (a: Attachment) =>
    previewKind(a.contentType) === "image" && a.size <= THUMBNAIL_MAX_BYTES;
  const images = attachments.filter(isThumb);
  const files = attachments.filter((a) => !isThumb(a));
  // Lightbox order matches the screen: thumbnails first, then files.
  const ordered = [...images, ...files];
  const items: PreviewItem[] = ordered.map((a) => ({
    key: a.id,
    filename: a.filename,
    contentType: a.contentType,
    size: a.size,
    src: attachmentUrl(mailbox, emailId, a.id),
    downloadHref: attachmentUrl(mailbox, emailId, a.id, { download: true }),
  }));
  const label = `${attachments.length} attachment${attachments.length === 1 ? "" : "s"}`;

  return (
    <section
      id="attachments"
      aria-label="Attachments"
      className="flex scroll-mt-4 flex-col gap-3 px-4 lg:px-0"
    >
      <h3 className="text-[0.6875rem] font-semibold tracking-[0.08em] text-muted-foreground uppercase">
        {label}
      </h3>

      {images.length > 0 && (
        <ul className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4">
          {images.map((a, i) => (
            <li key={a.id}>
              <ImageTile
                attachment={a}
                src={items[i].src}
                onOpen={() => setOpen(i)}
              />
            </li>
          ))}
        </ul>
      )}

      {files.length > 0 && (
        <ul className="flex flex-col gap-2 sm:flex-row sm:flex-wrap">
          {files.map((a, j) => {
            const index = images.length + j;
            const item = items[index];
            const viewable = previewKind(a.contentType) !== null;
            const risky = isRiskyFile(a.filename, a.contentType);
            const Icon = risky ? WarningIcon : PaperclipIcon;
            const name = (
              <>
                <Icon
                  className={cn("size-4 shrink-0", risky ? "text-destructive" : "text-muted-foreground")}
                  aria-hidden="true"
                />
                <span className="min-w-0 flex-1 truncate font-mono text-[0.8125rem]">
                  {a.filename}
                </span>
                <span className="shrink-0 text-xs text-muted-foreground tabular-nums">
                  {formatBytes(a.size)}
                </span>
              </>
            );
            return (
              <li
                key={a.id}
                className="flex max-w-full items-stretch overflow-hidden rounded-md border bg-card text-sm sm:max-w-sm"
              >
                {viewable ? (
                  <button
                    type="button"
                    onClick={() => setOpen(index)}
                    title={`Preview ${a.filename}`}
                    className={cn(chipClass, "flex-1")}
                  >
                    {name}
                    <EyeIcon className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                  </button>
                ) : (
                  <a
                    href={item.downloadHref}
                    download={a.filename}
                    title={
                      risky
                        ? `Download ${a.filename}. Archives, programs and scripts can contain malware; only open it if you trust the sender.`
                        : `Download ${a.filename} (no preview for this type)`
                    }
                    className={cn(chipClass, "flex-1")}
                  >
                    {name}
                    <DownloadSimpleIcon className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                    {risky && <span className="sr-only">Caution: archive, program or script</span>}
                  </a>
                )}
                {viewable && (
                  <a
                    href={item.downloadHref}
                    download={a.filename}
                    aria-label={`Download ${a.filename}`}
                    title="Download"
                    className={cn(chipClass, "w-12 shrink-0 justify-center border-l px-0 md:w-10")}
                  >
                    <DownloadSimpleIcon className="size-4 text-muted-foreground" aria-hidden="true" />
                  </a>
                )}
              </li>
            );
          })}
        </ul>
      )}

      <AttachmentViewer items={items} index={open} onIndexChange={setOpen} />
    </section>
  );
}

function ImageTile({
  attachment,
  src,
  onOpen,
}: {
  attachment: Attachment;
  src: string;
  onOpen: () => void;
}) {
  const [failed, setFailed] = useState(false);
  return (
    <button
      type="button"
      onClick={onOpen}
      title={`Preview ${attachment.filename}`}
      className="group flex w-full flex-col overflow-hidden rounded-md border bg-card text-left outline-none transition-colors duration-150 ease-out hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50"
    >
      <span className="relative flex aspect-[4/3] items-center justify-center overflow-hidden bg-muted">
        {failed ? (
          <FileImageIcon className="size-8 text-muted-foreground" aria-hidden="true" />
        ) : (
          // eslint-disable-next-line @next/next/no-img-element -- authenticated, same-origin stream; next/image can't optimise it
          <img
            src={src}
            alt=""
            loading="lazy"
            decoding="async"
            draggable={false}
            onError={() => setFailed(true)}
            className="size-full object-cover transition-opacity duration-150 ease-out group-hover:opacity-90"
          />
        )}
      </span>
      <span className="flex min-w-0 items-center gap-2 px-2.5 py-2">
        <span className="min-w-0 flex-1 truncate font-mono text-xs">{attachment.filename}</span>
        <span className="shrink-0 text-xs text-muted-foreground tabular-nums">
          {formatBytes(attachment.size)}
        </span>
      </span>
    </button>
  );
}
