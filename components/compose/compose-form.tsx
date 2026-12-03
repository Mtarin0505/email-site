"use client";

import {
  startTransition,
  useActionState,
  useEffect,
  useId,
  useRef,
  useState,
  type DragEvent,
  type FormEvent,
} from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEditor } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import { Placeholder } from "@tiptap/extensions";
import {
  ArrowCounterClockwiseIcon,
  CaretDownIcon,
  PaperclipIcon,
  PaperPlaneTiltIcon,
  WarningCircleIcon,
  XIcon,
} from "@phosphor-icons/react";
import { sendEmail, type SendState } from "@/app/(app)/compose/actions";
import { RichTextEditor } from "@/components/compose/rich-text-editor";
import {
  AttachmentViewer,
  objectUrlFor,
  releaseObjectUrl,
  type PreviewItem,
} from "@/components/mail/attachment-viewer";
import { EmailBody } from "@/components/mail/email-body";
import { docToText } from "@/lib/rich-text";
import { previewDocument } from "@/lib/signature-html";
import {
  attachmentUrl,
  MAX_ATTACHMENT_BYTES,
  MAX_ATTACHMENT_LABEL,
  previewKind,
} from "@/lib/attachments";
import { formatBytes } from "@/lib/format";
import type { Attachment, Mailbox } from "@/lib/types";
import { cn } from "@/lib/utils";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import {
  Field,
  FieldError,
  FieldGroup,
  FieldLabel,
} from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Spinner } from "@/components/ui/spinner";
import { Switch } from "@/components/ui/switch";
import { toast } from "@/components/ui/toast";

type Sender = { label: string; email: string };

/**
 * The message being replied to or forwarded. It is shown (collapsed) under
 * the editor and quoted below the note by the server when sending; forwards
 * also carry its attachments by default.
 */
export type ComposeOriginal = {
  mode: "reply" | "forward";
  mailbox: Mailbox;
  emailId: string;
  /** "On ..., X wrote:" or the forwarded-message header lines. */
  header: string[];
  text: string;
  html?: string;
  attachments: Attachment[];
};

type Props = {
  senders: Sender[];
  initial: { to: string; subject: string };
  mode: "new" | "reply" | "forward";
  /** Where Discard goes: the message being answered, or the inbox. */
  backHref: string;
  original?: ComposeOriginal;
  /** Rendered signature for the signed-in user, or null when none is set. */
  signatureHtml: string | null;
};

const PLACEHOLDER = {
  new: "Write your message",
  reply: "Write your reply",
  forward: "Add a note (optional)",
} as const;

/** A file picked or dropped in this form. */
type Upload = { key: string; file: File };

const fileKey = (f: File) => `${f.name}:${f.size}:${f.lastModified}`;

const initialState: SendState = {};

const TITLE = {
  new: "New message",
  reply: "Reply",
  forward: "Forward",
} as const;

export function ComposeForm({
  senders,
  initial,
  mode,
  backHref,
  original,
  signatureHtml,
}: Props) {
  const router = useRouter();
  const [state, formAction, pending] = useActionState(sendEmail, initialState);
  const [from, setFrom] = useState(senders[0]?.email ?? "");
  const [showCcBcc, setShowCcBcc] = useState(false);
  const [uploads, setUploads] = useState<Upload[]>([]);
  const [forwarded, setForwarded] = useState<Attachment[]>(original?.attachments ?? []);
  const [includeOriginal, setIncludeOriginal] = useState(true);
  const [includeSignature, setIncludeSignature] = useState(Boolean(signatureHtml));
  const [showOriginal, setShowOriginal] = useState(false);
  const [dragging, setDragging] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);
  const formRef = useRef<HTMLFormElement>(null);
  const editor = useEditor({
    // The editor renders client-only; the form shows a same-size box first.
    immediatelyRender: false,
    autofocus: mode === "reply" ? "start" : false,
    extensions: [
      StarterKit.configure({
        heading: false,
        code: false,
        codeBlock: false,
        horizontalRule: false,
        link: { openOnClick: false, autolink: true, defaultProtocol: "https" },
      }),
      Placeholder.configure({ placeholder: PLACEHOLDER[mode] }),
    ],
    editorProps: {
      attributes: {
        "aria-label": "Message",
        "aria-multiline": "true",
        role: "textbox",
      },
      handleKeyDown: (_view, event) => {
        // Ctrl/Cmd+Enter sends, as in most mail apps.
        if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) {
          formRef.current?.requestSubmit();
          return true;
        }
        return false;
      },
    },
  });
  const totalBytes =
    uploads.reduce((sum, u) => sum + u.file.size, 0) +
    forwarded.reduce((sum, a) => sum + a.size, 0);
  const attachmentCount = uploads.length + forwarded.length;
  const [previewIndex, setPreviewIndex] = useState<number | null>(null);
  // Same order as the chips: forwarded files first, then uploads.
  const previewItems: PreviewItem[] = [
    ...forwarded.map((a) => ({
      key: `fwd-${a.id}`,
      filename: a.filename,
      contentType: a.contentType,
      size: a.size,
      src: original ? attachmentUrl(original.mailbox, original.emailId, a.id) : "",
      downloadHref: original
        ? attachmentUrl(original.mailbox, original.emailId, a.id, { download: true })
        : undefined,
    })),
    ...uploads.map((u) => ({
      key: u.key,
      filename: u.file.name,
      contentType: u.file.type,
      size: u.file.size,
      src: objectUrlFor(u.file),
    })),
  ];
  // Free the object URLs of picked files when leaving compose.
  const uploadsRef = useRef(uploads);
  useEffect(() => {
    uploadsRef.current = uploads;
  }, [uploads]);
  useEffect(
    () => () => {
      for (const u of uploadsRef.current) releaseObjectUrl(u.file);
    },
    [],
  );
  const ids = {
    from: useId(),
    to: useId(),
    cc: useId(),
    bcc: useId(),
    subject: useId(),
    signature: useId(),
  };
  const errors = state.fieldErrors ?? {};

  useEffect(() => {
    if (state.ok) {
      toast.add({
        type: "success",
        title: "Message sent",
        description: state.id ? `Resend id ${state.id}` : undefined,
      });
      router.push("/sent");
    }
  }, [state.ok, state.id, router]);

  function addFiles(files: File[]) {
    let running = totalBytes;
    const accepted: Upload[] = [];
    const rejected: string[] = [];
    for (const file of files) {
      const key = fileKey(file);
      if (uploads.some((u) => u.key === key) || accepted.some((u) => u.key === key)) {
        continue;
      }
      if (file.size === 0) {
        rejected.push(`"${file.name}" is empty`);
        continue;
      }
      if (running + file.size > MAX_ATTACHMENT_BYTES) {
        rejected.push(
          `"${file.name}" (${formatBytes(file.size)}) would go over the ${MAX_ATTACHMENT_LABEL} limit`,
        );
        continue;
      }
      running += file.size;
      accepted.push({ key, file });
    }
    if (accepted.length) setUploads((prev) => [...prev, ...accepted]);
    if (rejected.length) {
      toast.add({
        type: "error",
        title: rejected.length === 1 ? "File not attached" : `${rejected.length} files not attached`,
        description: `${rejected.join(". ")}.`,
      });
    }
  }

  // Submitting through onSubmit (not <form action>) stops React from
  // resetting the fields after the action returns, so a validation or send
  // error never wipes the draft. Files live in state, not in the input.
  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    const formData = new FormData(event.currentTarget);
    if (editor && !editor.isEmpty) {
      formData.set("html", editor.getHTML());
      formData.set("body", docToText(editor.getJSON()));
    }
    for (const u of uploads) formData.append("attachments", u.file, u.file.name);
    for (const a of forwarded) formData.append("forwardAttachment", a.id);
    startTransition(() => formAction(formData));
  }

  function hasFiles(event: DragEvent) {
    return event.dataTransfer.types.includes("Files");
  }

  function handleDrop(event: DragEvent<HTMLFormElement>) {
    if (!hasFiles(event)) return;
    event.preventDefault();
    setDragging(false);
    // Skip dropped folders: they show up as zero-type "files" that can't be read.
    const files = [...event.dataTransfer.items]
      .filter((item) => item.kind === "file" && item.webkitGetAsEntry?.()?.isFile !== false)
      .map((item) => item.getAsFile())
      .filter((f): f is File => f !== null);
    addFiles(files);
  }

  const openPicker = () => fileInput.current?.click();

  return (
    <form
      ref={formRef}
      onSubmit={handleSubmit}
      noValidate
      onDragOver={(e) => {
        if (!hasFiles(e)) return;
        e.preventDefault();
        e.dataTransfer.dropEffect = "copy";
        if (!dragging) setDragging(true);
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDragging(false);
      }}
      onDrop={handleDrop}
      className="grid h-full min-h-0 grid-rows-[auto_minmax(0,1fr)]"
    >
      <input
        ref={fileInput}
        type="file"
        multiple
        hidden
        tabIndex={-1}
        aria-hidden="true"
        onChange={(e) => {
          const picked = [...(e.target.files ?? [])];
          // Reset so picking the same file again still fires change.
          e.target.value = "";
          addFiles(picked);
        }}
      />
      {original && (
        <>
          <input type="hidden" name="sourceMode" value={original.mode} />
          <input type="hidden" name="sourceMailbox" value={original.mailbox} />
          <input type="hidden" name="sourceEmailId" value={original.emailId} />
          <input type="hidden" name="includeOriginal" value={includeOriginal ? "1" : "0"} />
        </>
      )}
      <header className="flex h-(--topbar-h) shrink-0 items-center gap-2 border-b bg-card px-2 lg:bg-transparent lg:px-6">
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="size-11 lg:hidden"
          render={<Link href={backHref} />}
          nativeButton={false}
          aria-label="Discard and go back"
        >
          <XIcon className="size-5" />
        </Button>
        <h1 className="font-heading text-2xl leading-none">{TITLE[mode]}</h1>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="ml-auto size-11 lg:hidden"
          onClick={openPicker}
          aria-label="Attach files"
        >
          <PaperclipIcon className="size-5" />
        </Button>
        <Button
          type="submit"
          disabled={pending}
          className="mr-1 h-10 px-4 text-[0.9375rem] hover:bg-primary-hover active:scale-[0.98] lg:hidden"
        >
          {pending ? (
            <Spinner data-icon="inline-start" />
          ) : (
            <PaperPlaneTiltIcon data-icon="inline-start" />
          )}
          {pending ? "Sending" : "Send"}
        </Button>
        <div className="ml-auto hidden items-center gap-2 lg:flex">
          <Button type="button" variant="ghost" render={<Link href={backHref} />} nativeButton={false}>
            Discard
          </Button>
          <Button
            type="submit"
            disabled={pending}
            className="hover:bg-primary-hover active:scale-[0.98]"
          >
            {pending ? (
              <Spinner data-icon="inline-start" />
            ) : (
              <PaperPlaneTiltIcon data-icon="inline-start" />
            )}
            {pending ? "Sending" : "Send"}
          </Button>
        </div>
      </header>

      <div className="scroll-owner">
        <div className="pb-safe mx-auto flex w-full max-w-3xl flex-col gap-4 sm:p-4 lg:p-6">
          {state.error && (
            <Alert variant="destructive" role="alert" className="mx-4 mt-4 w-auto sm:mx-0 sm:mt-0">
              <WarningCircleIcon />
              <AlertTitle>Message not sent</AlertTitle>
              <AlertDescription>{state.error}</AlertDescription>
            </Alert>
          )}

          <div className="relative border-b bg-card sm:rounded-lg sm:border">
            <div
              aria-hidden="true"
              className={cn(
                "pointer-events-none absolute inset-0 z-10 flex items-center justify-center gap-2 rounded-[inherit] border-2 border-dashed border-ring bg-card/95 text-sm font-medium opacity-0 transition-opacity duration-150 ease-out",
                dragging && "opacity-100",
              )}
            >
              <PaperclipIcon className="size-5" />
              Drop files to attach
            </div>
            <FieldGroup className="gap-0">
              <Field
                orientation="horizontal"
                className="items-center gap-3 border-b px-4 py-2"
                data-invalid={errors.from ? true : undefined}
              >
                <FieldLabel htmlFor={ids.from} className="w-14 shrink-0 text-muted-foreground">
                  From
                </FieldLabel>
                <input type="hidden" name="from" value={from} />
                <Select value={from} onValueChange={(v) => setFrom(String(v ?? ""))}>
                  <SelectTrigger
                    id={ids.from}
                    aria-invalid={errors.from ? true : undefined}
                    className="h-9 w-full border-0 pl-0 font-mono text-[0.8125rem] lg:h-8"
                  >
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectGroup>
                      {senders.map((s) => (
                        <SelectItem key={s.email} value={s.email}>
                          <span className="flex flex-col">
                            <span className="text-sm">{s.label}</span>
                            <span className="font-mono text-xs text-muted-foreground">
                              {s.email}
                            </span>
                          </span>
                        </SelectItem>
                      ))}
                    </SelectGroup>
                  </SelectContent>
                </Select>
                {errors.from && <FieldError>{errors.from}</FieldError>}
              </Field>

              <Field
                orientation="horizontal"
                className="items-center gap-3 border-b px-4 py-2"
                data-invalid={errors.to ? true : undefined}
              >
                <FieldLabel htmlFor={ids.to} className="w-14 shrink-0 text-muted-foreground">
                  To
                </FieldLabel>
                <Input
                  id={ids.to}
                  name="to"
                  type="text"
                  inputMode="email"
                  autoComplete="off"
                  autoCapitalize="none"
                  autoCorrect="off"
                  spellCheck={false}
                  enterKeyHint="next"
                  defaultValue={initial.to}
                  aria-invalid={errors.to ? true : undefined}
                  placeholder="name@example.com, another@example.com"
                  className="h-9 border-0 px-0 font-mono text-base shadow-none focus-visible:ring-0 lg:h-8 lg:text-[0.8125rem]"
                />
                {!showCcBcc && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="xs"
                    className="h-9 shrink-0 px-2.5 text-muted-foreground lg:h-6"
                    onClick={() => setShowCcBcc(true)}
                  >
                    Cc / Bcc
                  </Button>
                )}
              </Field>
              {errors.to && (
                <p className="px-4 pt-1 pb-2 text-sm text-destructive">{errors.to}</p>
              )}

              {showCcBcc && (
                <>
                  <Field orientation="horizontal" className="items-center gap-3 border-b px-4 py-2">
                    <FieldLabel htmlFor={ids.cc} className="w-14 shrink-0 text-muted-foreground">
                      Cc
                    </FieldLabel>
                    <Input
                      id={ids.cc}
                      name="cc"
                      type="text"
                      inputMode="email"
                      autoCapitalize="none"
                      className="h-9 border-0 px-0 font-mono text-base focus-visible:ring-0 lg:h-8 lg:text-[0.8125rem]"
                    />
                  </Field>
                  <Field orientation="horizontal" className="items-center gap-3 border-b px-4 py-2">
                    <FieldLabel htmlFor={ids.bcc} className="w-14 shrink-0 text-muted-foreground">
                      Bcc
                    </FieldLabel>
                    <Input
                      id={ids.bcc}
                      name="bcc"
                      type="text"
                      inputMode="email"
                      autoCapitalize="none"
                      className="h-9 border-0 px-0 font-mono text-base focus-visible:ring-0 lg:h-8 lg:text-[0.8125rem]"
                    />
                  </Field>
                </>
              )}

              <Field
                orientation="horizontal"
                className="items-center gap-3 border-b px-4 py-2"
                data-invalid={errors.subject ? true : undefined}
              >
                <FieldLabel htmlFor={ids.subject} className="w-14 shrink-0 text-muted-foreground">
                  Subject
                </FieldLabel>
                <Input
                  id={ids.subject}
                  name="subject"
                  defaultValue={initial.subject}
                  aria-invalid={errors.subject ? true : undefined}
                  className="h-9 border-0 px-0 text-base focus-visible:ring-0 lg:h-8 lg:text-sm"
                />
              </Field>
              {errors.subject && (
                <p className="px-4 pt-1 pb-2 text-sm text-destructive">{errors.subject}</p>
              )}

              <Field className="px-4 py-3" data-invalid={errors.body ? true : undefined}>
                <RichTextEditor editor={editor} invalid={Boolean(errors.body)} />
                {errors.body && <FieldError>{errors.body}</FieldError>}
              </Field>

              {signatureHtml ? (
                <div className="flex flex-col gap-3 border-t px-4 py-3">
                  <input
                    type="hidden"
                    name="includeSignature"
                    value={includeSignature ? "on" : ""}
                  />
                  <div className="flex min-h-11 items-center gap-3 lg:min-h-0">
                    <Switch
                      id={ids.signature}
                      checked={includeSignature}
                      onCheckedChange={setIncludeSignature}
                    />
                    <label htmlFor={ids.signature} className="text-sm">
                      Include signature
                    </label>
                    <Link
                      href="/settings"
                      className="ml-auto text-xs text-muted-foreground underline-offset-4 hover:text-foreground hover:underline"
                    >
                      Edit
                    </Link>
                  </div>
                  {includeSignature && (
                    <iframe
                      title="Signature preview"
                      srcDoc={previewDocument(signatureHtml)}
                      sandbox=""
                      referrerPolicy="no-referrer"
                      className="h-56 w-full rounded-md border bg-white"
                    />
                  )}
                </div>
              ) : (
                <p className="border-t px-4 py-3 text-xs text-muted-foreground">
                  No signature yet.{" "}
                  <Link
                    href="/settings"
                    className="underline underline-offset-4 hover:text-foreground"
                  >
                    Add one in Settings
                  </Link>
                  .
                </p>
              )}

              {original && (
                <OriginalMessage
                  original={original}
                  included={includeOriginal}
                  expanded={showOriginal}
                  onToggle={() => setShowOriginal((v) => !v)}
                  onInclude={setIncludeOriginal}
                />
              )}
            </FieldGroup>

            <section
              aria-label="Attachments"
              className="flex flex-col gap-3 border-t px-4 py-3"
            >
              {attachmentCount > 0 && (
                <ul className="flex flex-col gap-2 sm:flex-row sm:flex-wrap">
                  {previewItems.map((item, i) => (
                    <AttachmentChip
                      key={item.key}
                      item={item}
                      disabled={pending}
                      onPreview={() => setPreviewIndex(i)}
                      onRemove={() => {
                        if (i < forwarded.length) {
                          const id = forwarded[i].id;
                          setForwarded((prev) => prev.filter((p) => p.id !== id));
                        } else {
                          const upload = uploads[i - forwarded.length];
                          releaseObjectUrl(upload.file);
                          setUploads((prev) => prev.filter((p) => p.key !== upload.key));
                        }
                      }}
                    />
                  ))}
                </ul>
              )}
              <AttachmentViewer
                items={previewItems}
                index={previewIndex}
                onIndexChange={setPreviewIndex}
              />
              <div className="flex items-center gap-3">
                <Button
                  type="button"
                  variant="outline"
                  className="h-11 lg:h-8"
                  onClick={openPicker}
                  disabled={pending}
                >
                  <PaperclipIcon data-icon="inline-start" />
                  Attach files
                </Button>
                <span className="text-xs text-muted-foreground tabular-nums">
                  {totalBytes > 0
                    ? `${formatBytes(totalBytes)} of ${MAX_ATTACHMENT_LABEL}`
                    : `Up to ${MAX_ATTACHMENT_LABEL} in total`}
                </span>
              </div>
              {errors.attachments && (
                <p role="alert" className="text-sm text-destructive">
                  {errors.attachments}
                </p>
              )}
            </section>
          </div>

          <p className="px-4 text-xs text-muted-foreground sm:px-0">
            Sent through Resend from the address selected above, with a plain-text copy.
            <span className="hidden lg:inline"> Drag files here to attach them. Ctrl+Enter sends.</span>
          </p>
        </div>
      </div>

    </form>
  );
}

function AttachmentChip({
  item,
  disabled,
  onPreview,
  onRemove,
}: {
  item: PreviewItem;
  disabled: boolean;
  onPreview: () => void;
  onRemove: () => void;
}) {
  const kind = previewKind(item.contentType);
  const body = (
    <>
      {kind === "image" && item.src ? (
        // eslint-disable-next-line @next/next/no-img-element -- local object URL or authenticated stream
        <img
          src={item.src}
          alt=""
          draggable={false}
          className="size-6 shrink-0 rounded-sm border object-cover"
        />
      ) : (
        <PaperclipIcon className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
      )}
      <span className="min-w-0 flex-1 truncate font-mono text-[0.8125rem]">{item.filename}</span>
      <span className="shrink-0 text-xs text-muted-foreground tabular-nums">
        {formatBytes(item.size)}
      </span>
    </>
  );
  return (
    <li className="flex max-w-full items-center overflow-hidden rounded-md border bg-card text-sm sm:max-w-xs">
      {kind ? (
        <button
          type="button"
          onClick={onPreview}
          title={`Preview ${item.filename}`}
          className="flex min-h-11 min-w-0 flex-1 items-center gap-2 pl-3 text-left outline-none transition-colors duration-150 ease-out hover:bg-muted focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring md:min-h-9"
        >
          {body}
        </button>
      ) : (
        <span className="flex min-w-0 flex-1 items-center gap-2 py-2 pl-3" title={item.filename}>
          {body}
        </span>
      )}
      <button
        type="button"
        onClick={onRemove}
        disabled={disabled}
        aria-label={`Remove ${item.filename}`}
        title="Remove"
        className="flex size-11 shrink-0 items-center justify-center text-muted-foreground transition-colors duration-150 ease-out hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none disabled:opacity-50 md:size-9"
      >
        <XIcon className="size-4" />
      </button>
    </li>
  );
}

function OriginalMessage({
  original,
  included,
  expanded,
  onToggle,
  onInclude,
}: {
  original: ComposeOriginal;
  included: boolean;
  expanded: boolean;
  onToggle: () => void;
  onInclude: (value: boolean) => void;
}) {
  const label = original.mode === "reply" ? "Quoted message" : "Forwarded message";

  if (!included) {
    return (
      <div className="flex items-center gap-2 border-t px-4 py-2 text-sm text-muted-foreground">
        <span className="flex-1">{label} won&apos;t be included.</span>
        <Button type="button" variant="ghost" className="h-11 lg:h-8" onClick={() => onInclude(true)}>
          <ArrowCounterClockwiseIcon data-icon="inline-start" />
          Include it
        </Button>
      </div>
    );
  }

  return (
    <div className="border-t">
      <div className="flex items-center gap-1 px-2 lg:px-3">
        <Button
          type="button"
          variant="ghost"
          className="h-11 flex-1 justify-start px-2 text-muted-foreground lg:h-9"
          aria-expanded={expanded}
          onClick={onToggle}
        >
          <CaretDownIcon
            data-icon="inline-start"
            className={cn("transition-transform duration-150 ease-out", !expanded && "-rotate-90")}
          />
          {label}
        </Button>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="size-11 text-muted-foreground lg:size-8"
          aria-label={`Don't include the ${label.toLowerCase()}`}
          title="Don't include"
          onClick={() => onInclude(false)}
        >
          <XIcon />
        </Button>
      </div>
      {expanded && (
        <div className="flex flex-col gap-2 px-4 pb-4">
          <p className="text-xs leading-relaxed whitespace-pre-line text-muted-foreground [overflow-wrap:anywhere]">
            {original.header.join("\n")}
          </p>
          <div className="border-l-2 pl-3">
            <EmailBody text={original.text} html={original.html} />
          </div>
        </div>
      )}
    </div>
  );
}
