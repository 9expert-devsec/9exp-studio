// Shared report period + comparison maths (round 78, the report shell reused by
// every Studio report in rounds 78–80). Pure (no DB, no React): the server
// loaders, the period bar and node checks share it.
//
// URL: ?period=7d|30d|3m|month|year|custom (default 30d) &from=&to= (custom,
// YYYY-MM-DD Bangkok days). Every other param belongs to the report (filters).
// Days are Asia/Bangkok calendar days; a period is [start 00:00, end + 1 00:00).
//   7d / 30d   the last 7 / 30 days, today included
//   3m         the day after the same date 3 months ago → today
//   month      the 1st of this month → today ("เดือนนี้")
//   year       1 January → today ("ปีนี้")
//   custom     from → to (swapped when reversed; at most MAX_DAYS)
// The comparison is ALWAYS the period of equal length just before it
// (prevEnd = start − 1 day).

import { rangeLabel } from "./range.js";
import { addDays, bkkDayKey, bkkDayStart, daysBetween } from "../tasks/allTasksFilters.js";

export const PERIODS = [
  { key: "7d", label: "7 วัน" },
  { key: "30d", label: "30 วัน" },
  { key: "3m", label: "3 เดือน" },
  { key: "month", label: "เดือนนี้" },
  { key: "year", label: "ปีนี้" },
  { key: "custom", label: "กำหนดเอง" },
];
export const DEFAULT_REPORT_PERIOD = "30d";
export const MAX_DAYS = 731;
const PERIOD_KEYS = new Set(PERIODS.map((p) => p.key));
const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;

const one = (v) => (Array.isArray(v) ? v[0] : v);
const validDay = (s) => DAY_RE.test(s ?? "") && !Number.isNaN(Date.parse(`${s}T00:00:00Z`)) && new Date(`${s}T00:00:00Z`).toISOString().slice(0, 10) === s;

function monthsBack(key, n) {
  const y = Number(key.slice(0, 4));
  const m = Number(key.slice(5, 7)) - 1 - n;
  const d = Number(key.slice(8, 10));
  const last = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
  return new Date(Date.UTC(y, m, Math.min(d, last))).toISOString().slice(0, 10);
}

/**
 * The period of a report URL.
 * @returns {{ period: string, start: string, end: string, days: number, prevStart: string, prevEnd: string,
 *             from: Date, to: Date, prevFrom: Date, prevTo: Date, todayKey: string, label: string, compareLabel: string }}
 */
export function parsePeriod(sp, todayKey = bkkDayKey(Date.now())) {
  let period = one(sp?.period);
  if (!PERIOD_KEYS.has(period)) period = DEFAULT_REPORT_PERIOD;
  let start;
  let end = todayKey;
  if (period === "7d") start = addDays(todayKey, -6);
  else if (period === "30d") start = addDays(todayKey, -29);
  else if (period === "3m") start = addDays(monthsBack(todayKey, 3), 1);
  else if (period === "month") start = `${todayKey.slice(0, 7)}-01`;
  else if (period === "year") start = `${todayKey.slice(0, 4)}-01-01`;
  else {
    const a = one(sp?.from);
    const b = one(sp?.to);
    if (validDay(a) && validDay(b)) {
      [start, end] = a <= b ? [a, b] : [b, a];
      if (daysBetween(start, end) + 1 > MAX_DAYS) start = addDays(end, -(MAX_DAYS - 1));
    } else {
      period = DEFAULT_REPORT_PERIOD;
      start = addDays(todayKey, -29);
    }
  }
  const days = daysBetween(start, end) + 1;
  const prevEnd = addDays(start, -1);
  const prevStart = addDays(prevEnd, -(days - 1));
  return {
    period,
    start,
    end,
    days,
    prevStart,
    prevEnd,
    from: bkkDayStart(start),
    to: bkkDayStart(addDays(end, 1)),
    prevFrom: bkkDayStart(prevStart),
    prevTo: bkkDayStart(addDays(prevEnd, 1)),
    todayKey,
    label: rangeLabel(start, end),
    compareLabel: `เทียบ ${days} วันก่อนหน้า`,
  };
}

/** The period's own URL params (default 30d → none). */
export function periodParams(p) {
  if (p.period === DEFAULT_REPORT_PERIOD) return {};
  if (p.period === "custom") return { period: "custom", from: p.start, to: p.end };
  return { period: p.period };
}

/**
 * A report URL: `base` + period + filters (empty values dropped), with `patch`
 * applied over both. Keys are written in a stable order.
 */
export function reportUrl(base, p, filters = {}, patch = {}) {
  const all = { ...periodParams(p), ...filters, ...patch };
  const qs = new URLSearchParams();
  for (const [k, v] of Object.entries(all)) if (v != null && v !== "") qs.set(k, String(v));
  const s = qs.toString();
  return s ? `${base}?${s}` : base;
}

/** Is an instant inside [from, to)? */
export const within = (at, from, to) => {
  if (!at) return false;
  const t = new Date(at).getTime();
  return t >= from.getTime() && t < to.getTime();
};

// ── Comparisons ─────────────────────────────────────────────────────────────
// tone: "good" | "bad" | "flat" — `goodWhen` says which direction is good
// ("up": more is better, "down": less is better).
const toneOf = (diff, goodWhen) => (diff === 0 ? "flat" : (diff > 0) === (goodWhen === "up") ? "good" : "bad");
const arrow = (diff) => (diff > 0 ? "▲" : diff < 0 ? "▼" : "•");

/** Count vs the previous period: "▲ 6 เทียบช่วงก่อน". */
export function compareCount(cur, prev, goodWhen = "up") {
  const diff = (Number(cur) || 0) - (Number(prev) || 0);
  return { diff, tone: toneOf(diff, goodWhen), text: diff === 0 ? "เท่ากับช่วงก่อน" : `${arrow(diff)} ${Math.abs(diff).toLocaleString("en-US")} เทียบช่วงก่อน` };
}

/** Percentage (0–100 or null) vs the previous period in points: "▲ 4 จุด เทียบช่วงก่อน". */
export function comparePoints(cur, prev, goodWhen = "up") {
  if (cur == null || prev == null) return { diff: null, tone: "flat", text: "ช่วงก่อนไม่มีข้อมูลเทียบ" };
  const diff = Math.round(cur) - Math.round(prev);
  return { diff, tone: toneOf(diff, goodWhen), text: diff === 0 ? "เท่ากับช่วงก่อน" : `${arrow(diff)} ${Math.abs(diff)} จุด เทียบช่วงก่อน` };
}

/** Whole percent (0–100) or null when there is nothing to divide. */
export const percent = (part, total) => (total > 0 ? Math.round((part / total) * 100) : null);

/**
 * Monday-based weeks covering [start, end] (Bangkok day keys), each clipped to the
 * period: [{ index, start, end }]. "สัปดาห์ 1" is the week holding `start`.
 */
export function periodWeeks(start, end) {
  const out = [];
  let ws = addDays(start, -((new Date(`${start}T00:00:00Z`).getUTCDay() + 6) % 7));
  for (let i = 1; ws <= end; i++, ws = addDays(ws, 7)) {
    const we = addDays(ws, 6);
    out.push({ index: i, start: ws < start ? start : ws, end: we > end ? end : we });
  }
  return out;
}

/** The index of the period week holding Bangkok day `key`, or -1. */
export const weekIndexOf = (weeks, key) => weeks.findIndex((w) => key >= w.start && key <= w.end);

/** "วันนี้" · "เมื่อวาน" · "N วันก่อน" (Bangkok days, vs today). */
export function relativeDays(at, todayKey) {
  if (!at) return "—";
  const n = daysBetween(bkkDayKey(at), todayKey);
  if (n <= 0) return "วันนี้";
  if (n === 1) return "เมื่อวาน";
  return `${n} วันก่อน`;
}
