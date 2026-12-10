"use client";

// Post Management (round 64, Figma 456:1793 month / 456:2305 table). Data:
// lib/tasks/posts.js; URL state + pure rules: lib/tasks/postFilters.js. Every
// view, period and filter lives in the URL (read with useSearchParams on every
// render, written with the router — never copied into state). Local UI state
// only: the "+N เพิ่มเติม" popover, the status menu, the table's open groups, and
// the optimistic day of a post being dragged.
//
// Calendar (เดือน / สัปดาห์): stat cards · nav · Platform chips + โปรเจกต์ /
// สถานะ / เฉพาะของฉัน · the grid (Monday first; reuses lib/tasks/calendar.js
// monthRange / weekRange / shiftAnchor, the All Tasks card / scroller styles and
// its CalendarPopover). An item "HH:mm Title": left bar = its first platform's
// colour, background = its status. Click → Task Detail (?task=). Drag to another
// day → reschedulePostAction (keeps the time; edit right; never เผยแพร่แล้ว /
// ยกเลิก), optimistic with rollback. dnd-kit (as SortableBoard): a drag starts
// after 6px (mouse / pen) or a long press (touch), so a plain click still opens.
//
// Table (ตาราง): the shared grouped table (components/tasks/ManagementTable.jsx).
//
// Round 64.1 — fit to the screen: ONE control row (nav left; Platform ▾ ·
// โปรเจกต์ ▾ · สถานะ ▾ · เฉพาะของฉัน · the view toggle right; wraps, never
// overflows). The calendar card fills the rest down to the legend: month rows
// split its height equally (min MONTH_ROW_MIN each, then the grid scrolls inside
// under a sticky weekday header); week columns fill it. Items per month cell
// follow the measured row height (lib/tasks/postFilters.js itemsPerCell, min 2;
// a ResizeObserver, delivered before paint, so no jump).

import { ArchiveToggle } from "@/components/archive/ArchiveBits";
import { useLayoutEffect, useRef, useState, useTransition } from "react";
import Link from "next/link";
import { DndContext, DragOverlay, PointerSensor, useDraggable, useDroppable, useSensor, useSensors } from "@dnd-kit/core";
import { Check, ChevronDown, ChevronLeft, ChevronRight, TriangleAlert } from "lucide-react";
import { reschedulePostAction } from "@/app/(app)/projects/post-actions";
import TaskOpenLink from "@/components/tasks/TaskOpenLink";
import { invalidateTaskPanel } from "@/components/tasks/panelCache";
import { PlatformDot, platformSwatch } from "@/components/tasks/PlatformIcon";
import { cardClass } from "@/components/ui/Card";
import { toast } from "@/components/ui/Toast";
import { withSearchParams } from "@/lib/tasks/panelUrl";
import { THAI_DAY_ABBR, shiftAnchor } from "@/lib/tasks/calendar";
import {
  MONTH_CELL_ITEMS,
  MONTH_ROW_MIN,
  POST_STATUSES,
  POST_STATUS_LOOK,
  clearedPostFilters,
  hasPostFilters,
  itemsByDay,
  itemsPerCell,
  monthTitleTh,
  parsePostFilters,
  periodLabel,
  postPeriod,
  statusParam,
  weekTitleTh,
} from "@/lib/tasks/postFilters";
import { statusInfo } from "@/lib/tasks/types";
import { MONTHS_EN } from "@/lib/projects/format";
import { StatusChip } from "@/components/projects/ProjectBits";
import Avatar from "@/components/ui/Avatar";
import { useIsMobile } from "@/components/ui/useMediaQuery";
import { CAL_NAV_BTN, CalendarPopover } from "./AllTasksCalendar";
import { BODY, CARD_FILL, SCROLLER, STICKY_HEAD, TOOLBAR_H } from "./allTasksStyles";
import {
  AssetsCell,
  FilterPill,
  GroupedTable,
  MineToggle,
  PersonCell,
  RowShell,
  SearchBox,
  StatusCell,
  TableSkeleton,
  TitleCell,
  pill,
  pillIdle,
  pillOn,
  td,
  useUrlParams,
} from "./ManagementTable";

export const NEW_POST_ID = "new-post-button";
const statusLabel = (s) => statusInfo("post", s).label;
const look = (s) => POST_STATUS_LOOK[s] ?? POST_STATUS_LOOK.drafting;
const STAT_KEYS = ["drafting", "waiting_assets", "scheduled", "published"];
const seg = "inline-flex min-h-8 items-center rounded-[9px] px-3 text-sm focus-visible:outline-2 focus-visible:outline-brand-500";

/** The URL state of this page (today = the server's, for the default anchor). */
function usePostState(todayKey) {
  const url = useUrlParams();
  return { ...url, f: parsePostFilters(url.sp, todayKey) };
}

/** เดือน | สัปดาห์ | ตาราง (links; the period and filters stay). */
export function PostViewToggle({ todayKey }) {
  const { f, hrefWith } = usePostState(todayKey);
  return (
    <div role="group" aria-label="มุมมอง" className="inline-flex shrink-0 gap-0.5 rounded-[12px] border border-control-line bg-control p-0.5">
      {[
        ["month", "เดือน"],
        ["week", "สัปดาห์"],
        ["table", "ตาราง"],
      ].map(([key, label]) => (
        <Link
          key={key}
          href={hrefWith({ view: key === "month" ? "" : key })}
          scroll={false}
          aria-current={f.view === key ? "true" : undefined}
          className={`${seg} ${f.view === key ? "bg-card font-semibold text-fg shadow-sm" : "text-fg-muted hover:text-fg"}`}
        >
          {label}
        </Link>
      ))}
    </div>
  );
}

// ── Calendar ────────────────────────────────────────────────────────────────

function StatCards({ view, anchor, stats }) {
  const cards = [{ key: "total", label: periodLabel(view, anchor), dot: "bg-fg", n: stats.total }, ...STAT_KEYS.map((k) => ({ key: k, label: statusLabel(k), dot: look(k).dot, n: stats[k] }))];
  return (
    <ul aria-label="สรุปโพสต์ในช่วงนี้" className="grid shrink-0 grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
      {cards.map((c) => (
        <li key={c.key} className={`${cardClass({ size: "sm" })} flex flex-col gap-1`}>
          <span className="flex items-center gap-2 text-xs text-fg-muted">
            <span aria-hidden="true" className={`size-2 rounded-full ${c.dot}`} />
            {c.label}
          </span>
          <span className="text-2xl font-bold tabular-nums text-fg">{c.n}</span>
        </li>
      ))}
    </ul>
  );
}

/** ONE row: ‹ title › วันนี้ (left) · Platform · โปรเจกต์ · สถานะ · เฉพาะของฉัน · view toggle (right). */
function CalendarControls({ f, go, hrefWith, options, todayKey }) {
  const month = f.view !== "week";
  const unit = month ? "month" : "week";
  return (
    <div className="flex min-w-0 shrink-0 flex-wrap items-center gap-x-2 gap-y-2">
      <Link href={hrefWith({ date: shiftAnchor(f.anchor, unit, -1) })} scroll={false} aria-label={month ? "เดือนก่อน" : "สัปดาห์ก่อน"} className={CAL_NAV_BTN}>
        <ChevronLeft className="size-4" aria-hidden="true" />
      </Link>
      <h2 aria-live="polite" className="mx-1 min-w-0 text-h2 text-fg">
        {month ? monthTitleTh(f.anchor) : weekTitleTh(f.anchor)}
      </h2>
      <Link href={hrefWith({ date: shiftAnchor(f.anchor, unit, 1) })} scroll={false} aria-label={month ? "เดือนถัดไป" : "สัปดาห์ถัดไป"} className={CAL_NAV_BTN}>
        <ChevronRight className="size-4" aria-hidden="true" />
      </Link>
      <Link href={hrefWith({ date: "" })} scroll={false} className={`${CAL_NAV_BTN} w-auto px-3 text-sm font-medium`}>
        วันนี้
      </Link>
      <div className="ml-auto flex min-w-0 flex-wrap items-center justify-end gap-2">
        <PlatformFilter value={f.platform} options={options.platforms} onChange={(platform) => go({ platform })} />
        <FilterPill label="โปรเจกต์" value={f.project} options={options.projects} onChange={(project) => go({ project })} />
        <StatusFilter value={f.statuses} onChange={(status) => go({ status })} />
        <MineToggle on={f.mine} onToggle={() => go({ mine: !f.mine })} />
        <ArchiveToggle on={f.archive} onToggle={() => go({ archive: !f.archive, project: "" })} pillClass={pill} onClass={pillOn} idleClass={pillIdle} />
        <PostViewToggle todayKey={todayKey} />
      </div>
    </div>
  );
}

/**
 * Platform ▾ (round 64.1; calendar AND table): single select — "ทั้งหมด" + each
 * platform with its brand dot; the button shows the choice with its dot.
 */
function PlatformFilter({ value, options, onChange }) {
  const [open, setOpen] = useState(false);
  const current = options.find((p) => p.id === value) ?? null;
  const pick = (id) => {
    setOpen(false);
    if (id !== value) onChange(id);
  };
  const row = "flex w-full items-center gap-2 rounded-[10px] px-2 py-1.5 text-left text-sm text-fg hover:bg-card-inset focus-visible:outline-2 focus-visible:outline-brand-500";
  return (
    <div className="relative">
      <button type="button" aria-expanded={open} aria-haspopup="true" onClick={() => setOpen((o) => !o)} className={`${pill} ${current ? pillOn : pillIdle} focus-visible:outline-2 focus-visible:outline-brand-500`}>
        Platform:
        {current ? (
          <span className="inline-flex items-center gap-1.5 font-semibold">
            <PlatformDot icon={current.icon} />
            {current.label}
          </span>
        ) : (
          <span>ทั้งหมด</span>
        )}
        <ChevronDown className="size-4 shrink-0 opacity-70" aria-hidden="true" />
      </button>
      {open && (
        <CalendarPopover label="เลือก Platform" onClose={() => setOpen(false)} className="left-0 top-full mt-1 w-56">
          <ul className="flex max-h-72 flex-col gap-0.5 overflow-y-auto p-1 app-scrollbar">
            {[{ id: "", label: "ทั้งหมด", icon: null }, ...options].map((p) => (
              <li key={p.id || "all"}>
                <button type="button" aria-pressed={value === p.id} onClick={() => pick(p.id)} className={row}>
                  {p.id ? <PlatformDot icon={p.icon} /> : <span aria-hidden="true" className="size-2 shrink-0" />}
                  <span className="min-w-0 flex-1 truncate">{p.label}</span>
                  {value === p.id && <Check className="size-4 shrink-0 text-accent-fg" aria-hidden="true" />}
                </button>
              </li>
            ))}
          </ul>
        </CalendarPopover>
      )}
    </div>
  );
}

/** สถานะ: a multi-select menu of checkboxes (ยกเลิก off by default). */
function StatusFilter({ value, onChange }) {
  const [open, setOpen] = useState(false);
  const custom = !!statusParam(value);
  const toggle = (s) => {
    const next = value.includes(s) ? value.filter((x) => x !== s) : [...value, s];
    if (next.length) onChange(statusParam(next));
  };
  return (
    <div className="relative">
      <button type="button" aria-expanded={open} aria-haspopup="true" onClick={() => setOpen((o) => !o)} className={`${pill} ${custom ? pillOn : pillIdle} focus-visible:outline-2 focus-visible:outline-brand-500`}>
        สถานะ: <span className={custom ? "font-semibold" : ""}>{custom ? `${value.length} สถานะ` : "ทั้งหมด"}</span>
        <ChevronDown className="size-4 shrink-0 opacity-70" aria-hidden="true" />
      </button>
      {open && (
        <CalendarPopover label="เลือกสถานะ" onClose={() => setOpen(false)} className="right-0 top-full mt-1 w-56">
          <fieldset className="flex flex-col gap-0.5 p-1">
            <legend className="sr-only">สถานะ</legend>
            {POST_STATUSES.map((s) => (
              <label key={s} className="flex cursor-pointer items-center gap-2 rounded-[10px] px-2 py-1.5 text-sm text-fg hover:bg-card-inset has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-brand-500">
                <input type="checkbox" checked={value.includes(s)} onChange={() => toggle(s)} className="size-4 accent-brand-500" />
                <span aria-hidden="true" className={`size-2 rounded-full ${look(s).dot}`} />
                {statusLabel(s)}
              </label>
            ))}
          </fieldset>
        </CalendarPopover>
      )}
    </div>
  );
}

/** One post on the calendar: "HH:mm Title", platform bar on the left, status tint. */
function ItemFace({ item, dragging = false }) {
  const bar = platformSwatch(item.platforms[0]?.icon ?? "other");
  return (
    <span className={`flex h-6 min-w-0 items-center gap-1.5 overflow-hidden rounded-[6px] pr-1.5 text-[11px] font-medium text-fg ${look(item.status).tint} ${dragging ? "shadow-lg ring-1 ring-brand-500" : ""}`}>
      <span aria-hidden="true" style={bar.style} className={`h-full w-[3px] shrink-0 ${bar.className}`} />
      <span className="shrink-0 tabular-nums">{item.time}</span>
      <span className="min-w-0 truncate">{item.title}</span>
    </span>
  );
}

function PostItem({ item, href, justDragged }) {
  const { listeners, setNodeRef, isDragging } = useDraggable({ id: item.id, data: { item }, disabled: !item.canDrag });
  const platforms = item.platforms.map((p) => p.label).join(", ");
  return (
    <div
      ref={setNodeRef}
      {...(item.canDrag ? listeners : {})}
      // The click that ends a drag must not open the panel.
      onClickCapture={(e) => {
        if (justDragged.current) {
          e.preventDefault();
          e.stopPropagation();
        }
      }}
      className={`min-w-0 ${item.canDrag ? "cursor-grab touch-manipulation" : ""} ${isDragging ? "opacity-40" : ""}`}
    >
      <TaskOpenLink
        taskId={item.id}
        href={href}
        draggable={false}
        title={`${item.time} ${item.title} · ${item.statusLabel}${platforms ? ` · ${platforms}` : ""}${item.canDrag ? " · ลากไปวันอื่นเพื่อเลื่อนวันโพสต์" : ""}`}
        className="block rounded-[6px] outline-none focus-visible:outline-2 focus-visible:outline-brand-500"
      >
        <ItemFace item={item} />
      </TaskOpenLink>
    </div>
  );
}

/** A day that accepts a dropped post (highlighted while one is over it). */
function DayDrop({ day, className, children }) {
  const { setNodeRef, isOver } = useDroppable({ id: day });
  return (
    <div ref={setNodeRef} className={`${className} ${isOver ? "bg-accent-soft/60 ring-2 ring-inset ring-brand-500" : ""}`}>
      {children}
    </div>
  );
}

function DayNumber({ day, todayKey, outside }) {
  const today = day === todayKey;
  return (
    <span
      className={`inline-flex size-6 items-center justify-center rounded-full text-xs tabular-nums ${
        today ? "bg-brand-500 font-semibold text-navy" : outside ? "text-fg-muted/60" : "text-fg"
      }`}
    >
      {Number(day.slice(8))}
      {today && <span className="sr-only"> (วันนี้)</span>}
    </span>
  );
}

function MonthCell({ day, list, fit, todayKey, outside, rowHref, justDragged }) {
  const [open, setOpen] = useState(false);
  const shown = list.slice(0, fit);
  const more = list.length - shown.length;
  return (
    <DayDrop day={day} className={`relative flex min-w-0 flex-col gap-1 border-l border-line-subtle p-1.5 first:border-l-0 ${outside ? "bg-card-inset/50" : ""}`}>
      <DayNumber day={day} todayKey={todayKey} outside={outside} />
      {shown.map((item) => (
        <PostItem key={item.id} item={item} href={rowHref(item.id)} justDragged={justDragged} />
      ))}
      {more > 0 && (
        <div className="relative">
          <button
            type="button"
            aria-expanded={open}
            onClick={() => setOpen((o) => !o)}
            className="rounded px-1 text-[11px] font-semibold text-accent-fg hover:bg-card-inset focus-visible:outline-2 focus-visible:outline-brand-500"
          >
            +{more} เพิ่มเติม
          </button>
          {open && (
            <CalendarPopover label={`โพสต์วันที่ ${Number(day.slice(8))}`} onClose={() => setOpen(false)}>
              <ul className="flex max-h-64 flex-col gap-1 overflow-y-auto app-scrollbar">
                {list.map((item) => (
                  <li key={item.id}>
                    <TaskOpenLink taskId={item.id} href={rowHref(item.id)} className="block rounded-[6px] outline-none focus-visible:outline-2 focus-visible:outline-brand-500">
                      <ItemFace item={item} />
                    </TaskOpenLink>
                  </li>
                ))}
              </ul>
            </CalendarPopover>
          )}
        </div>
      )}
    </DayDrop>
  );
}

/** Mouse / pen only (touch → TouchSensor long-press), as SortableBoard. */
class MousePenSensor extends PointerSensor {
  static activators = [{ eventName: "onPointerDown", handler: ({ nativeEvent: e }) => e.pointerType !== "touch" && e.isPrimary && e.button === 0 }];
}

/** Items with their optimistic days + a mover that calls the action and rolls back on error. */
function useOptimisticMoves(items) {
  const serverKey = items.map((i) => `${i.id}:${i.dueKey}`).join("|");
  const [moves, setMoves] = useState({ key: serverKey, map: {} });
  const map = moves.key === serverKey ? moves.map : {};
  const [, startTransition] = useTransition();
  const shown = items.map((i) => (map[i.id] ? { ...i, dueKey: map[i.id] } : i));
  const move = (item, day) => {
    if (!item.canDrag || day === item.dueKey) return;
    const before = map;
    setMoves({ key: serverKey, map: { ...map, [item.id]: day } });
    startTransition(async () => {
      const res = await reschedulePostAction(item.id, day).catch(() => null);
      if (!res?.ok) {
        setMoves({ key: serverKey, map: before }); // roll back
        toast(res?.error ?? "เลื่อนวันโพสต์ไม่สำเร็จ", { tone: "error" });
        return;
      }
      invalidateTaskPanel(); // an open Task Detail refetches its Due
      toast("เลื่อนวันโพสต์แล้ว");
    });
  };
  return { shown, move };
}

function CalendarGrid({ f, data, rowHref }) {
  const { shown, move } = useOptimisticMoves(data.items);
  const byDay = itemsByDay(shown);
  const justDragged = useRef(false);
  const [active, setActive] = useState(null);
  // Round 90: no drag-to-reschedule on touch (mouse / pen only; change the day in the Task).
  const sensors = useSensors(useSensor(MousePenSensor, { activationConstraint: { distance: 6 } }));
  const period = postPeriod(f.view, f.anchor);
  const week = f.view === "week";

  const end = () => {
    setActive(null);
    setTimeout(() => {
      justDragged.current = false;
    }, 0);
  };
  return (
    <DndContext
      sensors={sensors}
      onDragStart={({ active: a }) => {
        justDragged.current = true;
        setActive(a.data.current?.item ?? null);
      }}
      onDragCancel={end}
      onDragEnd={({ active: a, over }) => {
        end();
        const item = a.data.current?.item;
        if (item && over?.id) move(shown.find((i) => i.id === item.id) ?? item, String(over.id));
      }}
    >
      <div className={`${cardClass({ size: "sm", padded: false })} ${CARD_FILL}`}>
        <div className={SCROLLER}>
          {/* Round 64.1: a column at least as tall as the scroller, so the body fills the card. */}
          <div className="flex min-h-full min-w-[760px] flex-col">
          <div className={`${STICKY_HEAD} grid shrink-0 grid-cols-7`}>
            {THAI_DAY_ABBR.map((d, i) =>
              week ? (
                <div key={d} className={`flex items-center gap-2 px-3 py-2 ${i ? "border-l border-line-subtle" : ""}`}>
                  <span className="text-xs font-medium text-fg-muted">{d}</span>
                  <DayNumber day={period.days[i]} todayKey={data.todayKey} outside={false} />
                </div>
              ) : (
                <div key={d} className="px-3 py-2 text-xs font-medium text-fg-muted">
                  {d}
                </div>
              )
            )}
          </div>
          {week ? (
            // Columns stretch to the card's full height; content scrolls inside it.
            <div className="grid flex-1 grid-cols-7" style={{ minHeight: MONTH_ROW_MIN * 2 }}>
              {period.days.map((day) => (
                <DayDrop key={day} day={day} className="flex min-w-0 flex-col gap-1 border-l border-line-subtle p-1.5 first:border-l-0">
                  {(byDay.get(day) ?? []).map((item) => (
                    <PostItem key={item.id} item={item} href={rowHref(item.id)} justDragged={justDragged} />
                  ))}
                </DayDrop>
              ))}
            </div>
          ) : (
            <MonthBody weeks={period.weeks} month={period.month} byDay={byDay} todayKey={data.todayKey} rowHref={rowHref} justDragged={justDragged} />
          )}
          </div>
        </div>
      </div>
      <DragOverlay dropAnimation={null}>{active ? <ItemFace item={active} dragging /> : null}</DragOverlay>
    </DndContext>
  );
}

/**
 * Month weeks: equal shares of the body's height (flex 1 1 0), each at least
 * MONTH_ROW_MIN (+1 px border). The body is measured with a ResizeObserver; its
 * first callback runs after layout and BEFORE paint, so the item count is right
 * on the first frame. Rows never grow with their items (the count fits them).
 */
function MonthBody({ weeks, month, byDay, todayKey, rowHref, justDragged }) {
  const bodyRef = useRef(null);
  const [fit, setFit] = useState(MONTH_CELL_ITEMS);
  useLayoutEffect(() => {
    const el = bodyRef.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(() => setFit(itemsPerCell(el.clientHeight / weeks.length - 1)));
    ro.observe(el);
    return () => ro.disconnect();
  }, [weeks.length]);
  return (
    <div ref={bodyRef} className="flex flex-1 flex-col">
      {weeks.map((days) => (
        <div key={days[0]} className="grid flex-1 basis-0 grid-cols-7 border-b border-line-subtle last:border-0" style={{ minHeight: MONTH_ROW_MIN + 1 }}>
          {days.map((day) => (
            <MonthCell
              key={day}
              day={day}
              list={byDay.get(day) ?? []}
              fit={fit}
              todayKey={todayKey}
              outside={day.slice(0, 7) !== month}
              rowHref={rowHref}
              justDragged={justDragged}
            />
          ))}
        </div>
      ))}
    </div>
  );
}

function Legend() {
  return (
    <p className="flex shrink-0 flex-wrap items-center gap-x-3 gap-y-1 text-xs text-fg-muted">
      <span>แถบสีซ้าย = Platform · สีพื้น = สถานะ</span>
      {STAT_KEYS.map((k) => (
        <span key={k} className="inline-flex items-center gap-1.5">
          <span aria-hidden="true" className={`h-3 w-5 rounded-[4px] ${look(k).tint}`} />
          {statusLabel(k)}
        </span>
      ))}
      <span>· คลิกโพสต์ = เปิด Task Detail · ลากโพสต์ไปวันอื่น = เลื่อนวันโพสต์</span>
    </p>
  );
}

/** Month / week: stat cards, nav, filters, the grid and the legend. */
export function PostCalendar({ data }) {
  const { f, go, hrefWith, query, pathname } = usePostState(data.todayKey);
  const rowHref = (id) => `${pathname}${withSearchParams(query, { task: id, taskTab: null })}`;
  const mobile = useIsMobile();
  if (mobile) return <MobilePostCalendar f={f} go={go} hrefWith={hrefWith} data={data} rowHref={rowHref} />;
  return (
    <>
      <StatCards view={f.view} anchor={f.anchor} stats={data.stats} />
      <CalendarControls f={f} go={go} hrefWith={hrefWith} options={data.options} todayKey={data.todayKey} />
      <div className={BODY}>
        {data.truncated && (
          <p className="flex shrink-0 items-center gap-2 text-xs text-warning">
            <TriangleAlert className="size-3.5" aria-hidden="true" />
            แสดง {data.items.length} โพสต์แรกในช่วงนี้ — ใช้ตัวกรองเพื่อจำกัดผลลัพธ์
          </p>
        )}
        {data.items.length === 0 && hasPostFilters(f) && (
          <p className="shrink-0 text-xs text-fg-muted">
            ไม่มีโพสต์ที่ตรงกับตัวกรองในช่วงนี้ ·{" "}
            <button type="button" onClick={() => go(clearedPostFilters(f.view))} className="font-semibold text-accent-fg hover:underline focus-visible:outline-2 focus-visible:outline-brand-500">
              ล้างตัวกรอง
            </button>
          </p>
        )}
        <CalendarGrid f={f} data={data} rowHref={rowHref} />
        <Legend />
      </div>
    </>
  );
}

// ── Round 90: mobile / tablet calendar (< lg, Figma 583:1597) ─────────────────
// Stat cards as a swipe row · ‹ month › + the view toggle · filter chips (bottom
// sheets) · a compact month grid with one dot per post in its PLATFORM colour
// (week: a 7-day strip) · the selected day's posts below (left bar = platform,
// background = status). No drag on touch — the day is changed in the Task.

const TH_WEEKDAY = ["อาทิตย์", "จันทร์", "อังคาร", "พุธ", "พฤหัสบดี", "ศุกร์", "เสาร์"];
const dayTitle = (key) => `${TH_WEEKDAY[new Date(`${key}T00:00:00Z`).getUTCDay()]} ${Number(key.slice(8))} ${MONTHS_EN[Number(key.slice(5, 7)) - 1]}`;

function PlatformDots({ list, on }) {
  const shown = list.slice(0, 4);
  return (
    <span aria-hidden="true" className="flex h-1.5 items-center justify-center gap-0.5">
      {shown.map((item) => {
        const sw = platformSwatch(item.platforms[0]?.icon ?? "other");
        return <span key={item.id} style={on ? undefined : sw.style} className={`size-1.5 rounded-full ${on ? "bg-white" : sw.className}`} />;
      })}
      {list.length > 4 && <span className={`text-[9px] leading-none ${on ? "text-white" : "text-fg-muted"}`}>+</span>}
    </span>
  );
}

function MobilePostCalendar({ f, go, hrefWith, data, rowHref }) {
  const week = f.view === "week";
  const period = postPeriod(f.view, f.anchor);
  const byDay = itemsByDay(data.items);
  const days = week ? period.days : period.weeks.flat();
  const inPeriod = (d) => (week ? true : d.slice(0, 7) === period.month);
  const fallback = days.includes(data.todayKey) && inPeriod(data.todayKey) ? data.todayKey : (days.find(inPeriod) ?? days[0]);
  const [picked, setPicked] = useState(null);
  const selected = picked && days.includes(picked) ? picked : fallback;
  const list = byDay.get(selected) ?? [];
  const unit = week ? "week" : "month";
  const cards = [{ key: "total", label: periodLabel(f.view, f.anchor), dot: "bg-fg", n: data.stats.total }, ...STAT_KEYS.map((k) => ({ key: k, label: statusLabel(k), dot: look(k).dot, n: data.stats[k] }))];

  return (
    <div className="flex flex-col gap-3">
      <ul aria-label="สรุปโพสต์ในช่วงนี้" className="swipe-row swipe-pad-page snap-x gap-2.5">
        {cards.map((c) => (
          <li key={c.key} className={`${cardClass({ size: "sm" })} flex w-[30%] min-w-[7.25rem] shrink-0 snap-start flex-col gap-1 !p-3`}>
            <span className="flex items-center gap-1.5 truncate text-meta text-fg-muted">
              <span aria-hidden="true" className={`size-2 shrink-0 rounded-full ${c.dot}`} />
              <span className="truncate">{c.label}</span>
            </span>
            <span className="text-stat tabular-nums text-fg">{c.n}</span>
          </li>
        ))}
      </ul>

      <div className="flex items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-1.5">
          <Link href={hrefWith({ date: shiftAnchor(f.anchor, unit, -1) })} scroll={false} aria-label={week ? "สัปดาห์ก่อน" : "เดือนก่อน"} className={CAL_NAV_BTN}>
            <ChevronLeft className="size-4" aria-hidden="true" />
          </Link>
          <h2 aria-live="polite" className="min-w-0 truncate text-h3 text-fg">
            {week ? weekTitleTh(f.anchor) : monthTitleTh(f.anchor)}
          </h2>
          <Link href={hrefWith({ date: shiftAnchor(f.anchor, unit, 1) })} scroll={false} aria-label={week ? "สัปดาห์ถัดไป" : "เดือนถัดไป"} className={CAL_NAV_BTN}>
            <ChevronRight className="size-4" aria-hidden="true" />
          </Link>
        </div>
        <PostViewToggle todayKey={data.todayKey} />
      </div>

      <div className="swipe-row swipe-pad-page items-center gap-2">
        <PlatformFilter value={f.platform} options={data.options.platforms} onChange={(platform) => go({ platform })} />
        <FilterPill label="โปรเจกต์" value={f.project} options={data.options.projects} onChange={(project) => go({ project })} />
        <StatusFilter value={f.statuses} onChange={(status) => go({ status })} />
        <MineToggle on={f.mine} onToggle={() => go({ mine: !f.mine })} />
        <ArchiveToggle on={f.archive} onToggle={() => go({ archive: !f.archive, project: "" })} pillClass={pill} onClass={pillOn} idleClass={pillIdle} />
      </div>

      {week ? (
        <div role="group" aria-label="เลือกวัน" className="grid grid-cols-7 gap-1">
          {days.map((d, i) => {
            const n = (byDay.get(d) ?? []).length;
            const on = d === selected;
            const today = d === data.todayKey;
            return (
              <button
                key={d}
                type="button"
                aria-pressed={on}
                aria-label={`${dayTitle(d)} · ${n} โพสต์`}
                onClick={() => setPicked(d)}
                className={`flex min-h-[4.5rem] flex-col items-center justify-center gap-0.5 rounded-[12px] border focus-visible:outline-2 focus-visible:outline-brand-500 ${
                  on ? "border-brand-500 bg-accent-soft text-accent-fg" : today ? "border-brand-500 bg-card text-fg" : "border-line bg-card text-fg"
                }`}
              >
                <span className="text-caption text-fg-muted">{THAI_DAY_ABBR[i]}</span>
                <span className={`flex size-7 items-center justify-center rounded-full text-sm font-semibold tabular-nums ${today ? "bg-brand-500 text-white" : ""}`}>{Number(d.slice(8))}</span>
                <span className="text-caption tabular-nums text-fg-muted">{n || "–"}</span>
              </button>
            );
          })}
        </div>
      ) : (
        <div className={`${cardClass({ size: "sm", padded: false })} p-2`}>
          <div className="grid grid-cols-7 text-center text-caption text-fg-muted">
            {THAI_DAY_ABBR.map((d) => (
              <span key={d} className="py-1.5">
                {d}
              </span>
            ))}
          </div>
          <div role="group" aria-label="เลือกวัน" className="grid grid-cols-7 gap-0.5">
            {days.map((d) => {
              const dl = byDay.get(d) ?? [];
              const on = d === selected;
              const today = d === data.todayKey;
              const outside = !inPeriod(d);
              return (
                <button
                  key={d}
                  type="button"
                  aria-pressed={on}
                  aria-label={`${dayTitle(d)} · ${dl.length} โพสต์`}
                  onClick={() => setPicked(d)}
                  className={`flex min-h-12 flex-col items-center gap-1 rounded-[10px] py-1 focus-visible:outline-2 focus-visible:outline-brand-500 ${on ? "bg-accent-soft" : ""}`}
                >
                  <span
                    className={`flex size-7 items-center justify-center rounded-full text-sm tabular-nums ${
                      today ? "bg-brand-500 font-semibold text-white" : outside ? "text-fg-muted/50" : on ? "font-semibold text-accent-fg" : "text-fg"
                    }`}
                  >
                    {Number(d.slice(8))}
                  </span>
                  <PlatformDots list={dl} on={false} />
                </button>
              );
            })}
          </div>
        </div>
      )}

      <section aria-labelledby="post-day-title" className={`${cardClass({ size: "sm", padded: false })} p-3`}>
        <header className="mb-2 flex items-center justify-between gap-2 px-0.5">
          <h3 id="post-day-title" className="text-h3 text-fg">
            {dayTitle(selected)}
          </h3>
          <span className="text-meta text-fg-muted">{list.length} โพสต์</span>
        </header>
        {list.length === 0 ? (
          <p className="py-5 text-center text-sm text-fg-muted">ไม่มีโพสต์ในวันนี้</p>
        ) : (
          <ul className="flex flex-col gap-1.5">
            {list.map((item) => {
              const bar = platformSwatch(item.platforms[0]?.icon ?? "other");
              return (
                <li key={item.id}>
                  <TaskOpenLink
                    taskId={item.id}
                    href={rowHref(item.id)}
                    className={`flex min-h-11 items-center gap-2.5 overflow-hidden rounded-[10px] pr-3 outline-none focus-visible:outline-2 focus-visible:outline-brand-500 ${look(item.status).tint}`}
                  >
                    <span aria-hidden="true" style={bar.style} className={`w-1 self-stretch ${bar.className}`} />
                    <span className="shrink-0 text-sm font-bold tabular-nums text-fg">{item.time}</span>
                    <span className="min-w-0 flex-1 truncate text-sm text-fg">{item.title}</span>
                    <span className="shrink-0 text-meta text-fg-muted">{item.statusLabel}</span>
                  </TaskOpenLink>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-fg-muted">
        <span>จุด/แถบซ้าย = Platform · สีพื้น = สถานะ:</span>
        {STAT_KEYS.map((k) => (
          <span key={k} className="inline-flex items-center gap-1.5">
            <span aria-hidden="true" className={`h-3 w-5 rounded-[4px] ${look(k).tint}`} />
            {statusLabel(k)}
          </span>
        ))}
      </p>
      <p className="text-xs text-fg-muted">คลิกโพสต์ = เปิด Task Detail · มือถือไม่รองรับลากเปลี่ยนวัน (แก้วันใน Task)</p>
    </div>
  );
}

/** Round 90 table view (< lg): one card per post. */
function PostCard({ row, href }) {
  return (
    <li className="relative flex flex-col gap-2 rounded-[16px] border border-line bg-card p-3.5">
      <span className="flex items-center justify-between gap-2">
        <span className="text-meta font-semibold tabular-nums text-fg">{row.dueLabel || "ไม่มีวันโพสต์"}</span>
        <StatusChip status={row.group} label={row.statusLabel} />
      </span>
      <TaskOpenLink
        taskId={row.id}
        href={href}
        className="line-clamp-2 text-sm font-semibold text-fg outline-none after:absolute after:inset-0 after:rounded-[16px] after:content-[''] focus-visible:outline-2 focus-visible:outline-brand-500"
      >
        {row.title}
      </TaskOpenLink>
      <span className="flex items-center justify-between gap-2 text-meta text-fg-muted">
        <span className="flex min-w-0 items-center gap-1.5">
          {row.platforms.map((p) => (
            <PlatformDot key={p.id} icon={p.icon} />
          ))}
          <span className="truncate">{row.platforms.map((p) => p.label).join(", ") || "—"}</span>
        </span>
        {row.assignee && (
          <span className="flex min-w-0 shrink items-center gap-1.5">
            <Avatar name={row.assignee.name} url={row.assignee.avatarUrl} size={20} round />
            <span className="truncate text-fg">{row.assignee.name}</span>
          </span>
        )}
      </span>
    </li>
  );
}

// ── Table ───────────────────────────────────────────────────────────────────

const COLUMNS = [
  { label: "โพสต์", width: "" },
  { label: "Platform", width: "w-[190px]" },
  { label: "ผู้รับผิดชอบ", width: "w-[170px]" },
  { label: "ชิ้นงาน", width: "w-[110px]" },
  { label: "วันเวลาโพสต์", width: "w-[140px]" },
  { label: "สถานะ", width: "w-[150px]" },
];
const FOOTNOTE = "\"ชิ้นงาน\" = Related Assets ที่พร้อมแล้ว / ทั้งหมด · โพสต์หลาย Platform เป็นเผยแพร่แล้วเมื่อทุก Platform มีลิงก์ · คลิกแถว = เปิด Task Detail";

function PlatformsCell({ platforms }) {
  return (
    <td className={`${td} max-w-0`}>
      {platforms.length ? (
        <span className="flex min-w-0 items-center gap-1.5 text-sm text-fg" title={platforms.map((p) => p.label).join(", ")}>
          <span className="flex shrink-0 items-center gap-1">
            {platforms.map((p) => (
              <PlatformDot key={p.id} icon={p.icon} />
            ))}
          </span>
          <span className="truncate">{platforms.map((p) => p.label).join(", ")}</span>
        </span>
      ) : (
        <span className="text-sm text-fg-muted">—</span>
      )}
    </td>
  );
}

/** Search · Platform · Post Type · โปรเจกต์ · เดือนที่โพสต์ · เฉพาะของฉัน · the view toggle. */
function TableToolbar({ f, go, options, todayKey }) {
  return (
    <div className="flex shrink-0 flex-wrap items-center gap-2">
      <SearchBox value={f.q} label="ค้นหาโพสต์" placeholder="ค้นหาชื่อโพสต์, ผู้รับผิดชอบ, หลักสูตร" onCommit={(q) => go({ q })} />
      <div className="flex items-center gap-2 max-lg:swipe-row swipe-pad-page lg:contents">
        <PlatformFilter value={f.platform} options={options.platforms} onChange={(platform) => go({ platform })} />
        <FilterPill label="Post Type" value={f.ptype} options={options.postTypes} onChange={(ptype) => go({ ptype })} />
        <FilterPill label="โปรเจกต์" value={f.project} options={options.projects} onChange={(project) => go({ project })} />
        <FilterPill label="เดือนที่โพสต์" value={f.month} options={options.months} onChange={(month) => go({ month })} />
        <MineToggle on={f.mine} onToggle={() => go({ mine: !f.mine })} />
        <ArchiveToggle on={f.archive} onToggle={() => go({ archive: !f.archive, project: "" })} pillClass={pill} onClass={pillOn} idleClass={pillIdle} />
      </div>
      <div className="ml-auto">
        <PostViewToggle todayKey={todayKey} />
      </div>
    </div>
  );
}

export function PostTable({ data, todayKey }) {
  const { f, go } = usePostState(todayKey);
  const filtered = hasPostFilters(f);
  return (
    <>
      <TableToolbar f={f} go={go} options={data.options} todayKey={todayKey} />
      <GroupedTable
        label="โพสต์"
        data={data}
        groupDefaults={data.groupDefaults}
        columns={COLUMNS}
        dotFor={(k) => look(k).dot}
        empty={{ text: filtered ? "ไม่พบโพสต์ที่ตรงกับตัวกรอง" : "ยังไม่มีโพสต์", filtered }}
        onClear={() => go(clearedPostFilters("table"))}
        footnote={FOOTNOTE}
        renderCard={(row, href) => <PostCard key={row.id} row={row} href={href} />}
        renderRow={(row, href) => (
          <RowShell key={row.id}>
            <TitleCell row={row} href={href} chip={row.postType} chipClass="bg-info/15 text-info" />
            <PlatformsCell platforms={row.platforms} />
            <PersonCell person={row.assignee} />
            <AssetsCell assets={row.assets} />
            <td className={`${td} text-sm tabular-nums text-fg`}>{row.dueLabel || <span className="text-fg-muted">—</span>}</td>
            <StatusCell row={row} />
          </RowShell>
        )}
      />
    </>
  );
}

// ── Skeletons ───────────────────────────────────────────────────────────────

export const PostTableSkeleton = () => <TableSkeleton label="กำลังโหลดโพสต์" pills={[120, 120, 120, 140, 110, 180]} />;

export function PostCalendarSkeleton({ week = false }) {
  const bar = "animate-pulse rounded-full bg-track";
  return (
    <div aria-busy="true" aria-label="กำลังโหลดปฏิทินโพสต์" className="flex flex-col gap-4 lg:min-h-0 lg:flex-1">
      <div className="grid shrink-0 grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
        {[0, 1, 2, 3, 4].map((i) => (
          <div key={i} className={`${cardClass({ size: "sm" })} flex flex-col gap-2`}>
            <span className={`h-3 w-20 ${bar}`} />
            <span className={`h-6 w-8 ${bar}`} />
          </div>
        ))}
      </div>
      <div className="flex shrink-0 flex-wrap items-center gap-2">
        <span className="size-9 animate-pulse rounded-[10px] bg-card-inset" />
        <span className={`h-5 w-36 ${bar}`} />
        <span className="size-9 animate-pulse rounded-[10px] bg-card-inset" />
        <span className="h-9 w-16 animate-pulse rounded-[10px] bg-card-inset" />
        <span className="ml-auto flex flex-wrap items-center gap-2">
          {[140, 150, 130, 120].map((w, i) => (
            <span key={i} className={`${TOOLBAR_H} animate-pulse rounded-full bg-card-inset`} style={{ width: w }} />
          ))}
          <span className="h-9 w-52 animate-pulse rounded-[12px] bg-card-inset" />
        </span>
      </div>
      <div className={BODY}>
        <div className={`${cardClass({ size: "sm", padded: false })} ${CARD_FILL}`}>
          <div className="grid shrink-0 grid-cols-7 border-b border-line">
            {THAI_DAY_ABBR.map((d) => (
              <span key={d} className="px-3 py-2.5">
                <span className={`block h-3 w-6 ${bar}`} />
              </span>
            ))}
          </div>
          <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
            {(week ? [0] : [0, 1, 2, 3, 4]).map((r) => (
              <div key={r} className="grid flex-1 basis-0 grid-cols-7 border-b border-line-subtle last:border-0" style={{ minHeight: MONTH_ROW_MIN + 1 }}>
                {THAI_DAY_ABBR.map((d) => (
                  <div key={d} className="flex flex-col gap-1.5 border-l border-line-subtle p-1.5 first:border-l-0">
                    <span className={`h-3 w-4 ${bar}`} />
                    <span className="h-6 animate-pulse rounded-[6px] bg-card-inset" />
                  </div>
                ))}
              </div>
            ))}
          </div>
        </div>
        <span className={`h-3 w-2/3 shrink-0 ${bar}`} />
      </div>
    </div>
  );
}
