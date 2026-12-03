# PROJECT.md — Agent Guide

Read this first in every session. It tells you what the project is, where things live, the rules that are easy to break, and where work left off.

**Keep it current.** When you change behaviour, add a file, finish a task or discover a gotcha, update the relevant section and add a line to the [Change log](#change-log) before you finish. Keep it short: this is a map, not full documentation.

---

## 1. What this is

**Resend Mail** — a mobile-first inbox and sending dashboard for a single [Resend](https://resend.com) team.

- One admin login, credentials from `.env`.
- Reads sent mail, inbound (receiving) mail and domains from the Resend API.
- Sends rich-text (HTML + plain-text copy) mail with attachments, including threaded replies and forwards that carry the original message and its files.
- Falls back to sample data when `RESEND_API_KEY` is not set, so UI work runs offline.

## 2. Stack

| Area | Choice | Notes |
|---|---|---|
| Framework | Next.js **16.4** App Router | Not the Next.js in your training data. Read `node_modules/next/dist/docs/` before using an unfamiliar API. |
| React | 19.2 + React Compiler | `reactCompiler: true` in `next.config.ts`. Avoid manual `useMemo`/`useCallback`. |
| Styling | Tailwind 4 | Tokens in `app/globals.css` (`@theme inline`). No `tailwind.config`. |
| Components | shadcn (base-nova) on **Base UI** (`@base-ui/react`) | Not Radix. APIs differ, see gotchas. |
| Icons | Phosphor (`@phosphor-icons/react`) | Do not add Lucide. Server components import from `@phosphor-icons/react/ssr`. |
| Email | `resend` SDK v6 | Server only. |
| Dates | `date-fns` v4 | |
| Compose editor | Tiptap 3 (`@tiptap/react`, `starter-kit`, `extensions`) | Pinned exactly at 3.33.1. Client only (`immediatelyRender: false`). |
| `cn` | the `cn` package | `lib/utils.ts` re-exports it. |

## 3. Commands

```bash
npm run dev        # http://localhost:3000
npm run build
npx eslint .
npx tsc --noEmit
```

There is no test suite. Verify with `tsc`, `eslint`, and by running the app.

## 4. Environment

| Variable | Purpose |
|---|---|
| `AUTH_USERNAME`, `AUTH_PASSWORD` | The single admin login. |
| `AUTH_SECRET` | At least 16 chars. Signs the session cookie. `lib/auth.ts` throws if missing. |
| `RESEND_API_KEY` | Present: live Resend data and sending. Absent: mock data, sending disabled. |

`.env` is git-ignored; `.env.example` is the template. Never commit or print real values.

## 5. Directory map

```
proxy.ts                     Route guard (Next 16 name for middleware)
lib/
  auth.ts                    HMAC session tokens (Web Crypto), credential check
  types.ts                   Domain types: Email, EmailSummary, Domain, statuses
  format.ts                  Date/address formatting, status labels + tones
  attachments.ts             Inline-viewable allowlist, attachment URLs, size limit, cid: resolver
  signature.ts               Per-user signature storage (Resend template per username; memory without an API key)
  signature-html.ts          Signature fields, validation, HTML/text rendering (client-safe)
  outgoing.ts                Builds sent HTML/text: editor HTML styling, reply/forward quote, data: -> cid images
  rich-text.ts               Tiptap document -> plain-text copy
  list-origin.ts             Client flag: message opened from its list (phone back = history.back)
  data/
    index.ts                 PUBLIC data API + mock adapter + dispatch
    resend.ts                Live adapter (React cache()-wrapped fetches)
    parse.ts                 Resend -> app mapping (addresses, statuses)
    mock.ts                  Sample emails and domains
app/
  layout.tsx                 Root: fonts, TooltipProvider, Toaster, viewport
  page.tsx                   Redirects to /inbox
  manifest.ts, icon.svg, apple-icon.tsx
                             Installable PWA (home screen, standalone); public in proxy.ts
  login/page.tsx, actions.ts Login page; login/logout server actions
  (app)/                     Authenticated shell
    layout.tsx               Sidenav / bottom nav, loads counts (force-dynamic)
    inbox/, inbox/[id]/      -> MailboxPage mailbox="inbox"
    sent/,  sent/[id]/       -> MailboxPage mailbox="sent"
    compose/page.tsx         Builds initial values for new/reply/forward
    compose/actions.ts       sendEmail server action (validation + Resend send)
    domains/page.tsx         Domain + DNS record status
    settings/page.tsx        Session info, signature editor, API key status
    settings/actions.ts      saveSignature server action
    {compose,domains,settings}/loading.tsx  Skeletons (components/app/page-skeleton.tsx)
    error.tsx, not-found.tsx
  api/attachments/[mailbox]/[emailId]/[attachmentId]/route.ts
                             Streams one attachment (view inline or ?download=1)
  api/sent-attachments/route.ts
                             POST ids -> which sent messages have attachments (Sent paperclips)
components/
  app/                       Shell: sidenav, bottom-nav, nav-config, page-header, page-skeleton,
                             pending-indicator, sign-out-button, user-menu, wordmark
  mail/                      mailbox-page (server), mailbox-shell, mail-list, mail-row,
                             attachment-flags, attachment-list, attachment-viewer (lightbox),
                             mail-detail, mail-empty-detail, mail-actions,
                             email-body, initials-avatar, pull-to-refresh, status-chip
  compose/compose-form.tsx   Client compose form (attachments, original message, submit)
  compose/rich-text-editor.tsx  Tiptap toolbar + editable area
  login-form.tsx
  ui/                        shadcn primitives (generated; edit sparingly)
DESIGN.md                    Design contract: tokens, type, layout, motion
```

## 6. How it works

### Auth
1. `proxy.ts` runs on every non-static path, verifies the `rm_session` cookie and redirects to `/login?next=...` when it's invalid.
2. `app/login/actions.ts` checks credentials in constant time, sets a 7-day httpOnly cookie, and only redirects to same-origin relative `next` paths.
3. The signing key is `AUTH_SECRET|username|password`, so changing any of them signs everyone out.
4. Server components that need the user call `verifySessionToken(cookies().get(SESSION_COOKIE))`.

### Data
- **UI code only imports from `@/lib/data`**, never from `resend.ts` or `mock.ts` directly.
- `dataSource()` returns `"resend"` or `"mock"` based on `RESEND_API_KEY`.
- Both adapters implement the same functions: `listEmails(mailbox, query?)`, `getEmail(id, mailbox?)`, `getAttachment(mailbox, emailId, attachmentId)`, `sentAttachmentFlags(ids)`, `noteSentAttachments(id, has)`, `countUnread`, `mailboxCounts`, `listDomains`, `listSenderAddresses`.
- **Adding a data function:** add it to both `mockAdapter` (index.ts) and `resendAdapter` (resend.ts), then export a dispatcher in index.ts.
- Live fetches are wrapped in React `cache()` so the layout and page share one request per render.
- Live errors throw `ResendDataError`; `app/(app)/error.tsx` shows a Resend-specific message for them.
- Live limits: the latest 100 messages per mailbox, search filters in memory, and there are no snippets, no read state and no delete endpoint.

### Mailbox screens
- `/inbox`, `/inbox/[id]`, `/sent`, `/sent/[id]` all render `components/mail/mailbox-page.tsx`.
- The URL decides the layout: with an `id`, phones show only the detail pane; `lg`+ shows list and detail side by side (`mailbox-shell.tsx`).
- Search is a plain GET form with `?q=`, and row links keep `q`.
- An empty live mailbox explains why via `describeEmpty` (e.g. no domain has receiving enabled).
- HTML bodies render in a sandboxed iframe (`email-body.tsx`) with `sandbox="allow-same-origin allow-popups allow-popups-to-escape-sandbox"`. Scripts, forms and top-level navigation stay blocked. `allow-same-origin` lets the parent measure the document so the frame grows to its content height (no scroll inside a scroll) and wide layouts are scaled to fit. **Never add `allow-scripts`**: combined with `allow-same-origin` it would let the message escape the sandbox. Injected `<base target="_blank">` makes links open in a new tab.

### Attachments
- Email metadata only lists attachments. The bytes come from Resend's attachment endpoints (`emails.receiving.attachments.get` / `emails.attachments.get`), which return a signed `download_url` that expires.
- `attachment-list.tsx` (rendered by `mail-detail.tsx`) links to `/api/attachments/<mailbox>/<emailId>/<attachmentId>`. The route resolves a fresh signed URL on each request and streams the bytes, so the browser never sees the signed URL. It passes `Range` through (206 responses; Safari needs them for video) and sends `Cache-Control: private, max-age=600` so thumbnails and the lightbox share one download.
- **Preview:** images (up to 15 MB) show as thumbnails. Images, PDFs, plain text, audio and video (`previewKind`, which is exactly `isViewableInline`: PDF, raster images, plain text, audio, video) open in the lightbox (`attachment-viewer.tsx`: arrows/keys/swipe, download, PDF "open in new tab"; text loads the first 512 KB into a `<pre>`). Everything else is a download-only chip (`?download=1`, always `Content-Disposition: attachment`); archives, programs and scripts (`isRiskyFile`) get a caution icon. Compose chips use the same lightbox: uploads through object URLs (`objectUrlFor`, released on remove/unmount), forwarded files through the route.
- **Security:** never add HTML or SVG to the inline allowlist, because they would run script on this origin with the session cookie. Responses send `nosniff` and a sandbox CSP (except PDFs, which Chrome's viewer won't load under one). The route checks the session itself, because `proxy.ts` skips paths that end in image extensions.
- Sample-data attachments have no files, so their links return 404.
- Sent mail calls `emails.attachments.list` in addition to `emails.get` (when the list call fails, the message shows no attachments).
- **Inline parts** (`content_disposition: inline` with a Content-ID: signature logos, pasted images) are `inline: true` (`mapAttachment` in `parse.ts`). They're hidden from attachment lists and paperclips when the message has HTML (`fileAttachments`). Resend already converts inbound cid: images to data: URIs; sent HTML keeps `cid:` links, which `resolveCidImages` points at the attachment route.
- **Sent paperclips:** Resend's sent list has no attachment data, so Sent rows arrive with `hasAttachments: null`. `AttachmentFlagsProvider` (`components/mail/attachment-flags.tsx`) posts those ids in batches of 10 to `/api/sent-attachments`. The server looks each one up through a one-at-a-time queue (350ms gap, retries on `rate_limit_exceeded`) and caches the answer in memory for the life of the process; `sendEmail` and opening a message also fill the cache.

### Signatures
- Each user has one signature, edited in Settings (`components/settings/signature-form.tsx`) and stored in the Resend account as a template with alias `dashboard-signature-<username>` (`lib/signature.ts`). No database.
- Compose shows an Include signature switch with a preview. The form only posts on/off; `sendEmail` loads the signature for the session user and places it between the note and the quoted or forwarded original, in both HTML and text.

### Compose
- `/compose?reply=<id>` or `?forward=<id>` prefills from `getEmail`.
- `sendEmail` checks the session itself (Server Actions are reachable without the UI), validates From/To/Cc/Bcc/Subject/Body/attachments and returns `fieldErrors` or `error`. On success, the client toasts and pushes to `/sent`.
- **Submit goes through `onSubmit` + `startTransition(formAction(fd))`, not `<form action>`.** React 19 resets uncontrolled fields after a form action returns, which wiped the draft on every validation or send error. Don't switch back.
- **Body:** Tiptap editor (`rich-text-editor.tsx`). On submit the form posts `html` (editor HTML) and `body` (plain text via `docToText`). The server inlines styles for mail clients (`styleEditorHtml`: no paragraph margins, so Enter is a new line) and wraps it in a document (`wrapDocument`). Ctrl/Cmd+Enter sends.
- **Replies and forwards:** the editor starts empty; the original shows collapsed under it and can be left out. The form posts `sourceMode`, `sourceMailbox`, `sourceEmailId` and `includeOriginal`; the server re-reads the original and appends the quote (`buildQuote`: reply = "On ..., X wrote:" + blockquote; forward = header block + original body). Original `<style>` blocks go in `<head>`; data: images become cid: inline attachments (Gmail blocks data: images), and inline parts referenced by cid: are re-attached with their Content-ID. Replies send `In-Reply-To` / `References` from the original Message-ID so they thread. Replying to a sent message goes to its recipients. A forward may have an empty note.
- **Attachments:** picked (paperclip in the phone top bar, "Attach files" button) or dropped onto the form; held in React state and appended to the FormData on submit. Sent to Resend as base64 `content` (a raw Buffer would be JSON-encoded as a number array). Forward lists the original's files as removable chips; only their ids are posted (`forwardAttachment`) and the server fetches the bytes via `getAttachment`.
- **Size limit:** `MAX_ATTACHMENT_BYTES` (25 MB total including forwarded and inline images, `lib/attachments.ts`), checked on the client and the server. Resend's cap is 40 MB after base64. `next.config.ts` raises `serverActions.bodySizeLimit` (default 1 MB) and `proxyClientMaxBodySize` (default 10 MB, silently truncates) to 27 MB; keep them above the limit.
- Sender options come from `listSenderAddresses`: past sent `from` addresses plus `hello@<verified domain>`.

### Navigation
- `components/app/nav-config.ts` is the single list of nav items, used by both sidenav and bottom nav.
- Breakpoints: under `md` shows the bottom tab bar, `md` to `lg` a 64px icon rail, and `lg`+ a 240px sidenav with a 380px list.

### Mobile / app feel
- **Task screens hide the tab bar** (`isTaskScreen` in `bottom-nav.tsx`): message detail and compose. Detail has its own bottom Reply / Forward bar (`mail-detail.tsx`, `lg:hidden`); compose puts Send in the top bar so it stays above the keyboard.
- **Instant feedback:** mailbox routes have no `loading.tsx`, because it would blank the desktop list on every row click. Instead, `PendingDetail` (`components/app/pending-indicator.tsx`, inside each row `Link`, uses `useLinkStatus`) shows a progress bar and, on phones, a message skeleton that slides in. Tabs highlight optimistically and show `PendingBar`. Compose, Domains and Settings use `loading.tsx`.
- **Back on phones** uses `router.back()` when the message was opened from the list (`lib/list-origin.ts`), so it is instant from the router cache. Otherwise it falls back to a normal link.
- **List scroll memory + pull-to-refresh:** `components/mail/pull-to-refresh.tsx` owns the list scroll. It saves `scrollTop` per mailbox+query (lists remount on every message route) and skips the row entrance animation on return. Touch pull-down calls `router.refresh()`.
- **Inputs on phones are at least 16px** (`text-base`, `lg:` for smaller) or iOS zooms on focus.
- Global touch CSS (`globals.css`): `overscroll-behavior: none` on html/body, no tap highlight, `touch-action: manipulation` on controls. Utilities: `pb-safe` (bottom bars), `safe-x` (landscape notch, on the shell), `progress-slide`.
- Viewport sets `interactiveWidget: "resizes-content"` (the Android keyboard resizes the layout).
- **Testing phone layouts in Chrome:** the automation window can't be resized. Open a same-origin page without React (e.g. `/manifest.webmanifest`), inject a 390x844 `<iframe>` of the route and drive it with JS. The session cookie still applies.

## 7. Rules and gotchas

- **Next 16:** middleware is `proxy.ts`, exporting `proxy`. `params` and `searchParams` are Promises, so await them. Use the global `PageProps<"/route">` / `LayoutProps<"/">` types.
- **Base UI, not Radix:**
  - `Button` rendering a link: `<Button render={<Link href=... />} nativeButton={false}>`.
  - `DropdownMenuLabel` must be inside `DropdownMenuGroup`.
  - Triggers use `render={...}` instead of `asChild`.
  - `ToggleGroup` value is an array.
- **Design (see DESIGN.md):**
  - No raw hex in components; use tokens.
  - Pastel colour only for status chips.
  - Serif (`font-heading`) only for headings and counts.
  - Borders instead of shadows.
  - Touch targets at least 44px on mobile.
  - Animate only transform and opacity.
- **Scroll:** the body never scrolls inside the app. Panes use `grid-rows-[auto_minmax(0,1fr)]` and a `.scroll-owner` child, and every scroll container's ancestors need `min-h-0`.
- **Server-only:** `lib/data/*` imports `server-only`. Client components get data through props or server actions.
- **Shell (Claude Code on Windows):** don't `cd` in Bash calls; use absolute paths.
- `AGENTS.md` has a block managed by `next dev`. Don't edit inside it; it gets re-added.
- **npm overrides:** `package.json` forces `minimatch@^11.0.1` under `@ts-morph/common` (shadcn CLI → ts-morph 26 pins a vulnerable minimatch 10; no fixed shadcn release yet). Drop it once shadcn ships ts-morph ≥ 28. Keep `npm audit` at 0.
- **Dependency updates stop a running `next dev`** (500s until restarted). Next 16 refuses a second dev server in the same folder; to verify on another port, use `next build` + `next start -p 3001`.

## 8. Current state

**Status (as of 2026-12-02):** UI complete; live Resend adapter complete; env login working; attachment view/download working; rich-text sending with attachments, threaded replies and full forwards; Sent paperclips; per-user signatures; mobile app-feel pass done (installable PWA); `npm audit` reports 1 new cross-spawn advisory (fix with `npm audit fix`).

- The connected Resend team now has real inbound and sent mail.

**Known gaps / likely next work**
- [x] Attachment view/download (2026-11-23).
- [x] Sending attachments, incl. forwarding originals (2026-11-25).
- [x] Paperclip on Sent list rows (lazy lookup + server cache, 2026-11-25).
- [ ] Pagination past 100 messages.
- [ ] Inbound webhook / real-time receiving.
- [ ] Snippets for live mail (would need a per-message fetch or a cache).
- [x] HTML compose (Tiptap, 2026-11-25).
- [ ] Reply-all, drafts and signatures.
- [ ] Sent-paperclip cache is in memory; it refills after a server restart.
- [ ] Sender list guesses `hello@<domain>`; may want a configurable list.
- [ ] Single shared admin login; a real user store later (accepted debt in DESIGN.md section 8).
- [ ] No automated tests.

## Change log

Newest first. One line per meaningful change: date, what, key files.

- 2026-12-02 — Brought the attachment, rich-text compose and mobile work (2026-11-23 and 2026-11-25 entries below, built in the `email-dashboard-resend` copy) into this repo and re-wired per-user signatures into the new compose flow (`compose-form.tsx`, `compose/actions.ts`, `compose/page.tsx`).
- 2026-10-08 — Per-user HTML signatures editable from Settings, stored as Resend templates (`lib/signature.ts`, `lib/signature-html.ts`, `signature-form.tsx`, `settings/actions.ts`).
- 2026-11-25 — Attachment previews: image thumbnails and a full-screen lightbox for images, PDFs, text, audio and video in the message view and compose; download-only chips with a caution for risky types; route supports byte ranges and a short private cache (`attachment-list.tsx`, `attachment-viewer.tsx`, `lib/attachments.ts`, `compose-form.tsx`, `mail-detail.tsx`, `api/attachments/.../route.ts`).
- 2026-11-25 — Rich-text compose (Tiptap) with plain-text copy; replies/forwards quote the original as HTML (collapsible, removable) with inline images re-attached as cid:; replies thread via In-Reply-To/References; replying to sent mail goes to its recipients; inline parts hidden from attachment lists and paperclips; Sent list paperclips via lazy lookup + cache; dead "Delete message" menu item replaced with Reply/Forward/Copy ID; DESIGN.md debt table and specs updated (`lib/outgoing.ts`, `lib/rich-text.ts`, `rich-text-editor.tsx`, `compose-form.tsx`, `compose/actions.ts`, `compose/page.tsx`, `attachment-flags.tsx`, `api/sent-attachments/route.ts`, `lib/data/*`, `mail-detail.tsx`, `mail-actions.tsx`, `globals.css`).
- 2026-11-25 — Sending attachments: file picker, drag and drop and removable chips in compose; forward keeps the original attachments; 25 MB total limit; Server Action and proxy body limits raised; `sendEmail` now verifies the session; fixed the draft being wiped after a failed send (`compose-form.tsx`, `compose/actions.ts`, `compose/page.tsx`, `lib/attachments.ts`, `next.config.ts`).
- 2026-11-23 — Security updates to reach 0 `npm audit` findings: `npm audit fix` for transitive packages, `next` 16.3.4 → 16.4.6, and a minimatch override for shadcn's ts-morph (`package.json`).
- 2026-11-23 — Mobile app-feel pass: the email iframe auto-sizes with no nested scroll, wide mail is scaled to fit and links work; tab bar hidden on detail/compose; bottom Reply/Forward bar; Send in the compose top bar; 16px inputs; instant skeletons and progress bar; history-based back with list scroll memory; pull-to-refresh; loading.tsx for compose/domains/settings; PWA manifest and icons; global touch CSS (`email-body.tsx`, `mail-detail.tsx`, `bottom-nav.tsx`, `pending-indicator.tsx`, `pull-to-refresh.tsx`, `list-origin.ts`, `globals.css`, `app/manifest.ts`, `proxy.ts`).
- 2026-11-23 — Attachments can now be opened and downloaded: new `getAttachment` data function, a streaming route at `app/api/attachments/...`, view and download links in `mail-detail.tsx`, and Sent mail now lists its attachments (`lib/attachments.ts`, `lib/data/*`).
- 2026-09-16 — Added PROJECT.md agent guide; linked from CLAUDE.md and AGENTS.md.
- 2026-09-04 — Built dashboard: Next 16 UI, env login, live Resend adapter (commit `24ae22d`).
