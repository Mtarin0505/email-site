"use client";

import { useState, type ReactNode } from "react";
import { EditorContent, useEditorState, type Editor } from "@tiptap/react";
import {
  LinkSimpleIcon,
  ListBulletsIcon,
  ListNumbersIcon,
  QuotesIcon,
  TextBIcon,
  TextItalicIcon,
  TextStrikethroughIcon,
  TextTSlashIcon,
  TextUnderlineIcon,
} from "@phosphor-icons/react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

/**
 * Formatting toolbar + editable area for compose. The editor instance is
 * created by the form (it reads the HTML on submit) and passed in.
 */
export function RichTextEditor({
  editor,
  invalid,
  className,
}: {
  editor: Editor | null;
  invalid?: boolean;
  className?: string;
}) {
  const active = useEditorState({
    editor,
    selector: ({ editor: e }) =>
      e
        ? {
            bold: e.isActive("bold"),
            italic: e.isActive("italic"),
            underline: e.isActive("underline"),
            strike: e.isActive("strike"),
            link: e.isActive("link"),
            bulletList: e.isActive("bulletList"),
            orderedList: e.isActive("orderedList"),
            blockquote: e.isActive("blockquote"),
          }
        : null,
  });
  const [linkOpen, setLinkOpen] = useState(false);
  const [linkUrl, setLinkUrl] = useState("");

  function openLink() {
    if (!editor) return;
    setLinkUrl((editor.getAttributes("link").href as string | undefined) ?? "");
    setLinkOpen(true);
  }

  function applyLink() {
    if (!editor) return;
    let url = linkUrl.trim();
    if (!url) {
      editor.chain().focus().extendMarkRange("link").unsetLink().run();
    } else {
      if (!/^(https?:|mailto:)/i.test(url)) {
        url = url.includes("@") && !url.includes("/") ? `mailto:${url}` : `https://${url}`;
      }
      const chain = editor.chain().focus().extendMarkRange("link");
      if (editor.state.selection.empty && !editor.isActive("link")) {
        // Nothing selected: insert the URL itself as the link text.
        chain.insertContent({ type: "text", text: linkUrl.trim(), marks: [{ type: "link", attrs: { href: url } }] }).run();
      } else {
        chain.setLink({ href: url }).run();
      }
    }
    setLinkOpen(false);
  }

  const disabled = !editor;

  return (
    <div className={cn("rich-editor flex flex-col", className)}>
      <div
        role="toolbar"
        aria-label="Formatting"
        className="-mx-1 flex items-center gap-0.5 overflow-x-auto pb-2 [scrollbar-width:none]"
      >
        <ToolButton label="Bold" shortcut="Ctrl+B" pressed={active?.bold} disabled={disabled} onClick={() => editor?.chain().focus().toggleBold().run()}>
          <TextBIcon weight="bold" />
        </ToolButton>
        <ToolButton label="Italic" shortcut="Ctrl+I" pressed={active?.italic} disabled={disabled} onClick={() => editor?.chain().focus().toggleItalic().run()}>
          <TextItalicIcon />
        </ToolButton>
        <ToolButton label="Underline" shortcut="Ctrl+U" pressed={active?.underline} disabled={disabled} onClick={() => editor?.chain().focus().toggleUnderline().run()}>
          <TextUnderlineIcon />
        </ToolButton>
        <ToolButton label="Strikethrough" desktopOnly pressed={active?.strike} disabled={disabled} onClick={() => editor?.chain().focus().toggleStrike().run()}>
          <TextStrikethroughIcon />
        </ToolButton>
        <Divider />
        <ToolButton label="Link" pressed={active?.link || linkOpen} disabled={disabled} onClick={() => (linkOpen ? setLinkOpen(false) : openLink())}>
          <LinkSimpleIcon />
        </ToolButton>
        <ToolButton label="Bulleted list" pressed={active?.bulletList} disabled={disabled} onClick={() => editor?.chain().focus().toggleBulletList().run()}>
          <ListBulletsIcon />
        </ToolButton>
        <ToolButton label="Numbered list" pressed={active?.orderedList} disabled={disabled} onClick={() => editor?.chain().focus().toggleOrderedList().run()}>
          <ListNumbersIcon />
        </ToolButton>
        <ToolButton label="Quote" pressed={active?.blockquote} disabled={disabled} onClick={() => editor?.chain().focus().toggleBlockquote().run()}>
          <QuotesIcon />
        </ToolButton>
        <Divider className="hidden lg:block" />
        <ToolButton label="Clear formatting" desktopOnly disabled={disabled} onClick={() => editor?.chain().focus().unsetAllMarks().clearNodes().run()}>
          <TextTSlashIcon />
        </ToolButton>
      </div>

      {linkOpen && (
        <div className="mb-2 flex items-center gap-2">
          <Input
            autoFocus
            type="url"
            inputMode="url"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            placeholder="https://example.com"
            aria-label="Link address"
            value={linkUrl}
            onChange={(e) => setLinkUrl(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                applyLink();
              } else if (e.key === "Escape") {
                e.preventDefault();
                setLinkOpen(false);
                editor?.commands.focus();
              }
            }}
            className="h-11 min-w-0 flex-1 font-mono text-base lg:h-8 lg:text-[0.8125rem]"
          />
          <Button type="button" className="h-11 lg:h-8" onClick={applyLink}>
            {linkUrl.trim() ? "Apply" : "Remove"}
          </Button>
        </div>
      )}

      {editor ? (
        <EditorContent
          editor={editor}
          aria-invalid={invalid ? true : undefined}
          className="flex min-h-[40vh] flex-col text-base leading-[1.65] lg:min-h-72 lg:text-[0.9375rem] [&>.ProseMirror]:flex-1"
        />
      ) : (
        // Same footprint before the editor mounts (it renders client-only).
        <div aria-hidden="true" className="min-h-[40vh] lg:min-h-72" />
      )}
    </div>
  );
}

function ToolButton({
  label,
  shortcut,
  desktopOnly,
  pressed,
  disabled,
  onClick,
  children,
}: {
  label: string;
  shortcut?: string;
  /** Hidden on phones so the toolbar fits 390px without scrolling. */
  desktopOnly?: boolean;
  pressed?: boolean;
  disabled?: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      aria-pressed={pressed ?? undefined}
      title={shortcut ? `${label} (${shortcut})` : label}
      disabled={disabled}
      // Keep the editor's selection (and the phone keyboard) when tapping.
      onMouseDown={(e) => e.preventDefault()}
      onClick={onClick}
      className={cn(
        "flex size-11 shrink-0 items-center justify-center rounded-md text-muted-foreground outline-none transition-colors duration-150 ease-out [&_svg]:size-[1.125rem]",
        "hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50 lg:size-8",
        pressed && "bg-muted text-foreground",
        desktopOnly && "hidden lg:flex",
      )}
    >
      {children}
    </button>
  );
}

function Divider({ className }: { className?: string }) {
  return <span aria-hidden="true" className={cn("mx-1 h-5 w-px shrink-0 bg-border", className)} />;
}
