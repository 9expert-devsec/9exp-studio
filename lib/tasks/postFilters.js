// Post Management (round 64, Figma 456:1793 month / 456:2305 table) — URL state
// and pure rules, shared by the server loader (lib/tasks/posts.js), the reschedule
// action (app/(app)/projects/post-actions.js), the client page
// (components/tasks/PostManagement.jsx) and node checks.
//
// URL (read with useSearchParams, written with the router; never copied):
//   view     month (default) | week | table
//   date     YYYY-MM-DD   the calendar anchor (absent = today, Bangkok)
//   platform <TaskOption id>  one Platform (calendar chips + table filter)
//   project  <projectId> | none
//   status   comma list of post statuses (calendar; absent = every status but ยกเลิก)
//   mine     1            I am the assignee
//   q · ptype · month     table only: search, Post Type, เดือนที่โพสต์ (YYYY-MM)
// A view's own filters apply to it; the others stay in the URL for the way back.
//
// "วันเวลาโพสต์" IS the task's Due (dueAt). A post with no Due is never on the
// calendar. Days are Bangkok calendar days; weeks run Monday → Sunday
// (lib/tasks/calendar.js monthRange / weekRange).

import { addDays } from "./allTasksFilters.js";
import { monthRange, shortDay, weekRange } from "./calendar.js";
import { NO_PROJECT } from "./standalone.js";
import { keyBuddhistYear } from "../projects/format.js";

export const POST_VIEWS = ["month", "week", "table"];
/** Every post status in flow order; ยกเลิก last (off by default). */
export const POST_STATUSES = ["drafting", "waiting_assets", "scheduled", "published", "cancelled"];
export const DEFAULT_POST_STATUSES = ["drafting", "waiting_assets", "scheduled", "published"];
/** A post at these can't be moved to another day. */
export const LOCKED_POST_STATUSES = ["published", "cancelled"];
export const POST_SEARCH_MAX = 100;
/** Most posts one page load returns (a safety cap; the page says so when hit). */
export const POSTS_MAX = 1000;
/** Month cell: items shown before "+N เพิ่มเติม" (at least; a taller row shows more). */
export const MONTH_CELL_ITEMS = 2;

// Round 64.1 — month cell geometry (px; components/tasks/PostManagement.jsx):
// padding 6 + 6, the date number 24, each item gap 4 + height 24, the
// "+N เพิ่มเติม" line gap 4 + 16.
const CELL_FIXED = 12 + 24 + 20;
const CELL_ITEM = 28;
/** A month week row's minimum height: the date + 2 items + "+N เพิ่มเติม" (112). */
export const MONTH_ROW_MIN = CELL_FIXED + MONTH_CELL_ITEMS * CELL_ITEM;

/**
 * How many items a month cell of this height shows before "+N เพิ่มเติม":
 * floor((height − 56) / 28), never fewer than 2.
 * @param {number} rowHeight the row's height in px (without its 1px border)
 */
export function itemsPerCell(rowHeight) {
  const n = Math.floor((Number(rowHeight) - CELL_FIXED) / CELL_ITEM);
  return Number.isFinite(n) ? Math.max(MONTH_CELL_ITEMS, n) : MONTH_CELL_ITEMS;
}

/**
 * Status look (theme tokens): dot = stat cards, group headers, legend; tint =
 * a calendar item's background. ร่างแผนงาน grey · รอชิ้นงาน amber · รอเผยแพร่ blue ·
 * เผยแพร่แล้ว green.
 */
export const POST_STATUS_LOOK = {
  drafting: { dot: "bg-fg-muted", tint: "bg-track" },
  waiting_assets: { dot: "bg-warning", tint: "bg-warning/15" },
  scheduled: { dot: "bg-info", tint: "bg-info/15" },
  published: { dot: "bg-success", tint: "bg-success/15" },
  cancelled: { dot: "bg-danger", tint: "bg-danger/10" },
};

const isId = (v) => typeof v === "string" && /^[a-f0-9]{24}$/i.test(v);
const first = (v) => (Array.isArray(v) ? v[0] : v);
const DAY = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;
const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;
export const isDayKey = (v) => typeof v === "string" && DAY.test(v) && !Number.isNaN(Date.parse(`${v}T00:00:00Z`)) && new Date(`${v}T00:00:00Z`).toISOString().slice(0, 10) === v;

/** searchParams (object or URLSearchParams) → the parsed state. Invalid values fall back. */
export function parsePostFilters(params, todayKey) {
  const get = (k) => {
    const v = typeof params?.get === "function" ? params.get(k) : first(params?.[k]);
    return typeof v === "string" ? v : "";
  };
  const view = POST_VIEWS.includes(get("view")) ? get("view") : "month";
  const date = isDayKey(get("date")) ? get("date") : "";
  const project = get("project");
  const picked = get("status")
    .split(",")
    .map((s) => s.trim())
    .filter((s) => POST_STATUSES.includes(s));
  return {
    view,
    date,
    anchor: date || todayKey,
    platform: isId(get("platform")) ? get("platform") : "",
    project: isId(project) || project === NO_PROJECT ? project : "",
    statuses: picked.length ? POST_STATUSES.filter((s) => picked.includes(s)) : DEFAULT_POST_STATUSES,
    mine: get("mine") === "1",
    q: get("q").trim().slice(0, POST_SEARCH_MAX),
    ptype: isId(get("ptype")) ? get("ptype") : "",
    month: MONTH.test(get("month")) ? get("month") : "",
  };
}

/** The `status` param for a set of statuses ("" = the default set). */
export function statusParam(statuses) {
  const set = POST_STATUSES.filter((s) => statuses.includes(s));
  const same = set.length === DEFAULT_POST_STATUSES.length && DEFAULT_POST_STATUSES.every((s) => set.includes(s));
  return same || !set.length ? "" : set.join(",");
}

/** Is any of the view's own filters on (the empty state offers "ล้างตัวกรอง")? */
export function hasPostFilters(f) {
  const shared = !!(f.platform || f.project || f.mine);
  if (f.view === "table") return shared || !!(f.q || f.ptype || f.month);
  return shared || !!statusParam(f.statuses);
}

/** Every filter param cleared for the view (the view and the date stay). */
export const clearedPostFilters = (view) =>
  view === "table" ? { q: "", platform: "", ptype: "", project: "", month: "", mine: false } : { platform: "", project: "", status: "", mine: false };

// ── Periods ─────────────────────────────────────────────────────────────────

const THAI_MONTH_LONG = ["มกราคม", "กุมภาพันธ์", "มีนาคม", "เมษายน", "พฤษภาคม", "มิถุนายน", "กรกฎาคม", "สิงหาคม", "กันยายน", "ตุลาคม", "พฤศจิกายน", "ธันวาคม"];
const THAI_MONTH_SHORT = ["ม.ค.", "ก.พ.", "มี.ค.", "เม.ย.", "พ.ค.", "มิ.ย.", "ก.ค.", "ส.ค.", "ก.ย.", "ต.ค.", "พ.ย.", "ธ.ค."];
const be = keyBuddhistYear; // round 64.1: the shared พ.ศ. helper
const monthIdx = (key) => Number(key.slice(5, 7)) - 1;

/** The last day of the month of `key`. */
export function monthEnd(key) {
  const d = new Date(`${key.slice(0, 7)}-01T12:00:00Z`);
  d.setUTCMonth(d.getUTCMonth() + 1);
  return addDays(d.toISOString().slice(0, 10), -1);
}

/**
 * The calendar's period for a view:
 *   grid   the days drawn (month: Monday before the 1st … Sunday after the last)
 *   stats  the days the stat cards count (month: the month itself; week: Mon–Sun)
 */
export function postPeriod(view, anchor) {
  if (view === "week") {
    const w = weekRange(anchor);
    return { grid: { start: w.start, end: w.end }, stats: { start: w.start, end: w.end }, days: w.days };
  }
  const m = monthRange(anchor);
  return { grid: { start: m.start, end: m.end }, stats: { start: `${anchor.slice(0, 7)}-01`, end: monthEnd(anchor) }, weeks: m.weeks, month: m.month };
}

/** "ธันวาคม 2569" (Buddhist year). */
export const monthTitleTh = (anchor) => `${THAI_MONTH_LONG[monthIdx(anchor)]} ${be(anchor)}`;

/** "1 – 7 ธ.ค. 2569" · "30 พ.ย. – 6 ธ.ค. 2569" · "29 ธ.ค. 2568 – 4 ม.ค. 2569" */
export function weekTitleTh(anchor) {
  const { start, end } = weekRange(anchor);
  const d = (k) => Number(k.slice(8, 10));
  const m = (k) => THAI_MONTH_SHORT[monthIdx(k)];
  if (be(start) !== be(end)) return `${d(start)} ${m(start)} ${be(start)} – ${d(end)} ${m(end)} ${be(end)}`;
  if (start.slice(5, 7) !== end.slice(5, 7)) return `${d(start)} ${m(start)} – ${d(end)} ${m(end)} ${be(end)}`;
  return `${d(start)} – ${d(end)} ${m(end)} ${be(end)}`;
}

/** The first stat card's label: "ธ.ค. ทั้งหมด" (month) or the week range ("1 – 7 ธ.ค."). */
export function periodLabel(view, anchor) {
  if (view !== "week") return `${THAI_MONTH_SHORT[monthIdx(anchor)]} ทั้งหมด`;
  const { start, end } = weekRange(anchor);
  return start.slice(5, 7) === end.slice(5, 7) ? `${Number(start.slice(8))} – ${shortDay(end)}` : `${shortDay(start)} – ${shortDay(end)}`;
}

/**
 * Stat cards: per status, the posts whose Due day falls in `period` (inclusive
 * day keys), from rows that already passed the filters. ยกเลิก never counts.
 * @param {{ dueKey: string, status: string }[]} rows
 * @returns {{ total: number, drafting: number, waiting_assets: number, scheduled: number, published: number }}
 */
export function postStats(rows, period) {
  const out = { total: 0, drafting: 0, waiting_assets: 0, scheduled: 0, published: 0 };
  for (const r of rows) {
    if (!r.dueKey || r.dueKey < period.start || r.dueKey > period.end || !(r.status in out) || r.status === "total") continue;
    out[r.status] += 1;
    out.total += 1;
  }
  return out;
}

/** Calendar items by day ("YYYY-MM-DD" → items sorted by time, then title). */
export function itemsByDay(rows) {
  const map = new Map();
  for (const r of rows) {
    if (!r.dueKey) continue;
    if (!map.has(r.dueKey)) map.set(r.dueKey, []);
    map.get(r.dueKey).push(r);
  }
  for (const list of map.values()) list.sort((a, b) => (a.time === b.time ? String(a.title).localeCompare(String(b.title), "th") : a.time < b.time ? -1 : 1));
  return map;
}

// ── Table groups ────────────────────────────────────────────────────────────

/** Table groups in page order; เผยแพร่แล้ว starts collapsed; ยกเลิก is never listed. */
export const POST_GROUPS = [
  { key: "drafting", collapsed: false },
  { key: "waiting_assets", collapsed: false },
  { key: "scheduled", collapsed: false },
  { key: "published", collapsed: true },
];

/** Rows ({ status }) → groups in POST_GROUPS order; empty groups dropped, other statuses left out. */
export function groupPosts(rows) {
  return POST_GROUPS.map((g) => ({ ...g, rows: rows.filter((r) => r.status === g.key) })).filter((g) => g.rows.length > 0);
}

// ── Reschedule (drag to another day) ─────────────────────────────────────────

const BKK_MS = 7 * 3600 * 1000;
/** "HH:mm" of an instant in Bangkok. */
export const bkkTime = (value) => new Date(new Date(value).getTime() + BKK_MS).toISOString().slice(11, 16);
const bkkDay = (value) => new Date(new Date(value).getTime() + BKK_MS).toISOString().slice(0, 10);

/**
 * Move a post's Due to another Bangkok day, keeping its time (to the minute
 * and below). The server re-checks every rule:
 *   - only someone who may edit the task (canEdit)
 *   - never a เผยแพร่แล้ว / ยกเลิก post
 *   - the post must already have a Due (the calendar only shows those)
 * @param {{ status: string, dueAt: Date|string|null, canEdit: boolean, day: string }} input
 * @returns {{ error: string } | { dueAt: Date, same: boolean }}
 */
export function checkReschedule({ status, dueAt, canEdit, day }) {
  if (!canEdit) return { error: "เลื่อนวันโพสต์ได้เฉพาะผู้ที่แก้ไขงานนี้ได้" };
  if (LOCKED_POST_STATUSES.includes(status)) return { error: "โพสต์ที่เผยแพร่แล้วหรือยกเลิกแล้ว เลื่อนวันไม่ได้" };
  if (!dueAt) return { error: "โพสต์นี้ยังไม่มีวันเวลาโพสต์" };
  if (!isDayKey(day)) return { error: "วันที่ไม่ถูกต้อง" };
  const old = new Date(dueAt);
  const shift = Date.parse(`${day}T00:00:00Z`) - Date.parse(`${bkkDay(old)}T00:00:00Z`);
  return { dueAt: new Date(old.getTime() + shift), same: shift === 0 };
}
