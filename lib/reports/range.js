// Reports date-range rules (round 66) — pure (no DB, no React), shared by the
// /reports page (server), its controls / chart (client) and node checks.
//
// Every key is "YYYY-MM-DD" — a YouTube Analytics day, i.e. a PACIFIC TIME day
// (lib/integrations/youtubeRules.js). `latestKey` = the last day that actually has
// data (Analytics lags 2–3 days), so presets end THERE, never "today".
//
// Presets: 7d / 28d = the last 7 / 28 days · 3m = the last 3 calendar months
// (latest − 3 months + 1 day) · month = 1st of latest's month → latest · year = 1 Jan
// → latest · custom = ?from=&to= (end clamped to latest, start to the first day
// with data; swapped when reversed; invalid → the default 28d).
// Previous period = the same number of days immediately before the range.
//
// URL params: ?period=7d|28d|3m|month|year|custom &from= &to= &type=all|video|short|live
// &top=gained|published &compare=off (round 67: the compare switch; on by default)
// — the URL is the only state (the page derives everything from it; reportQuery
// builds the next URL).

import { keyYear } from "../projects/format.js";

export const PERIODS = [
  { key: "7d", label: "7 วัน" },
  { key: "28d", label: "28 วัน" },
  { key: "3m", label: "3 เดือน" },
  { key: "month", label: "เดือนนี้" },
  { key: "year", label: "ปีนี้" },
  { key: "custom", label: "กำหนดเอง" },
];
export const DEFAULT_PERIOD = "28d";
// Round 66: Live gets its own option — the daily split (byType) carries it.
export const REPORT_TYPES = [
  { key: "all", label: "ทั้งหมด" },
  { key: "video", label: "คลิปยาว" },
  { key: "short", label: "Shorts" },
  { key: "live", label: "Live" },
];
export const TOP_MODES = [
  { key: "gained", label: "ยอดวิวในช่วง" },
  { key: "published", label: "คลิปที่ลงในช่วง" },
];
export const TYPE_LABEL = { video: "คลิปยาว", short: "Shorts", live: "Live", unknown: "ไม่ทราบ" };

const KEY = /^\d{4}-\d{2}-\d{2}$/;
const DAY_MS = 86_400_000;
const asUtc = (key) => Date.parse(`${key}T00:00:00Z`);
export const isDayKey = (v) => typeof v === "string" && KEY.test(v) && !Number.isNaN(asUtc(v)) && new Date(asUtc(v)).toISOString().slice(0, 10) === v;
export const addDays = (key, n) => new Date(asUtc(key) + n * DAY_MS).toISOString().slice(0, 10);
/** Inclusive day count of [start, end]. */
export const spanDays = (start, end) => Math.round((asUtc(end) - asUtc(start)) / DAY_MS) + 1;

/** Same day `n` months earlier/later (clamped to the month's length). */
export function addMonths(key, n) {
  const [y, m, d] = key.split("-").map(Number);
  const first = new Date(Date.UTC(y, m - 1 + n, 1));
  const last = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0)).getUTCDate();
  first.setUTCDate(Math.min(d, last));
  return first.toISOString().slice(0, 10);
}

const first = (v) => (Array.isArray(v) ? v[0] : v);
const oneOf = (v, list, fallback) => (list.some((x) => x.key === v) ? v : fallback);

function presetStart(period, latest) {
  switch (period) {
    case "7d":
      return addDays(latest, -6);
    case "3m":
      return addDays(addMonths(latest, -3), 1);
    case "month":
      return `${latest.slice(0, 7)}-01`;
    case "year":
      return `${latest.slice(0, 4)}-01-01`;
    default:
      return addDays(latest, -27); // 28d
  }
}

/**
 * The selected range + the previous period.
 * @param {{ period?: string, from?: string, to?: string }} q
 * @param {{ latestKey: string, firstKey?: string | null }} data
 */
export function resolveRange(q, { latestKey, firstKey = null }) {
  let period = oneOf(q.period, PERIODS, DEFAULT_PERIOD);
  let start;
  let end = latestKey;
  if (period === "custom") {
    if (isDayKey(q.from) && isDayKey(q.to)) {
      [start, end] = q.from <= q.to ? [q.from, q.to] : [q.to, q.from];
      if (end > latestKey) end = latestKey;
      if (firstKey && start < firstKey) start = firstKey;
      if (start > end) start = end; // the whole range was after the latest data day
    } else period = DEFAULT_PERIOD;
  }
  if (period !== "custom") start = presetStart(period, latestKey);
  const days = spanDays(start, end);
  return { period, start, end, days, prevStart: addDays(start, -days), prevEnd: addDays(start, -1) };
}

/** Everything the page reads from its URL. */
export function parseReportParams(sp, data) {
  const q = { period: first(sp?.period), from: first(sp?.from), to: first(sp?.to) };
  return {
    ...resolveRange(q, data),
    type: oneOf(first(sp?.type), REPORT_TYPES, "all"),
    top: oneOf(first(sp?.top), TOP_MODES, "gained"),
    compare: first(sp?.compare) !== "off",
  };
}

/** The URL query for `p` with `patch` applied; default values are left out. */
export function reportQuery(p, patch = {}) {
  const n = { period: p.period, from: p.start, to: p.end, type: p.type, top: p.top, compare: p.compare !== false, ...patch };
  // Round 78: always ?platform=youtube — a bare /reports is the Reports hub.
  const qs = new URLSearchParams({ platform: "youtube" });
  if (n.period !== DEFAULT_PERIOD) qs.set("period", n.period);
  if (n.period === "custom") {
    qs.set("from", n.from);
    qs.set("to", n.to);
  }
  if (n.type !== "all") qs.set("type", n.type);
  if (n.top !== "gained") qs.set("top", n.top);
  if (n.compare === false) qs.set("compare", "off");
  const s = qs.toString();
  return s ? `?${s}` : "?";
}

/** Δ% vs the previous period; null when the previous value is 0 / missing ("–"). */
export function deltaPct(cur, prev) {
  const c = Number(cur) || 0;
  const p = Number(prev) || 0;
  if (!p) return null;
  return ((c - p) / Math.abs(p)) * 100;
}

/** "+12.3%" · "−4.0%" · "0.0%" · "–". */
export function formatDelta(pct) {
  if (pct == null || !Number.isFinite(pct)) return "–";
  const r = Math.round(pct * 10) / 10;
  return `${r > 0 ? "+" : r < 0 ? "−" : ""}${Math.abs(r).toFixed(1)}%`;
}

const monthShort = new Intl.DateTimeFormat("th-TH-u-ca-gregory", { month: "short", timeZone: "UTC" });
const dayNum = (key) => Number(key.slice(8, 10));
const md = (key) => `${dayNum(key)} ${monthShort.format(new Date(asUtc(key)))}`;

/** "30 พ.ย. 2026" */
export const dayLabelFull = (key) => `${md(key)} ${keyYear(key)}`;
/** "30 พ.ย." */
export const dayLabelShort = md;

/** "1 – 28 พ.ย. 2026" · "28 ต.ค. – 3 พ.ย. 2026" · "28 ธ.ค. 2026 – 3 ม.ค. 2027" · "30 พ.ย. 2026". */
export function rangeLabel(start, end) {
  if (start === end) return dayLabelFull(end);
  if (start.slice(0, 4) !== end.slice(0, 4)) return `${dayLabelFull(start)} – ${dayLabelFull(end)}`;
  if (start.slice(0, 7) !== end.slice(0, 7)) return `${md(start)} – ${dayLabelFull(end)}`;
  return `${dayNum(start)} – ${dayLabelFull(end)}`;
}

/**
 * The UTC instant a Pacific day starts (for comparing publishedAt with a range).
 * Pacific is UTC−7 or UTC−8; the right one is the offset whose instant falls on
 * `key` in Pacific while the millisecond before does not.
 */
const pacificKey = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Los_Angeles", year: "numeric", month: "2-digit", day: "2-digit" });
export function pacificDayStart(key) {
  for (const h of [7, 8]) {
    const t = asUtc(key) + h * 3_600_000;
    if (pacificKey.format(new Date(t)) === key && pacificKey.format(new Date(t - 1)) !== key) return new Date(t);
  }
  return new Date(asUtc(key) + 8 * 3_600_000);
}
/** [start, end) instants of the Pacific days start..end. */
export const pacificBounds = (start, end) => ({ from: pacificDayStart(start), to: pacificDayStart(addDays(end, 1)) });
