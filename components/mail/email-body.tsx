"use client";

import { useEffect, useRef, useState } from "react";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";

type Props = {
  text: string;
  html?: string;
};

/**
 * Baseline styles injected into the message document. The iframe is always
 * a white sheet (bg-white), so these are plain values rather than app tokens.
 * `display: flow-root` on body stops child margins collapsing through it, so
 * body.scrollHeight is the true content height.
 */
const BASE_HEAD = `<base target="_blank"><style>
html{overflow:hidden}
body{margin:0;display:flow-root;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,Helvetica,Arial,sans-serif;font-size:15px;line-height:1.55;color:#111111;overflow-wrap:break-word;-webkit-text-size-adjust:100%;text-size-adjust:100%}
img{max-width:100%;height:auto}
pre{white-space:pre-wrap}
blockquote{margin:0.5em 0 0.5em 0.25em;padding-left:0.75em;border-left:2px solid #e5e5e5}
</style>`;

/** Puts the baseline styles first in <head> so the message's own CSS wins. */
function withBaseHead(html: string): string {
  const head = /<head[^>]*>/i.exec(html);
  if (head) {
    const at = head.index + head[0].length;
    return html.slice(0, at) + BASE_HEAD + html.slice(at);
  }
  const root = /<html[^>]*>/i.exec(html);
  if (root) {
    const at = root.index + root[0].length;
    return `${html.slice(0, at)}<head>${BASE_HEAD}</head>${html.slice(at)}`;
  }
  return BASE_HEAD + html;
}

/**
 * Message body.
 *
 * HTML mail renders in a sandboxed iframe. Scripts, forms and top-level
 * navigation are all blocked. `allow-same-origin` (without `allow-scripts`,
 * so nothing in the message can run) lets this component measure the
 * document: the frame grows to its content height, so the page has one
 * scroll instead of a scroll-in-a-scroll, and wide newsletter layouts are
 * scaled down to fit the screen. `allow-popups` lets links open in a new tab.
 */
export function EmailBody({ text, html }: Props) {
  const hasHtml = Boolean(html?.trim());
  const hasText = Boolean(text.trim());
  const [view, setView] = useState<"html" | "text">(hasHtml ? "html" : "text");

  if (!hasHtml && !hasText) {
    return (
      <p className="text-sm text-muted-foreground">This message has no body.</p>
    );
  }

  return (
    <div className="flex flex-col gap-3">
      {hasHtml && hasText && (
        <ToggleGroup
          value={[view]}
          onValueChange={(v) => {
            const next = v[0];
            if (next === "html" || next === "text") setView(next);
          }}
          aria-label="Body format"
          className="self-start"
        >
          <ToggleGroupItem value="html" aria-label="Rendered HTML">
            Rendered
          </ToggleGroupItem>
          <ToggleGroupItem value="text" aria-label="Plain text">
            Plain text
          </ToggleGroupItem>
        </ToggleGroup>
      )}

      {view === "html" && hasHtml ? (
        <HtmlFrame html={html as string} />
      ) : (
        <div className="max-w-[72ch] text-[0.9375rem] leading-[1.65] whitespace-pre-wrap [overflow-wrap:anywhere]">
          {text}
        </div>
      )}
    </div>
  );
}

function HtmlFrame({ html }: { html: string }) {
  const ref = useRef<HTMLIFrameElement>(null);
  const [height, setHeight] = useState<number | null>(null);

  /** Size the frame to its content and scale wide layouts to fit. */
  function fit() {
    const frame = ref.current;
    const doc = frame?.contentDocument;
    const body = doc?.body;
    if (!frame || !doc || !body) return;

    body.style.transform = "";
    body.style.width = "";
    const available = frame.clientWidth;
    if (available === 0) return;
    const contentWidth = Math.max(doc.documentElement.scrollWidth, body.scrollWidth);

    let scale = 1;
    if (contentWidth > available + 1) {
      scale = available / contentWidth;
      body.style.width = `${contentWidth}px`;
      body.style.transformOrigin = "0 0";
      body.style.transform = `scale(${scale})`;
    }
    setHeight(Math.ceil(body.scrollHeight * scale));
  }

  // Refit when the pane width changes (rotation, window resize). Also fit
  // once on mount: the frame may have loaded before hydration attached
  // onLoad.
  useEffect(() => {
    const frame = ref.current;
    if (!frame) return;
    if (frame.contentDocument?.readyState === "complete") fit();
    let lastWidth = frame.clientWidth;
    const observer = new ResizeObserver(() => {
      if (frame.clientWidth !== lastWidth) {
        lastWidth = frame.clientWidth;
        fit();
      }
    });
    observer.observe(frame);
    return () => observer.disconnect();
  }, []);

  return (
    <iframe
      ref={ref}
      title="Message content"
      srcDoc={withBaseHead(html)}
      sandbox="allow-same-origin allow-popups allow-popups-to-escape-sandbox"
      referrerPolicy="no-referrer"
      onLoad={fit}
      style={{ height: height ?? undefined }}
      className="block min-h-24 w-full rounded-md bg-white"
    />
  );
}
