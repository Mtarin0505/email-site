import { cookies } from "next/headers";
import { NextResponse, type NextRequest } from "next/server";
import { SESSION_COOKIE, verifySessionToken } from "@/lib/auth";
import { sentAttachmentFlags } from "@/lib/data";

/** Most ids accepted per request; the client sends small batches. */
const MAX_IDS = 25;

/**
 * POST { ids: string[] } -> { flags: Record<id, boolean> }
 *
 * Lets the Sent list fill in paperclips after it renders, because Resend's
 * sent-mail list has no attachment data (one lookup per message, cached on
 * the server in lib/data/resend.ts).
 */
export async function POST(request: NextRequest) {
  const session = await verifySessionToken(
    (await cookies()).get(SESSION_COOKIE)?.value,
  );
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  let ids: string[] = [];
  try {
    const body: unknown = await request.json();
    const raw = (body as { ids?: unknown })?.ids;
    if (Array.isArray(raw)) {
      ids = raw
        .filter((v): v is string => typeof v === "string" && /^[\w-]{1,100}$/.test(v))
        .slice(0, MAX_IDS);
    }
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  try {
    const flags = await sentAttachmentFlags(ids);
    return NextResponse.json({ flags }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return NextResponse.json({ flags: {} }, { status: 502 });
  }
}
