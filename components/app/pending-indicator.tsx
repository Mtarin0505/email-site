"use client";

import { createPortal } from "react-dom";
import { useLinkStatus } from "next/link";
import { ArrowLeftIcon } from "@phosphor-icons/react";
import { Skeleton } from "@/components/ui/skeleton";

/**
 * Instant feedback for links into dynamic routes. Mailbox pages hit the
 * Resend API on every request and have no loading.tsx (it would blank the
 * desktop list on each row click), so taps would otherwise feel frozen.
 *
 * Both components must render inside a next/link <Link>. They portal to
 * <body> because list rows animate with transform, which would trap
 * position: fixed.
 */

function ProgressBar() {
  return (
    <div
      role="progressbar"
      aria-label="Loading"
      className="pointer-events-none fixed inset-x-0 top-0 z-50 h-0.5 overflow-hidden"
    >
      <div className="progress-slide h-full w-2/5 bg-foreground motion-reduce:animate-none" />
    </div>
  );
}

/** Thin top progress bar while the parent link is navigating. */
export function PendingBar() {
  const { pending } = useLinkStatus();
  if (!pending) return null;
  return createPortal(<ProgressBar />, document.body);
}

/**
 * Progress bar, plus on phones a message-screen skeleton that slides in
 * straight away, so opening a message feels like a native push transition.
 */
export function PendingDetail() {
  const { pending } = useLinkStatus();
  if (!pending) return null;
  return createPortal(
    <>
      <ProgressBar />
      <div
        aria-hidden="true"
        className="fixed inset-0 z-40 grid grid-rows-[auto_minmax(0,1fr)] bg-background motion-safe:animate-in motion-safe:slide-in-from-right-6 motion-safe:fade-in-0 motion-safe:duration-200 lg:hidden"
      >
        <div className="flex h-(--topbar-h) items-center border-b bg-card px-2">
          <span className="grid size-11 place-items-center">
            <ArrowLeftIcon className="size-5" />
          </span>
        </div>
        <div className="flex flex-col gap-4 p-4">
          <Skeleton className="h-5 w-4/5" />
          <Skeleton className="h-5 w-1/2" />
          <div className="flex items-center gap-3 pt-2">
            <Skeleton className="size-10 rounded-full" />
            <div className="flex flex-1 flex-col gap-2">
              <Skeleton className="h-4 w-1/3" />
              <Skeleton className="h-3.5 w-2/3" />
            </div>
          </div>
          <Skeleton className="mt-2 h-64 w-full rounded-lg" />
        </div>
      </div>
    </>,
    document.body,
  );
}
