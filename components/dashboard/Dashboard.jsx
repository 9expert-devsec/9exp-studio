"use client";

// Dashboard view (round 76, Figma 509:96 / 512:490). Server data from
// lib/dashboard/load.js; the client only holds the type filter (shared by the week
// grid and the day modal), the open day and the รอตรวจ chip. A live refresh
// (round 75) re-renders the data under the same state; an open day modal holds it.
// The range lives in the URL (?week=all|prev, none = สัปดาห์นี้) — read from
// `data.which`, never copied into state. Round 85 "ทั้งหมด": every task in the
// cards / by-type / เลยกำหนด; the week grid stays on this week ("แผนสัปดาห์นี้").

import { useState } from "react";
import Link from "next/link";
import { AlertTriangle, ArrowRight, ClipboardCheck } from "lucide-react";
import PageHeader from "@/components/ui/PageHeader";
import Modal from "@/components/ui/Modal";
import TypeCapsule from "@/components/tasks/TypeCapsule";
import { openTaskPanel } from "@/components/tasks/TaskOpenLink";
import { DASHBOARD_TYPES, DAY_LIMIT, LIST_LIMIT } from "@/lib/dashboard/week";
import { typeVar } from "@/lib/tasks/typeStyles";
import { getTaskType, taskStage } from "@/lib/tasks/types";

const typeLabel = (type) => getTaskType(type)?.label ?? type;
const plainClick = (e) => e.button === 0 && !e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey;

/** A link that opens Task Detail in place (?task=); `before` runs first (e.g. close the day modal). */
function OpenTask({ id, href, before, className, children, ...rest }) {
  return (
    <a
      href={href}
      className={className}
      onClick={(e) => {
        if (e.defaultPrevented || !plainClick(e)) return;
        e.preventDefault();
        before?.();
        e.currentTarget.focus({ preventScroll: true });
        openTaskPanel(id);
      }}
      {...rest}
    >
      {children}
    </a>
  );
}

const person = (a, extra) => (a ? `${a.name}${extra > 0 ? ` +${extra}` : ""}` : "ไม่มีผู้รับผิดชอบ");

export default function Dashboard({ data }) {
  const [type, setType] = useState("");
  const [openDay, setOpenDay] = useState(null);
  const [reviewType, setReviewType] = useState("");
  const { summary, days, review, overdue, week, which } = data;

  const allItems = days.flatMap((d) => d.items);
  const typeCounts = Object.fromEntries(DASHBOARD_TYPES.map((k) => [k, allItems.filter((i) => i.type === k).length]));
  const shown = (items) => (type ? items.filter((i) => i.type === type) : items);
  const day = days.find((d) => d.key === openDay) ?? null;

  return (
    <>
      <PageHeader title="Dashboard" actions={<WeekToggle which={which} />}>
        <p className="-mt-1 text-sm text-fg-muted">{which === "all" ? "ทั้งหมด" : week.label}</p>
      </PageHeader>

      {/* 1–2 */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[22rem_minmax(0,1fr)]">
        <TotalCard summary={summary} which={which} />
        <TypeCard summary={summary} />
      </div>

      {/* 3 */}
      <section aria-labelledby="plan-title" className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 id="plan-title" className="flex items-baseline gap-2 text-lg font-bold text-fg">
            {which === "all" ? "แผนสัปดาห์นี้" : "แผนสัปดาห์"} <span className="text-sm font-normal text-fg-muted">ทั้งหมด {allItems.length} รายการ</span>
          </h2>
          <TypeChips value={type} onChange={setType} total={allItems.length} counts={typeCounts} />
        </div>
        <div className="overflow-x-auto pb-1">
          <div className="grid min-w-[64rem] grid-cols-7 gap-2">
            {days.map((d) => (
              <DayColumn key={d.key} day={d} items={shown(d.items)} onMore={() => setOpenDay(d.key)} />
            ))}
          </div>
        </div>
      </section>

      {/* 5–6 */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <ReviewCard rows={review} value={reviewType} onChange={setReviewType} />
        <OverdueCard rows={overdue} />
      </div>

      <Modal
        open={!!day}
        onClose={() => setOpenDay(null)}
        size="lg"
        title={
          day && (
            <span className="flex items-center gap-2">
              {day.full}
              {day.today && <TodayBadge />}
            </span>
          )
        }
        description={day ? `${shown(day.items).length} รายการ · เรียงตามเวลา` : undefined}
      >
        {day && (
          <div className="flex flex-col gap-3">
            <TypeChips value={type} onChange={setType} total={day.items.length} counts={Object.fromEntries(DASHBOARD_TYPES.map((k) => [k, day.items.filter((i) => i.type === k).length]))} />
            <ul className="-mx-6 divide-y divide-line-subtle border-t border-line">
              {shown(day.items).map((i) => (
                <DayRow key={i.key} item={i} onOpen={() => setOpenDay(null)} />
              ))}
              {shown(day.items).length === 0 && <li className="px-6 py-8 text-center text-sm text-fg-muted">ไม่มีรายการประเภทนี้ในวันนี้</li>}
            </ul>
          </div>
        )}
      </Modal>
    </>
  );
}

// ── header ───────────────────────────────────────────────────────────────────

function WeekToggle({ which }) {
  const opts = [
    { key: "all", label: "ทั้งหมด", href: "/?week=all" },
    { key: "prev", label: "สัปดาห์ก่อน", href: "/?week=prev" },
    { key: "this", label: "สัปดาห์นี้", href: "/" },
  ];
  return (
    <nav aria-label="เลือกสัปดาห์" className="inline-flex rounded-[14px] border border-line bg-card-inset p-1">
      {opts.map((o) => (
        <Link
          key={o.key}
          href={o.href}
          scroll={false}
          aria-current={which === o.key ? "page" : undefined}
          className={`rounded-[10px] px-3.5 py-1.5 text-sm font-semibold transition-colors ${
            which === o.key ? "bg-card text-fg shadow-sm" : "text-fg-muted hover:text-fg"
          }`}
        >
          {o.label}
        </Link>
      ))}
    </nav>
  );
}

const TodayBadge = () => <span className="rounded-full bg-brand-500 px-2 py-0.5 text-[11px] font-semibold text-white">วันนี้</span>;

// ── 1. total ─────────────────────────────────────────────────────────────────

const PROGRESS = [
  { key: "done", label: "เสร็จ", stage: "done" },
  { key: "doing", label: "กำลังทำ", stage: "doing" },
  { key: "todo", label: "ยังไม่เริ่ม", stage: "not_started" },
];

function TotalCard({ summary, which }) {
  const { total, prevTotal, delta, progress } = summary;
  const up = total > prevTotal;
  const down = total < prevTotal;
  return (
    <section aria-labelledby="total-title" className="flex flex-col rounded-[20px] border border-line bg-card p-5">
      <h2 id="total-title" className="text-sm text-fg-muted">
        Task ทั้งหมด{which === "all" ? "" : which === "prev" ? "สัปดาห์ก่อน" : "สัปดาห์นี้"}
      </h2>
      <p className="mt-4 flex items-baseline gap-3">
        <span className="text-4xl font-bold text-fg tabular-nums">{total}</span>
        {which !== "all" && (
          <span className={`text-xs font-medium ${up ? "text-success" : down ? "text-danger" : "text-fg-muted"}`}>
            {delta} จากสัปดาห์ก่อน ({prevTotal})
          </span>
        )}
      </p>
      <div className="mt-auto pt-5">
        <div className="flex h-2 gap-0.5 overflow-hidden rounded-full bg-track" role="img" aria-label={PROGRESS.map((p) => `${p.label} ${progress[p.key]}`).join(" · ")}>
          {total > 0 &&
            PROGRESS.map((p) =>
              progress[p.key] ? <span key={p.key} className={`h-full ${taskStage(p.stage)?.dot}`} style={{ width: `${(progress[p.key] / total) * 100}%` }} /> : null
            )}
        </div>
        <ul className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-fg-muted">
          {PROGRESS.map((p) => (
            <li key={p.key} className="inline-flex items-center gap-1.5">
              <span className={`size-2 rounded-full ${taskStage(p.stage)?.dot}`} aria-hidden="true" />
              {p.label} <span className="tabular-nums">{progress[p.key]}</span>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

// ── 2. by type ───────────────────────────────────────────────────────────────

function TypeCard({ summary }) {
  return (
    <section aria-labelledby="types-title" className="rounded-[20px] border border-line bg-card p-5">
      <div className="flex items-baseline justify-between gap-2">
        <h2 id="types-title" className="text-sm text-fg-muted">
          แยกตามประเภท
        </h2>
        <span className="text-xs text-fg-muted">รวม {summary.total} task</span>
      </div>
      <ul className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-6">
        {summary.types.map((t) => (
          <li key={t.type} className="flex flex-col gap-2 rounded-[16px] p-3" style={{ background: typeVar(t.type, "bg") }}>
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold" style={{ color: typeVar(t.type, "fg") }}>
              <span className="size-1.5 rounded-full" style={{ background: typeVar(t.type, "solid") }} aria-hidden="true" />
              {typeLabel(t.type)}
            </span>
            <span className="text-3xl font-bold tabular-nums" style={{ color: typeVar(t.type, "fg") }}>
              {t.count}
            </span>
            <span className="h-1 overflow-hidden rounded-full bg-card/70">
              <span className="block h-full rounded-full" style={{ width: `${t.pct}%`, background: typeVar(t.type, "solid") }} />
            </span>
            <span className="text-[11px]" style={{ color: typeVar(t.type, "fg") }}>
              {t.pct}% ของทั้งหมด
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}

// ── 3. week grid ─────────────────────────────────────────────────────────────

function TypeChips({ value, onChange, total, counts }) {
  const chip = (on) =>
    `inline-flex min-h-8 items-center gap-1.5 rounded-full border px-3 text-xs font-semibold transition-colors ${
      on ? "border-transparent bg-fg text-card" : "border-line bg-card text-fg hover:bg-card-inset"
    }`;
  return (
    <div role="group" aria-label="กรองตามประเภท" className="flex flex-wrap gap-1.5">
      <button type="button" aria-pressed={!value} onClick={() => onChange("")} className={chip(!value)}>
        ทั้งหมด <span className="tabular-nums opacity-80">{total}</span>
      </button>
      {DASHBOARD_TYPES.map((k) => (
        <button key={k} type="button" aria-pressed={value === k} onClick={() => onChange(value === k ? "" : k)} className={chip(value === k)}>
          <span className="size-2 rounded-full" style={{ background: typeVar(k, "solid") }} aria-hidden="true" />
          {typeLabel(k)} <span className="tabular-nums opacity-70">{counts[k] ?? 0}</span>
        </button>
      ))}
    </div>
  );
}

function DayColumn({ day, items, onMore }) {
  const extra = items.length > DAY_LIMIT;
  return (
    <section
      aria-label={day.full}
      className={`flex min-h-56 flex-col gap-2 rounded-[18px] border bg-card p-2.5 ${day.today ? "border-2 border-brand-500" : "border-line"}`}
    >
      <header className="flex flex-wrap items-center justify-between gap-x-1 gap-y-0.5 px-1 pt-0.5">
        <span className={`flex items-center gap-1.5 whitespace-nowrap text-sm font-bold ${day.today ? "text-brand-500" : "text-fg"}`}>
          {day.short}
          {day.today && <TodayBadge />}
        </span>
        <span className="text-[11px] text-fg-muted">{items.length} รายการ</span>
      </header>
      {items.length === 0 ? (
        <p className="m-auto text-xs text-fg-muted/70">ไม่มีรายการ</p>
      ) : (
        <ul className="flex flex-col gap-2">
          {items.slice(0, DAY_LIMIT).map((i) => (
            <li key={i.key}>
              <OpenTask
                id={i.id}
                href={i.href}
                className="flex flex-col gap-1 rounded-[12px] bg-card-inset p-2.5 hover:ring-1 hover:ring-line focus-visible:outline-2 focus-visible:outline-brand-500"
              >
                <span className="flex items-center justify-between gap-1">
                  <TypeCapsule type={i.type} size="xs" icon={false} />
                  <span className={`text-[11px] tabular-nums ${i.time ? "font-semibold text-fg" : "text-fg-muted"}`}>{i.time ?? "Due"}</span>
                </span>
                <span className="line-clamp-2 text-sm leading-snug font-semibold text-fg">{i.title}</span>
                <span className="truncate text-[11px] text-fg-muted">{person(i.assignee, i.extra)}</span>
              </OpenTask>
            </li>
          ))}
        </ul>
      )}
      {extra && (
        <button
          type="button"
          onClick={onMore}
          className="mt-auto min-h-9 rounded-[12px] border border-line bg-card text-xs font-semibold text-brand-500 hover:bg-card-inset"
        >
          ดูทั้งหมด {items.length} รายการ
        </button>
      )}
    </section>
  );
}

// ── 4. day modal row ─────────────────────────────────────────────────────────

function StatusDot({ stage, label }) {
  return (
    <span className="inline-flex items-center gap-1.5 text-xs font-medium text-fg">
      <span className={`size-2 shrink-0 rounded-full ${taskStage(stage)?.dot ?? "bg-fg-muted"}`} aria-hidden="true" />
      {label}
    </span>
  );
}

function DayRow({ item: i, onOpen }) {
  return (
    <li>
      <OpenTask
        id={i.id}
        href={i.href}
        before={onOpen}
        className="group grid grid-cols-[3rem_6.5rem_minmax(0,1fr)] items-center gap-x-3 gap-y-1.5 px-6 py-3 hover:bg-card-inset focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-brand-500 sm:grid-cols-[3rem_6.5rem_minmax(0,1fr)_9rem_auto]"
      >
        <span className={`text-sm tabular-nums ${i.time ? "font-semibold text-fg" : "text-fg-muted"}`}>{i.time ?? "Due"}</span>
        <TypeCapsule type={i.type} size="xs" icon={false} className="justify-self-start" />
        <span className="min-w-0">
          <span className="block truncate text-sm font-semibold text-fg">{i.title}</span>
          <span className="block truncate text-xs text-fg-muted">
            {i.projectName} · {person(i.assignee, i.extra)}
          </span>
        </span>
        <span className="col-start-3 sm:col-start-auto">
          <StatusDot stage={i.stage} label={i.statusLabel} />
        </span>
        <span className="col-start-3 inline-flex items-center gap-1 text-xs font-semibold text-brand-500 group-hover:underline sm:col-start-auto">
          Go to task <ArrowRight className="size-3.5" aria-hidden="true" />
        </span>
      </OpenTask>
    </li>
  );
}

// ── 5. รอตรวจ ────────────────────────────────────────────────────────────────

function Band({ tone, icon: Icon, title, count, href }) {
  const t =
    tone === "amber"
      ? { band: "bg-amber-50 dark:bg-amber-400/10", tile: "bg-amber-500", text: "text-amber-800 dark:text-amber-300", badge: "bg-amber-500" }
      : { band: "bg-red-50 dark:bg-red-500/10", tile: "bg-red-600", text: "text-red-700 dark:text-red-300", badge: "bg-red-600" };
  return (
    <header className={`flex items-center justify-between gap-3 rounded-t-[20px] px-5 py-4 ${t.band}`}>
      <h2 className={`flex items-center gap-2.5 text-lg font-bold ${t.text}`}>
        <span className={`flex size-8 items-center justify-center rounded-[10px] text-white ${t.tile}`}>
          <Icon className="size-4.5" aria-hidden="true" />
        </span>
        {title}
        <span className={`min-w-6 rounded-full px-1.5 text-center text-xs leading-6 text-white tabular-nums ${t.badge}`}>{count}</span>
      </h2>
      <Link href={href} className={`inline-flex items-center gap-1 text-sm font-semibold hover:underline ${t.text}`}>
        ดูทั้งหมด <ArrowRight className="size-3.5" aria-hidden="true" />
      </Link>
    </header>
  );
}

function ReviewCard({ rows, value, onChange }) {
  const count = (k) => rows.filter((r) => r.type === k).length;
  const list = value ? rows.filter((r) => r.type === value) : rows;
  const chip = (on) =>
    `inline-flex min-h-8 items-center gap-1.5 rounded-full border px-3 text-xs font-semibold transition-colors ${
      on ? "border-transparent bg-amber-800 text-white dark:bg-amber-400 dark:text-slate-900" : "border-line bg-card text-fg hover:bg-card-inset"
    }`;
  return (
    <section className="flex flex-col rounded-[20px] border border-amber-200 bg-card dark:border-amber-400/25">
      <Band tone="amber" icon={ClipboardCheck} title="รอตรวจ" count={rows.length} href="/review-queue" />
      <div className="flex flex-col gap-2 px-5 pt-4 pb-3">
        <div role="group" aria-label="กรองงานรอตรวจ" className="flex flex-wrap gap-1.5">
          <button type="button" aria-pressed={!value} onClick={() => onChange("")} className={chip(!value)}>
            ทั้งหมด <span className="tabular-nums">{rows.length}</span>
          </button>
          {["clip", "graphic"].map((k) => (
            <button key={k} type="button" aria-pressed={value === k} onClick={() => onChange(value === k ? "" : k)} className={chip(value === k)}>
              <span className="size-2 rounded-full" style={{ background: typeVar(k, "solid") }} aria-hidden="true" />
              {typeLabel(k)} <span className="tabular-nums">{count(k)}</span>
            </button>
          ))}
        </div>
        {list.length === 0 ? (
          <p className="py-8 text-center text-sm text-fg-muted">ไม่มีงานรอตรวจ</p>
        ) : (
          <ul className="divide-y divide-line-subtle">
            {list.slice(0, LIST_LIMIT).map((r) => (
              <li key={r.id}>
                <OpenTask id={r.taskId} href={r.href} className="-mx-2 flex items-center gap-3 rounded-[12px] px-2 py-3 hover:bg-card-inset focus-visible:outline-2 focus-visible:outline-brand-500">
                  <TypeCapsule type={r.type} size="xs" icon={false} className="w-16 justify-center" />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-semibold text-fg">{r.title}</span>
                    <span className="block truncate text-xs text-fg-muted">{r.kinds || "—"}</span>
                  </span>
                  <span
                    className={`shrink-0 rounded-full px-2.5 py-1 text-xs font-semibold tabular-nums ${
                      r.wait.overdue ? "bg-amber-300 text-amber-950 dark:bg-amber-400/40 dark:text-amber-100" : "bg-amber-100 text-amber-800 dark:bg-amber-400/15 dark:text-amber-300"
                    }`}
                  >
                    รอ {r.wait.text}
                  </span>
                </OpenTask>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}

// ── 6. เลยกำหนด ──────────────────────────────────────────────────────────────

function OverdueCard({ rows }) {
  const longest = rows[0]?.late ?? 0;
  return (
    <section className="flex flex-col rounded-[20px] border border-red-200 bg-card dark:border-red-500/25">
      <Band tone="red" icon={AlertTriangle} title="เลยกำหนด" count={rows.length} href="/all-tasks?tab=overdue" />
      <div className="px-5 pt-2 pb-3">
        {rows.length === 0 ? (
          <p className="py-8 text-center text-sm text-fg-muted">ไม่มีงานเลยกำหนด</p>
        ) : (
          <ul className="divide-y divide-line-subtle">
            {rows.slice(0, LIST_LIMIT).map((r) => (
              <li key={r.id}>
                <OpenTask id={r.id} href={r.href} className="-mx-2 flex items-center gap-3 rounded-[12px] px-2 py-3 hover:bg-card-inset focus-visible:outline-2 focus-visible:outline-brand-500">
                  <TypeCapsule type={r.type} size="xs" icon={false} className="w-16 justify-center" />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-semibold text-fg">{r.title}</span>
                    <span className="block truncate text-xs text-fg-muted">
                      {r.assignee?.name ?? "ไม่มีผู้รับผิดชอบ"} · Due {r.dueLabel}
                    </span>
                  </span>
                  <span
                    className={`shrink-0 rounded-full px-2.5 py-1 text-xs font-semibold tabular-nums ${
                      r.late === longest ? "bg-red-600 text-white" : "bg-red-100 text-red-700 dark:bg-red-500/15 dark:text-red-300"
                    }`}
                  >
                    เลย {r.late} วัน
                  </span>
                </OpenTask>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}

// ── skeleton (same blocks, same heights) ─────────────────────────────────────

const Bone = ({ className }) => <span className={`block animate-pulse rounded-[12px] bg-track ${className}`} />;

export function DashboardSkeleton() {
  return (
    <div className="flex flex-col gap-5" aria-hidden="true">
      <div className="flex items-start justify-between gap-4">
        <div className="flex flex-col gap-2">
          <Bone className="h-8 w-44" />
          <Bone className="h-4 w-56" />
        </div>
        <Bone className="h-10 w-48 rounded-[14px]" />
      </div>
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[22rem_minmax(0,1fr)]">
        <Bone className="h-[11.5rem] rounded-[20px]" />
        <Bone className="h-[11.5rem] rounded-[20px]" />
      </div>
      <div className="flex items-center justify-between gap-3">
        <Bone className="h-6 w-52" />
        <Bone className="h-8 w-96 rounded-full" />
      </div>
      <div className="overflow-hidden">
        <div className="grid min-w-[64rem] grid-cols-7 gap-2">
          {Array.from({ length: 7 }, (_, i) => (
            <Bone key={i} className="h-[25rem] rounded-[18px]" />
          ))}
        </div>
      </div>
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <Bone className="h-[24rem] rounded-[20px]" />
        <Bone className="h-[24rem] rounded-[20px]" />
      </div>
    </div>
  );
}
