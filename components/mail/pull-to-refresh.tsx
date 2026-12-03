"use client";

import { useEffect, useLayoutEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { ArrowDownIcon } from "@phosphor-icons/react";
import { cn } from "cn";
import { Spinner } from "@/components/ui/spinner";

/** Pull distance (px, after resistance) that triggers a refresh. */
const THRESHOLD = 64;
const MAX_PULL = 96;
/** Where the content rests while the refresh is in flight. */
const HOLD = 48;

/**
 * Scroll positions by list (mailbox + search). Each message is its own
 * route, so the list remounts on every open and back; without this it
 * would jump to the top each time (phone back, desktop row clicks).
 */
const savedScroll = new Map<string, number>();

/**
 * Touch pull-to-refresh for a list pane. Mailboxes have no push updates, so
 * dragging the list down from the top re-runs the server render
 * (router.refresh) to pick up new mail. Touch only; mouse and keyboard
 * users are unaffected. Moves content with transform only.
 */
export function PullToRefresh({
  children,
  className,
  label,
  scrollKey,
}: {
  children: React.ReactNode;
  className?: string;
  /** Accessible name for the scroll region. */
  label?: string;
  /** Identifies the list for scroll restoration. */
  scrollKey: string;
}) {
  const router = useRouter();
  const scrollRef = useRef<HTMLDivElement>(null);
  const [pull, setPull] = useState(0);
  const [dragging, setDragging] = useState(false);
  const [refreshing, startRefresh] = useTransition();
  // Seen this list before: skip the row entrance animation on return.
  const [returning] = useState(() => savedScroll.has(scrollKey));

  // Restore before paint, then keep the saved position current.
  useLayoutEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    // Never write back here: on phones the list is display:none on the
    // message screen, so this assignment is a no-op there and reading
    // scrollTop back would wipe the real position.
    el.scrollTop = savedScroll.get(scrollKey) ?? 0;
    if (!savedScroll.has(scrollKey)) savedScroll.set(scrollKey, 0);
    const onScroll = () => savedScroll.set(scrollKey, el.scrollTop);
    el.addEventListener("scroll", onScroll, { passive: true });
    return () => el.removeEventListener("scroll", onScroll);
  }, [scrollKey]);

  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    let startY = 0;
    let tracking = false;
    let distance = 0;

    const onStart = (e: TouchEvent) => {
      if (el.scrollTop > 0 || e.touches.length !== 1) return;
      startY = e.touches[0].clientY;
      tracking = true;
      distance = 0;
    };
    const onMove = (e: TouchEvent) => {
      if (!tracking) return;
      const dy = e.touches[0].clientY - startY;
      if (dy <= 0 || el.scrollTop > 0) {
        // Finger went up before pulling: a normal scroll, let it through.
        if (distance === 0) tracking = false;
        else {
          distance = 0;
          setPull(0);
        }
        return;
      }
      // Pulling down at the top: we own this gesture (stops iOS rubber-band).
      if (e.cancelable) e.preventDefault();
      distance = Math.min(MAX_PULL, dy * 0.5);
      setDragging(true);
      setPull(distance);
    };
    const onEnd = () => {
      if (!tracking) return;
      tracking = false;
      if (distance >= THRESHOLD) startRefresh(() => router.refresh());
      distance = 0;
      setDragging(false);
      setPull(0);
    };

    el.addEventListener("touchstart", onStart, { passive: true });
    el.addEventListener("touchmove", onMove, { passive: false });
    el.addEventListener("touchend", onEnd);
    el.addEventListener("touchcancel", onEnd);
    return () => {
      el.removeEventListener("touchstart", onStart);
      el.removeEventListener("touchmove", onMove);
      el.removeEventListener("touchend", onEnd);
      el.removeEventListener("touchcancel", onEnd);
    };
  }, [router]);

  const offset = refreshing ? Math.max(pull, HOLD) : pull;
  const armed = pull >= THRESHOLD;
  const settle = dragging ? "" : "transition-transform duration-200 ease-out";

  return (
    <div className={cn("relative min-h-0 overflow-hidden", className)}>
      <div
        aria-hidden={!refreshing}
        className={cn(
          "pointer-events-none absolute inset-x-0 top-0 flex h-12 items-center justify-center text-muted-foreground",
          settle,
        )}
        style={{
          transform: `translateY(${offset - HOLD}px)`,
          opacity: refreshing ? 1 : Math.min(1, pull / THRESHOLD),
        }}
      >
        {refreshing ? (
          <Spinner className="size-5" aria-label="Refreshing" />
        ) : (
          <ArrowDownIcon
            className={cn(
              "size-5 transition-transform duration-150 ease-out",
              armed && "rotate-180",
            )}
          />
        )}
      </div>
      <div ref={scrollRef} className="scroll-owner h-full" aria-label={label}>
        <div
          className={cn(settle, returning && "[&_.row-enter]:animate-none")}
          style={{ transform: offset ? `translateY(${offset}px)` : undefined }}
        >
          {children}
        </div>
      </div>
    </div>
  );
}
