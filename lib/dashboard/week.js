// Dashboard week rules (round 76) — pure (client-safe, node-checked). The loader
// (lib/dashboard/load.js) feeds these plain task values; nothing here reads a DB.
//
// Week = Monday–Sunday in Asia/Bangkok (day keys "YYYY-MM-DD").
// Cancelled / stopped tasks (a status with no stage) never reach these rules.
//
//   ACTIVE in a week (sections 1–2): Start–Due overlaps the week; a task with only
//     a Due counts when the Due falls in the week. Start only / no dates: not counted.
//   PLACED on a day (section 3, แผนสัปดาห์):
//     Post        its Due datetime → the Due day, timed (HH:mm)
//     Production  each shoot session inside the week → that day, timed (session start);
//                 no sessions at all → its Due day, "Due"
//     other types its Due day, "Due"
//     Sort per day: timed first by time, then Due items (title).
//   OVERDUE (section 6): Due day inside the week AND before today, not done.

import { MONTHS_EN, formatThaiDay, keyYear } from "../projects/format.js";
import { addDays, bkkDayKey, daysBetween, weekStart } from "../tasks/allTasksFilters.js";

export const DASHBOARD_TYPES = ["production", "clip", "graphic", "post", "article", "photo"];
/** Items shown per day column before "ดูทั้งหมด N รายการ". */
export const DAY_LIMIT = 3;
/** Rows shown in รอตรวจ / เลยกำหนด. */
export const LIST_LIMIT = 4;

// Round 78: day headers and the day-modal title are English ("Mon 30 Nov",
// "Thu 3 Dec 2026") from fixed tables, so no runtime locale data can change them.
const WEEKDAY_EN = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const dow = (key) => new Date(`${key}T00:00:00Z`).getUTCDay();

/**
 * `?week=prev` → "prev", `?week=all` → "all" (round 85: every task, no week),
 * anything else → "this" (the default on every visit; never remembered).
 */
export function parseWeek(v) {
  const s = Array.isArray(v) ? v[0] : v;
  return s === "prev" || s === "all" ? s : "this";
}

/** Round 85 "ทั้งหมด": a range that holds every day (overdue = any past Due). */
export const ALL_TIME = { start: "0000-01-01", end: "9999-12-31" };

/** The selected week { start, end } (Mon / Sun keys) for today and "this" | "prev". */
export function weekRange(todayKey, which = "this") {
  const start = addDays(weekStart(todayKey), which === "prev" ? -7 : 0);
  return { start, end: addDays(start, 6) };
}

/** The 7 day keys of a week. */
export const weekDays = (start) => Array.from({ length: 7 }, (_, i) => addDays(start, i));

/** "สัปดาห์ 30 Nov – 6 Dec 2026" (the start's year too when it differs). */
export function weekLabel({ start, end }) {
  const sy = keyYear(start);
  const ey = keyYear(end);
  const a = formatThaiDay(start, { weekday: false });
  const b = formatThaiDay(end, { weekday: false });
  return `สัปดาห์ ${a}${sy !== ey ? ` ${sy}` : ""} – ${b} ${ey}`;
}

/** Column header "Mon 30 Nov" (every column, today included). */
export const dayShort = (key) => `${WEEKDAY_EN[dow(key)]} ${Number(key.slice(8, 10))} ${MONTHS_EN[Number(key.slice(5, 7)) - 1]}`;
/** Modal title "Thu 3 Dec 2026". */
export const dayFull = (key) => `${dayShort(key)} ${keyYear(key)}`;
/** Overdue row "อ. 1 Dec". */
export const dueDayLabel = (key) => formatThaiDay(key, { weekday: true });

/**
 * Active in [start, end]?
 * @param {{ startKey: string | null, dueKey: string | null }} t
 */
export function isActiveInWeek(t, { start, end }) {
  if (!t.dueKey) return false;
  if (!t.startKey) return t.dueKey >= start && t.dueKey <= end;
  const from = t.startKey <= t.dueKey ? t.startKey : t.dueKey;
  return from <= end && t.dueKey >= start;
}

/** Progress bucket of a stage: done | doing (doing / waiting / fix) | todo. */
export const progressBucket = (stage) => (stage === "done" ? "done" : stage === "not_started" ? "todo" : "doing");

/**
 * Sections 1–2 for a list of ACTIVE tasks: total, progress buckets, per-type tiles
 * (all 6 types, sorted by count desc, then the catalog order).
 */
export function summarize(tasks) {
  const progress = { done: 0, doing: 0, todo: 0 };
  const byType = Object.fromEntries(DASHBOARD_TYPES.map((k) => [k, 0]));
  for (const t of tasks) {
    progress[progressBucket(t.stage)] += 1;
    if (t.type in byType) byType[t.type] += 1;
  }
  const total = tasks.length;
  const types = DASHBOARD_TYPES.map((type, i) => ({ type, count: byType[type], pct: total ? Math.round((byType[type] / total) * 100) : 0, i }))
    .sort((a, b) => b.count - a.count || a.i - b.i)
    .map(({ i: _i, ...x }) => x);
  return { total, progress, types };
}

/** "+5" / "−3" / "±0" for the week-over-week change. */
export const deltaText = (now, before) => (now > before ? `+${now - before}` : now < before ? `−${before - now}` : "±0");

/**
 * The day placements of one task inside [start, end].
 * @param {{ type: string, dueKey: string | null, dueTime: string | null, sessions: { date: string, startTime: string }[] }} t
 * @returns {{ day: string, time: string | null }[]}  time null = "Due"
 */
export function placements(t, { start, end }) {
  const inWeek = (k) => !!k && k >= start && k <= end;
  if (t.type === "post") return inWeek(t.dueKey) ? [{ day: t.dueKey, time: t.dueTime }] : [];
  if (t.type === "production" && t.sessions?.length) {
    return t.sessions.filter((s) => inWeek(s.date)).map((s) => ({ day: s.date, time: s.startTime }));
  }
  return inWeek(t.dueKey) ? [{ day: t.dueKey, time: null }] : [];
}

/** Day order: timed first by time, then Due items; title breaks ties. */
export function compareDayItems(a, b) {
  if (!!a.time !== !!b.time) return a.time ? -1 : 1;
  if (a.time && a.time !== b.time) return a.time < b.time ? -1 : 1;
  return String(a.title).localeCompare(String(b.title), "th");
}

/** Days late (≥ 1) when the Due day is inside the week and before today and the task isn't done; else 0. */
export function lateDays(t, { start, end }, todayKey) {
  if (!t.dueKey || t.stage === "done" || t.dueKey < start || t.dueKey > end || t.dueKey >= todayKey) return 0;
  return daysBetween(t.dueKey, todayKey);
}

/** Waiting-time pill (Figma): "1 วัน 22 ชม." · "21 ชม." · "12 นาที" — dark from 24 h. */
export function waitPill(since, now = Date.now()) {
  const ms = Math.max(0, new Date(now).getTime() - new Date(since).getTime());
  const d = Math.floor(ms / 86_400_000);
  const h = Math.floor((ms % 86_400_000) / 3_600_000);
  const text = d ? `${d} วัน${h ? ` ${h} ชม.` : ""}` : h ? `${h} ชม.` : `${Math.max(1, Math.floor(ms / 60_000))} นาที`;
  return { text, overdue: ms >= 86_400_000 };
}

/** "HH:mm" of an instant in Bangkok. */
export const bkkTime = (value) => new Date(new Date(value).getTime() + 7 * 3600 * 1000).toISOString().slice(11, 16);
export { bkkDayKey };
