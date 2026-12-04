"use client";

// Header bell + panel (round 83, Figma 553:1051). Badge = the "ต้องทำ" count (hidden
// at 0, "99+" above 99); brand-orange outline while open. The panel (right-aligned
// under the bell, ~440 px, ≤ 80 vh) closes on outside click / Esc and gives focus
// back to the bell. "อ่านทั้งหมดแล้ว" marks READ only (undone items stay in ต้องทำ).
// No settings gear this round. Footer → /notifications.

import { useEffect, useId, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Bell, Loader2 } from "lucide-react";
import NotificationList from "./NotificationList";
import useNotificationFeed from "./useNotificationFeed";
import { EMPTY_TEXT, TABS, badgeText } from "@/lib/notifications/rules";

/** "ต้องทำ" (orange count pill) · "ทั้งหมด" (neutral); active = bold + orange underline. */
export function NotificationTabs({ tab, counts, onTab, className = "" }) {
  return (
    <div role="tablist" aria-label="กลุ่มการแจ้งเตือน" className={`flex gap-5 border-b border-line ${className}`}>
      {TABS.map((t) => {
        const on = t.key === tab;
        const n = counts[t.key] ?? 0;
        return (
          <button
            key={t.key}
            type="button"
            role="tab"
            aria-selected={on}
            onClick={() => onTab(t.key)}
            className={`-mb-px inline-flex items-center gap-1.5 border-b-2 pb-2.5 text-sm focus-visible:outline-2 focus-visible:outline-brand-500 ${on ? "border-[#ff5100] font-semibold text-fg" : "border-transparent text-fg-muted hover:text-fg"}`}
          >
            {t.label}
            <span className={`rounded-full px-1.5 py-px text-[11px] font-semibold tabular-nums ${t.key === "todo" ? "bg-[#ff5100] text-white" : "bg-track text-fg-muted"}`}>{n}</span>
          </button>
        );
      })}
    </div>
  );
}

export default function NotificationBell() {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const feed = useNotificationFeed("todo");
  const rootRef = useRef(null);
  const bellRef = useRef(null);
  const panelId = useId();
  const badge = badgeText(feed.counts.todo);

  useEffect(() => {
    if (!open) return;
    const onDown = (e) => {
      if (!rootRef.current?.contains(e.target)) setOpen(false);
    };
    const onKey = (e) => {
      if (e.key === "Escape") {
        setOpen(false);
        bellRef.current?.focus();
      }
    };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const go = (href, item) => {
    feed.markRead(item);
    setOpen(false);
    router.push(href);
  };

  return (
    <div ref={rootRef} className="relative">
      <button
        ref={bellRef}
        type="button"
        onClick={() => {
          setOpen((v) => !v);
          if (!open) feed.refresh();
        }}
        aria-expanded={open}
        aria-controls={panelId}
        aria-label={feed.counts.todo ? `การแจ้งเตือน (${feed.counts.todo} ต้องทำ)` : "การแจ้งเตือน"}
        // Same round header control as IconButton (29 px, control surface); orange outline while open.
        className={`relative inline-flex size-[29px] shrink-0 items-center justify-center rounded-full border bg-control transition-colors after:absolute after:-inset-x-[3px] after:-inset-y-[7.5px] after:content-[''] hover:text-fg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-500 ${open ? "border-brand-500 text-fg ring-1 ring-brand-500" : "border-control-line text-fg-muted"}`}
      >
        <Bell className="size-[15px]" aria-hidden="true" />
        {badge && (
          <span aria-hidden="true" className="absolute -right-1.5 -top-1.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-[#ff5100] px-1 text-[10px] font-bold leading-none text-white ring-2 ring-page">
            {badge}
          </span>
        )}
      </button>

      {open && (
        <div
          id={panelId}
          role="dialog"
          aria-label="การแจ้งเตือน"
          className="absolute right-0 top-full z-40 mt-2 flex max-h-[80vh] w-[min(440px,calc(100vw-2rem))] flex-col overflow-hidden rounded-[18px] border border-line bg-card shadow-2xl"
        >
          <div className="flex items-center justify-between gap-3 px-4 pb-2 pt-4">
            <h2 className="text-base font-bold text-fg">การแจ้งเตือน</h2>
            <button type="button" onClick={feed.markAllRead} className="text-sm font-semibold text-[#ff5100] hover:underline focus-visible:outline-2 focus-visible:outline-brand-500">
              อ่านทั้งหมดแล้ว
            </button>
          </div>
          <NotificationTabs tab={feed.tab} counts={feed.counts} onTab={feed.setTab} className="px-4" />
          <div className="app-scrollbar min-h-0 flex-1 overflow-y-auto p-2">
            {feed.items.length === 0 ? (
              <p className="flex items-center justify-center gap-2 px-3 py-12 text-center text-sm text-fg-muted">
                {feed.loading ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : EMPTY_TEXT[feed.tab]}
              </p>
            ) : (
              <NotificationList items={feed.items} onOpen={(it) => go(it.taskHref, it)} onReview={(it) => go(it.reviewHref ?? it.taskHref, it)} />
            )}
          </div>
          <div className="border-t border-line px-4 py-3 text-center">
            <Link href="/notifications" onClick={() => setOpen(false)} className="text-sm font-semibold text-fg hover:text-[#ff5100] focus-visible:outline-2 focus-visible:outline-brand-500">
              ดูการแจ้งเตือนทั้งหมด
            </Link>
          </div>
        </div>
      )}
    </div>
  );
}
