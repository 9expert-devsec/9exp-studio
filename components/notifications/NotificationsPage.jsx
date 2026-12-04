"use client";

// /notifications (round 83): the same two tabs and rows as the bell panel, the full
// history paginated ("โหลดเพิ่ม"). Top-level page — no breadcrumb.

import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";
import { NotificationTabs } from "./NotificationBell";
import NotificationList from "./NotificationList";
import useNotificationFeed from "./useNotificationFeed";
import { EMPTY_TEXT } from "@/lib/notifications/rules";

export default function NotificationsPage() {
  const router = useRouter();
  const feed = useNotificationFeed("todo");
  const go = (href, item) => {
    feed.markRead(item);
    router.push(href);
  };
  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-5">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-[27px] font-bold leading-tight text-fg sm:text-[28px]">การแจ้งเตือน</h1>
          <p className="mt-1 text-sm text-fg-muted">ต้องทำ = ยังไม่อ่าน หรือยังไม่ได้ทำ · ทั้งหมด = ประวัติทุกรายการ</p>
        </div>
        <button type="button" onClick={feed.markAllRead} className="text-sm font-semibold text-[#ff5100] hover:underline focus-visible:outline-2 focus-visible:outline-brand-500">
          อ่านทั้งหมดแล้ว
        </button>
      </header>
      <section className="rounded-[20px] border border-line bg-card p-3 sm:p-4">
        <NotificationTabs tab={feed.tab} counts={feed.counts} onTab={feed.setTab} className="px-1" />
        <div className="pt-2">
          {feed.items.length === 0 ? (
            <p className="flex items-center justify-center gap-2 py-14 text-sm text-fg-muted">{feed.loading ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : EMPTY_TEXT[feed.tab]}</p>
          ) : (
            <NotificationList items={feed.items} onOpen={(it) => go(it.taskHref, it)} onReview={(it) => go(it.reviewHref ?? it.taskHref, it)} />
          )}
        </div>
        {feed.next && (
          <div className="flex justify-center pt-3">
            <button type="button" onClick={feed.loadMore} disabled={feed.loading} className="inline-flex min-h-10 items-center gap-2 rounded-[12px] border border-line px-4 text-sm font-semibold text-fg hover:bg-card-inset disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-brand-500">
              {feed.loading && <Loader2 className="size-4 animate-spin" aria-hidden="true" />}
              โหลดเพิ่ม
            </button>
          </div>
        )}
      </section>
    </div>
  );
}
