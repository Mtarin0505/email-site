/**
 * Remembers that a message was opened from its list, so the phone back
 * button can use history.back(): Next restores the list from its router
 * cache instantly, with scroll position and search intact. Opened any other
 * way (direct link, after Compose), back falls through to a normal link.
 *
 * Client-only module state. Not React state on purpose: it has to survive
 * the route change from the list to the detail screen.
 */
let origin: string | null = null;

/** Called when a list row is tapped, with the row's detail href. */
export function rememberListOrigin(detailHref: string) {
  origin = detailHref;
}

/** Compares paths only; the row href may carry ?q=. */
export function openedFromList(detailPath: string): boolean {
  return origin?.split("?")[0] === detailPath;
}

export function clearListOrigin() {
  origin = null;
}
