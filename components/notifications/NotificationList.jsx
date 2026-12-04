"use client";

// The notification rows (round 83, Figma 553:1051) — shared by the bell panel and the
// /notifications page. Items come shaped from lib/notifications/read.js:
// grouped by day ("วันนี้" · "เมื่อวาน" · "2 Dec"); per type an icon tile (the actor's
// avatar for ส่งงานให้ตรวจ / มอบหมายงาน); the sentence (task title bold); the task-type
// capsule + time; ไปตรวจ / ดูงาน on ส่งงานให้ตรวจ only. Unread = orange-tinted row + dot.

import { CheckCheck, CircleCheck, Clock, Video } from "lucide-react";
import TypeCapsule from "@/components/tasks/TypeCapsule";
import Avatar from "@/components/ui/Avatar";

function Tile({ item }) {
  const box = "flex size-10 shrink-0 items-center justify-center rounded-[12px]";
  if (item.type === "review_request" || item.type === "assigned") {
    return item.actor ? (
      <Avatar name={item.actor.name} url={item.actor.avatarUrl} size={40} />
    ) : (
      <span className={`${box} rounded-full bg-card-inset text-sm font-semibold text-fg-muted`}>ระ</span>
    );
  }
  if (item.type === "assets_ready") return <span className={`${box} bg-success/15 text-success`}><CheckCheck className="size-5" aria-hidden="true" /></span>;
  if (item.type === "shoot_tomorrow") return <span className={`${box} bg-[var(--tt-production-bg)] text-[var(--tt-production-fg)]`}><Video className="size-5" aria-hidden="true" /></span>;
  if (item.type === "overdue") return <span className={`${box} bg-danger/12 text-danger`}><Clock className="size-5" aria-hidden="true" /></span>;
  return <span className={`${box} bg-card-inset text-fg-muted`}><CircleCheck className="size-5" aria-hidden="true" /></span>;
}

function Row({ item, onOpen, onReview }) {
  return (
    <li
      className={`relative flex gap-3 rounded-[14px] px-3 py-3 transition-colors ${item.unread ? "bg-brand-500/8 dark:bg-brand-500/10" : "hover:bg-card-inset"}`}
    >
      {item.unread && <span className="absolute right-3 top-3.5 size-2 rounded-full bg-brand-500" aria-hidden="true" />}
      <Tile item={item} />
      <div className="min-w-0 flex-1 pr-3">
        {/* The whole row opens the target; the review buttons sit above it. */}
        <button
          type="button"
          onClick={() => onOpen(item)}
          className="text-left text-sm leading-snug text-fg after:absolute after:inset-0 after:rounded-[14px] after:content-[''] focus-visible:outline-none focus-visible:after:outline-2 focus-visible:after:outline-brand-500"
        >
          {item.parts.map((p, i) => (p.bold ? <strong key={i} className="font-semibold">{p.text}</strong> : <span key={i}>{p.text}</span>))}
          {item.unread && <span className="sr-only"> (ยังไม่อ่าน)</span>}
        </button>
        <div className="mt-1.5 flex flex-wrap items-center gap-2">
          <TypeCapsule type={item.taskType} label={item.taskTypeLabel} size="xs" icon={false} />
          <span className="text-xs text-fg-muted">{item.time}</span>
        </div>
        {item.type === "review_request" && (
          <div className="relative z-10 mt-2.5 flex gap-2">
            <button type="button" onClick={() => onReview(item)} className="inline-flex min-h-8 items-center rounded-[10px] bg-[#ff5100] px-3 text-xs font-semibold text-white hover:bg-[#e64900] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-500">
              ไปตรวจ
            </button>
            <button type="button" onClick={() => onOpen(item)} className="inline-flex min-h-8 items-center rounded-[10px] border border-line bg-card px-3 text-xs font-semibold text-fg hover:bg-card-inset focus-visible:outline-2 focus-visible:outline-brand-500">
              ดูงาน
            </button>
          </div>
        )}
      </div>
    </li>
  );
}

/** Items grouped by day, newest first. */
export default function NotificationList({ items, onOpen, onReview }) {
  const groups = [];
  for (const it of items) {
    const last = groups.at(-1);
    if (last && last.key === it.day.key) last.items.push(it);
    else groups.push({ key: it.day.key, label: it.day.label, items: [it] });
  }
  return groups.map((g) => (
    <section key={g.key} aria-label={g.label} className="mb-1">
      <h3 className="px-3 pb-1 pt-2 text-xs font-semibold text-fg-muted">{g.label}</h3>
      <ul className="flex flex-col gap-1">
        {g.items.map((it) => (
          <Row key={it.id} item={it} onOpen={onOpen} onReview={onReview} />
        ))}
      </ul>
    </section>
  ));
}
