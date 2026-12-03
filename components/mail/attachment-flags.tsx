"use client";

import { createContext, use, useEffect, useState, type ReactNode } from "react";

/**
 * Fills in Sent-list paperclips after the list renders.
 *
 * Resend's sent-mail list has no attachment data, so rows arrive with
 * `hasAttachments: null`. This provider asks /api/sent-attachments about
 * those ids in small batches, top of the list first. The server caches the
 * answers, and so does this module, so remounting the list (which happens on
 * every message route) doesn't refetch or flicker.
 */

const known = new Map<string, boolean>();
const BATCH = 10;

const FlagsContext = createContext<ReadonlyMap<string, boolean>>(known);

export function AttachmentFlagsProvider({
  unknownIds,
  children,
}: {
  /** Ids whose flag the server didn't know at render time, in list order. */
  unknownIds: string[];
  children: ReactNode;
}) {
  const [flags, setFlags] = useState<ReadonlyMap<string, boolean>>(() => new Map(known));
  const pendingKey = unknownIds.filter((id) => !known.has(id)).join(",");

  useEffect(() => {
    const ids = pendingKey ? pendingKey.split(",") : [];
    if (ids.length === 0) return;
    const controller = new AbortController();

    (async () => {
      for (let i = 0; i < ids.length; i += BATCH) {
        const batch = ids.slice(i, i + BATCH).filter((id) => !known.has(id));
        if (batch.length === 0) continue;
        try {
          const res = await fetch("/api/sent-attachments", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ ids: batch }),
            signal: controller.signal,
          });
          if (!res.ok) return;
          const { flags: result } = (await res.json()) as { flags: Record<string, boolean> };
          for (const [id, flag] of Object.entries(result)) known.set(id, flag);
          setFlags(new Map(known));
        } catch {
          return; // aborted (list unmounted) or offline; rows just show no paperclip
        }
      }
    })();

    return () => controller.abort();
  }, [pendingKey]);

  return <FlagsContext value={flags}>{children}</FlagsContext>;
}

/** The row's attachment flag: the server's answer if it had one, else the lazy lookup. */
export function useHasAttachments(id: string, fromServer: boolean | null): boolean {
  const flags = use(FlagsContext);
  return fromServer ?? flags.get(id) ?? false;
}
