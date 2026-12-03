"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowBendUpLeftIcon,
  ArrowBendUpRightIcon,
  ArrowLeftIcon,
  CopyIcon,
  DotsThreeIcon,
} from "@phosphor-icons/react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { toast } from "@/components/ui/toast";
import { clearListOrigin, openedFromList } from "@/lib/list-origin";
import type { Email, Mailbox } from "@/lib/types";

const TITLE: Record<Mailbox, string> = { inbox: "Inbox", sent: "Sent" };

export function MailActions({ email, mailbox }: { email: Email; mailbox: Mailbox }) {
  const router = useRouter();
  const replyHref = `/compose?reply=${encodeURIComponent(email.id)}`;
  const forwardHref = `/compose?forward=${encodeURIComponent(email.id)}`;
  // Read once per mount, then cleared: after Reply -> back here, history.back
  // would land on Compose, so only the first visit from the list may use it.
  const [backIsHistory] = useState(() =>
    openedFromList(`/${mailbox}/${email.id}`),
  );
  useEffect(() => clearListOrigin(), []);

  return (
    <div className="flex h-(--topbar-h) shrink-0 items-center gap-1 border-b bg-card px-2 lg:bg-transparent lg:px-4">
      <Button
        variant="ghost"
        size="icon"
        className="size-11 lg:hidden"
        render={
          <Link
            href={`/${mailbox}`}
            onClick={(e) => {
              if (!backIsHistory) return;
              e.preventDefault();
              router.back();
            }}
          />
        }
        nativeButton={false}
        aria-label={`Back to ${TITLE[mailbox]}`}
      >
        <ArrowLeftIcon className="size-5" />
      </Button>

      <span className="hidden text-xs font-medium tracking-[0.02em] text-muted-foreground lg:inline">
        {TITLE[mailbox]}
      </span>

      <div className="ml-auto flex items-center gap-1">
        <Tooltip>
          <TooltipTrigger
            render={
              <Button
                variant="ghost"
                size="icon"
                className="hidden lg:inline-flex lg:size-8"
                render={<Link href={replyHref} />}
                nativeButton={false}
                aria-label="Reply"
              />
            }
          >
            <ArrowBendUpLeftIcon className="size-5 lg:size-4" />
          </TooltipTrigger>
          <TooltipContent>Reply</TooltipContent>
        </Tooltip>

        <Tooltip>
          <TooltipTrigger
            render={
              <Button
                variant="ghost"
                size="icon"
                className="hidden lg:inline-flex lg:size-8"
                render={<Link href={forwardHref} />}
                nativeButton={false}
                aria-label="Forward"
              />
            }
          >
            <ArrowBendUpRightIcon className="size-5 lg:size-4" />
          </TooltipTrigger>
          <TooltipContent>Forward</TooltipContent>
        </Tooltip>

        <DropdownMenu>
          <DropdownMenuTrigger
            render={
              <Button
                variant="ghost"
                size="icon"
                className="size-11 lg:size-8"
                aria-label="More actions"
              />
            }
          >
            <DotsThreeIcon weight="bold" className="size-5 lg:size-4" />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-48">
            <DropdownMenuGroup>
              <DropdownMenuItem render={<Link href={replyHref} />}>
                <ArrowBendUpLeftIcon />
                Reply
              </DropdownMenuItem>
              <DropdownMenuItem render={<Link href={forwardHref} />}>
                <ArrowBendUpRightIcon />
                Forward
              </DropdownMenuItem>
            </DropdownMenuGroup>
            <DropdownMenuSeparator />
            <DropdownMenuGroup>
              <DropdownMenuItem
                onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(email.id);
                    toast.add({ type: "success", title: "Message ID copied" });
                  } catch {
                    toast.add({ type: "error", title: "Could not copy", description: email.id });
                  }
                }}
              >
                <CopyIcon />
                Copy message ID
              </DropdownMenuItem>
            </DropdownMenuGroup>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </div>
  );
}
