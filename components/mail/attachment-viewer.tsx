"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { Dialog as DialogPrimitive } from "@base-ui/react/dialog";
import {
  ArrowSquareOutIcon,
  CaretLeftIcon,
  CaretRightIcon,
  DownloadSimpleIcon,
  FileIcon,
  MusicNotesIcon,
  WarningIcon,
  XIcon,
} from "@phosphor-icons/react";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { isRiskyFile, previewKind, type PreviewKind } from "@/lib/attachments";
import { formatBytes } from "@/lib/format";
import { cn } from "@/lib/utils";

/** One file the viewer can show: a received/sent attachment or a local upload. */
export type PreviewItem = {
  key: string;
  filename: string;
  contentType: string;
  size: number;
  /** Inline URL (the attachment route, or an object URL for a local file). */
  src: string;
  /** Forced-download URL; omitted for the user's own local files. */
  downloadHref?: string;
};

/** Text previews stop here; the rest is a download away. */
const TEXT_PREVIEW_BYTES = 512 * 1024;

/* ---------- Object URLs for local files (compose) ---------- */

const objectUrls = new WeakMap<File, string>();

/** A stable object URL for a picked file. Release it when the file is removed. */
export function objectUrlFor(file: File): string {
  let url = objectUrls.get(file);
  if (!url) {
    url = URL.createObjectURL(file);
    objectUrls.set(file, url);
  }
  return url;
}

export function releaseObjectUrl(file: File): void {
  const url = objectUrls.get(file);
  if (url) {
    URL.revokeObjectURL(url);
    objectUrls.delete(file);
  }
}

/* ---------- Viewer ---------- */

/**
 * Full-screen lightbox for attachments. Images, PDFs, plain text, audio and
 * video preview in place; anything else (archives, programs, documents)
 * shows a download card instead. Arrow keys / buttons / swipe move between
 * items.
 *
 * Previews only ever load from the attachment route, which serves inline
 * just the safe types in `isViewableInline` (never HTML or SVG) with
 * nosniff and a sandbox CSP, or from object URLs of the user's own files.
 */
export function AttachmentViewer({
  items,
  index,
  onIndexChange,
}: {
  items: PreviewItem[];
  /** The open item, or null when closed. */
  index: number | null;
  onIndexChange: (index: number | null) => void;
}) {
  const open = index !== null && items.length > 0;
  const current = open ? items[Math.min(index, items.length - 1)] : null;
  const count = items.length;
  const touchStart = useRef<{ x: number; y: number } | null>(null);
  const closeRef = useRef<HTMLButtonElement>(null);

  function go(delta: number) {
    if (index === null || count < 2) return;
    onIndexChange((index + delta + count) % count);
  }

  return (
    <DialogPrimitive.Root open={open} onOpenChange={(next) => !next && onIndexChange(null)}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Backdrop className="fixed inset-0 z-50 bg-black/90 duration-150 data-open:animate-in data-open:fade-in-0 data-closed:animate-out data-closed:fade-out-0" />
        <DialogPrimitive.Popup
          // Focus Close rather than the first control (Download).
          initialFocus={closeRef}
          aria-label={current ? `Preview of ${current.filename}` : "Attachment preview"}
          onKeyDown={(e) => {
            if (e.key === "ArrowRight") go(1);
            else if (e.key === "ArrowLeft") go(-1);
          }}
          className="fixed inset-0 z-50 grid grid-rows-[auto_minmax(0,1fr)] text-white outline-none duration-150 data-open:animate-in data-open:fade-in-0 data-closed:animate-out data-closed:fade-out-0 safe-x"
        >
          {current && (
            <>
              <header className="flex min-w-0 items-center gap-1 px-2 pt-[max(0.5rem,env(safe-area-inset-top))] pb-2 sm:px-4">
                <div className="flex min-w-0 flex-1 flex-col px-2">
                  <DialogPrimitive.Title className="truncate font-mono text-[0.8125rem]">
                    {current.filename}
                  </DialogPrimitive.Title>
                  <p className="text-xs text-white/60 tabular-nums">
                    {count > 1 ? `${(index ?? 0) + 1} of ${count} · ` : ""}
                    {formatBytes(current.size)}
                  </p>
                </div>
                {previewKind(current.contentType) === "pdf" && (
                  <ViewerButton label="Open in new tab" href={current.src} newTab>
                    <ArrowSquareOutIcon />
                  </ViewerButton>
                )}
                {current.downloadHref && (
                  <ViewerButton label="Download" href={current.downloadHref} download={current.filename}>
                    <DownloadSimpleIcon />
                  </ViewerButton>
                )}
                <DialogPrimitive.Close
                  ref={closeRef}
                  render={
                    <Button
                      variant="ghost"
                      size="icon"
                      className="size-11 text-white hover:bg-white/10 hover:text-white"
                      aria-label="Close preview"
                    />
                  }
                >
                  <XIcon className="size-5" />
                </DialogPrimitive.Close>
              </header>

              <div
                className="relative flex min-h-0 items-center justify-center px-2 pb-[max(1rem,env(safe-area-inset-bottom))] sm:px-16"
                onTouchStart={(e) => {
                  const t = e.touches[0];
                  touchStart.current = { x: t.clientX, y: t.clientY };
                }}
                onTouchEnd={(e) => {
                  const start = touchStart.current;
                  touchStart.current = null;
                  if (!start) return;
                  const t = e.changedTouches[0];
                  const dx = t.clientX - start.x;
                  if (Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(t.clientY - start.y) * 1.5) {
                    go(dx < 0 ? 1 : -1);
                  }
                }}
                onClick={(e) => {
                  // Clicking the dark area around an image closes, like most lightboxes.
                  if (e.target === e.currentTarget) onIndexChange(null);
                }}
              >
                <Preview key={current.key} item={current} />

                {count > 1 && (
                  <>
                    <ViewerButton
                      label="Previous attachment"
                      onClick={() => go(-1)}
                      className="absolute top-1/2 left-1 -translate-y-1/2 sm:left-3"
                    >
                      <CaretLeftIcon />
                    </ViewerButton>
                    <ViewerButton
                      label="Next attachment"
                      onClick={() => go(1)}
                      className="absolute top-1/2 right-1 -translate-y-1/2 sm:right-3"
                    >
                      <CaretRightIcon />
                    </ViewerButton>
                  </>
                )}
              </div>
            </>
          )}
        </DialogPrimitive.Popup>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}

function Preview({ item }: { item: PreviewItem }) {
  const kind = previewKind(item.contentType);
  switch (kind) {
    case "image":
      return <ImagePreview item={item} />;
    case "pdf":
      return (
        <iframe
          src={item.src}
          title={item.filename}
          className="h-full w-full max-w-5xl rounded-md bg-white"
        />
      );
    case "text":
      return <TextPreview item={item} />;
    case "video":
      return (
        <video
          src={item.src}
          controls
          playsInline
          preload="metadata"
          className="max-h-full max-w-full rounded-md bg-black"
        />
      );
    case "audio":
      return (
        <Card>
          <MusicNotesIcon className="size-10 text-white/70" aria-hidden="true" />
          <audio src={item.src} controls preload="metadata" className="w-full max-w-sm" />
        </Card>
      );
    default:
      return <NoPreview item={item} />;
  }
}

function ImagePreview({ item }: { item: PreviewItem }) {
  const [state, setState] = useState<"loading" | "ready" | "error">("loading");
  if (state === "error") {
    return <NoPreview item={item} reason="This image couldn't be loaded." />;
  }
  return (
    <>
      {state === "loading" && <Spinner className="absolute size-6 text-white/70" />}
      {/* eslint-disable-next-line @next/next/no-img-element -- authenticated, same-origin stream; next/image can't optimise it */}
      <img
        src={item.src}
        alt={item.filename}
        draggable={false}
        onLoad={() => setState("ready")}
        onError={() => setState("error")}
        className={cn(
          "max-h-full max-w-full rounded-sm object-contain transition-opacity duration-150 ease-out select-none",
          state === "loading" ? "opacity-0" : "opacity-100",
        )}
      />
    </>
  );
}

function TextPreview({ item }: { item: PreviewItem }) {
  const [text, setText] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    fetch(item.src, { signal: controller.signal })
      .then((res) => {
        if (!res.ok) throw new Error(String(res.status));
        return res.blob();
      })
      .then((blob) => blob.slice(0, TEXT_PREVIEW_BYTES).text())
      .then(setText)
      .catch((err: unknown) => {
        if ((err as Error).name !== "AbortError") setFailed(true);
      });
    return () => controller.abort();
  }, [item.src]);

  if (failed) return <NoPreview item={item} reason="This file couldn't be loaded." />;
  if (text === null) return <Spinner className="size-6 text-white/70" />;
  return (
    <pre className="h-full w-full max-w-4xl overflow-auto rounded-md bg-card p-4 font-mono text-[0.8125rem] leading-relaxed whitespace-pre-wrap text-card-foreground [overflow-wrap:anywhere]">
      {text}
      {item.size > TEXT_PREVIEW_BYTES && (
        <span className="mt-4 block text-muted-foreground">
          Preview shows the first {formatBytes(TEXT_PREVIEW_BYTES)}. Download for the full file.
        </span>
      )}
    </pre>
  );
}

function NoPreview({ item, reason }: { item: PreviewItem; reason?: string }) {
  const risky = isRiskyFile(item.filename, item.contentType);
  return (
    <Card>
      {risky ? (
        <WarningIcon className="size-10 text-white/70" aria-hidden="true" />
      ) : (
        <FileIcon className="size-10 text-white/70" aria-hidden="true" />
      )}
      <div className="flex flex-col gap-1 text-center">
        <p className="text-sm font-medium">{reason ?? "No preview for this file type"}</p>
        <p className="text-sm text-white/60">
          {risky
            ? "Archives, programs and scripts can contain malware. Only open this if you trust the sender."
            : "Download it to open it in another app."}
        </p>
      </div>
      {item.downloadHref && (
        <Button
          render={<a href={item.downloadHref} download={item.filename} />}
          nativeButton={false}
          variant="secondary"
          className="h-11 lg:h-9"
        >
          <DownloadSimpleIcon data-icon="inline-start" />
          Download {formatBytes(item.size)}
        </Button>
      )}
    </Card>
  );
}

function Card({ children }: { children: ReactNode }) {
  return (
    <div className="flex w-full max-w-sm flex-col items-center gap-4 rounded-lg border border-white/15 bg-white/5 p-6">
      {children}
    </div>
  );
}

function ViewerButton({
  label,
  onClick,
  href,
  download,
  newTab,
  className,
  children,
}: {
  label: string;
  onClick?: () => void;
  href?: string;
  download?: string;
  newTab?: boolean;
  className?: string;
  children: ReactNode;
}) {
  const classes = cn(
    "flex size-11 shrink-0 items-center justify-center rounded-full text-white outline-none transition-colors duration-150 ease-out hover:bg-white/10 focus-visible:ring-2 focus-visible:ring-white/70 [&_svg]:size-5",
    className,
  );
  if (href) {
    return (
      <a
        href={href}
        download={download}
        aria-label={label}
        title={label}
        className={classes}
        {...(newTab ? { target: "_blank", rel: "noopener noreferrer" } : {})}
      >
        {children}
      </a>
    );
  }
  return (
    <button type="button" aria-label={label} title={label} onClick={onClick} className={cn(classes, "bg-black/40")}>
      {children}
    </button>
  );
}

export type { PreviewKind };
