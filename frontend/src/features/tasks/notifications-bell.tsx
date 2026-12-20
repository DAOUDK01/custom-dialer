"use client";

import { Bell, BellRing } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useRef } from "react";
import { toast } from "sonner";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { formatWhen } from "@/lib/time";
import { cn } from "@/lib/utils";
import { useMarkRead, useNotifications, type AppNotification } from "./api";

/**
 * Reminders and assignments. Polled every 30 s; anything new since the page
 * opened pops up as a toast and, if allowed, a desktop notification (so a
 * callback reminder reaches an SDR who is on another tab).
 */
export function NotificationsBell({ className }: { className?: string }) {
  const router = useRouter();
  const notifications = useNotifications();
  const markRead = useMarkRead();
  const seen = useRef<Set<string> | null>(null);

  const open = (n: AppNotification) => {
    if (!n.readAt) markRead.mutate([n.id]);
    if (n.link) router.push(n.link);
  };

  const items = notifications.data?.items;
  useEffect(() => {
    if (!items) return;
    if (seen.current === null) {
      // First load: only remember what is already there.
      seen.current = new Set(items.map((n) => n.id));
      return;
    }
    for (const n of items) {
      if (seen.current.has(n.id)) continue;
      seen.current.add(n.id);
      if (n.readAt) continue;
      toast(n.title, {
        description: n.body ?? undefined,
        duration: 15_000,
        action: n.link ? { label: "Open", onClick: () => open(n) } : undefined,
      });
      if (typeof Notification !== "undefined" && Notification.permission === "granted" && document.visibilityState !== "visible") {
        const desktop = new Notification(n.title, { body: n.body ?? undefined, tag: n.id });
        desktop.onclick = () => {
          window.focus();
          open(n);
        };
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [items]);

  const unread = notifications.data?.unread ?? 0;
  const canAsk = typeof Notification !== "undefined" && Notification.permission === "default";

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        className={cn("relative rounded-lg p-2 outline-none hover:bg-slate-800 focus-visible:ring-2 focus-visible:ring-indigo-400", className)}
        aria-label={unread ? `Notifications, ${unread} unread` : "Notifications"}
      >
        {unread ? <BellRing className="size-4" aria-hidden /> : <Bell className="size-4" aria-hidden />}
        {unread > 0 && (
          <span className="absolute -top-0.5 -right-0.5 min-w-4 rounded-full bg-red-500 px-1 text-center text-[10px] leading-4 font-semibold text-white" aria-hidden>
            {unread > 99 ? "99+" : unread}
          </span>
        )}
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-80">
        <DropdownMenuGroup>
          <DropdownMenuLabel className="flex items-center justify-between">
            Notifications
            {unread > 0 && (
              <button type="button" className="text-xs font-normal text-indigo-700 hover:underline" onClick={() => markRead.mutate("all")}>
                Mark all read
              </button>
            )}
          </DropdownMenuLabel>
        </DropdownMenuGroup>
        <DropdownMenuSeparator />
        <div className="max-h-96 overflow-y-auto">
          {(items ?? []).length === 0 && <p className="px-2 py-4 text-center text-sm text-muted-foreground">You&apos;re all caught up.</p>}
          {(items ?? []).slice(0, 30).map((n) => (
            <DropdownMenuItem key={n.id} onClick={() => open(n)} className="flex-col items-start gap-0.5">
              <span className={cn("text-sm", !n.readAt && "font-semibold")}>
                {!n.readAt && <span className="mr-1.5 inline-block size-1.5 rounded-full bg-indigo-600 align-middle" aria-label="Unread" />}
                {n.title}
              </span>
              {n.body && <span className="text-xs text-muted-foreground">{n.body}</span>}
              <span className="text-[11px] text-muted-foreground">{formatWhen(n.createdAt)}</span>
            </DropdownMenuItem>
          ))}
        </div>
        {canAsk && (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuItem onClick={() => void Notification.requestPermission()}>Turn on desktop alerts for reminders</DropdownMenuItem>
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
