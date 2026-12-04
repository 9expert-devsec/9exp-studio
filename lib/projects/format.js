// Project date display. Dates are date-only (UTC midnight), so format in UTC.
//
// Round 78 (owner ruling, replaces round 64.1's พ.ศ.): every year shown in Studio
// is ค.ศ., always 4 digits; display only, stored dates are unchanged. THE shared
// helpers are displayYear / yearParts / formatWithYear / keyYear below: every
// formatter in Studio is GREGORIAN (en-*, or th-TH-u-ca-gregory — a bare "th-TH"
// defaults to the Buddhist calendar) and its year part goes through them, so the
// output never depends on a runtime's default Thai calendar. Month-name language
// per screen is unchanged (Thai short months where Thai is used, English where
// English is used); times stay 24-hour; short dates without a year stay so.

/** The year shown for a ค.ศ. year (number or "2026") → 2026. */
export const displayYear = (ceYear) => Number(ceYear);
/** A calendar key "YYYY-MM-DD" / "YYYY-MM" → its shown year. */
export const keyYear = (key) => displayYear(String(key ?? "").slice(0, 4));
const yearText = (ce) => String(displayYear(ce));

/**
 * A gregorian formatter's parts as an object, the year through displayYear.
 * The formatter must print the full year (year: "numeric").
 */
export function yearParts(fmt, value) {
  const out = {};
  for (const x of fmt.formatToParts(new Date(value))) out[x.type] = x.type === "year" ? yearText(x.value) : x.value;
  return out;
}

/** A gregorian formatter's full string, the year through displayYear. */
export function formatWithYear(fmt, value) {
  return fmt
    .formatToParts(new Date(value))
    .map((x) => (x.type === "year" ? yearText(x.value) : x.value))
    .join("");
}

// ── Round 81 (owner ruling): EVERY month name in Studio is an English abbreviation
// from this FIXED table (never Intl month text: en-GB prints "Sept", th-TH prints
// Thai). Patterns: "4 Dec 2026" · "24 Nov" (no year where a screen omits it) ·
// "4 Dec 2026 · 03:11" (with time, 24 h) · ranges "4 Nov – 1 Dec 2026", across
// years "28 Dec 2026 – 3 Jan 2027" · month-only "Nov 2026" ("Nov 26" when tight).
// Thai words around them (สัปดาห์, วันนี้, the Thai weekday abbreviations) stay.
export const MONTHS_EN = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
/** Month number 1–12 → "Nov". */
export const monthEn = (m) => MONTHS_EN[Number(m) - 1] ?? "";

// Numeric parts only (no month text from Intl): Bangkok wall time / UTC calendar date.
const bkkNum = new Intl.DateTimeFormat("en-US", { year: "numeric", month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZone: "Asia/Bangkok" });
const partsOf = (fmt, value) => {
  const o = {};
  for (const x of fmt.formatToParts(new Date(value))) o[x.type] = x.value;
  return { y: displayYear(o.year), m: Number(o.month), d: Number(o.day), hh: o.hour === "24" ? "00" : o.hour, mm: o.minute };
};
/** A timestamp's Bangkok parts { y, m, d, hh, mm }. */
export const bangkokParts = (value) => partsOf(bkkNum, value);
/** A date-only value (UTC midnight) → { y, m, d }. */
const utcParts = (value) => {
  const t = new Date(value);
  return { y: displayYear(t.getUTCFullYear()), m: t.getUTCMonth() + 1, d: t.getUTCDate() };
};
/** "YYYY-MM-DD" (or "YYYY-MM") → { y, m, d } (d = 0 for a month key), or null. */
export const keyParts = (key) => {
  const m = /^(\d{4})-(\d{2})(?:-(\d{2}))?$/.exec(String(key ?? ""));
  return m ? { y: displayYear(m[1]), m: Number(m[2]), d: Number(m[3] ?? 0) } : null;
};

/** { d, m, y } → "4 Dec" / "4 Dec 2026". */
export const dayMonth = (p, withYear = false) => `${p.d} ${monthEn(p.m)}${withYear ? ` ${p.y}` : ""}`;
/** A day key → "4 Dec" (+ " 2026" with year), "" when invalid. */
export const dayKeyLabel = (key, { year = false } = {}) => {
  const p = keyParts(key);
  return p ? dayMonth(p, year) : "";
};
/** A month / day key → "Nov 2026" · `short`: "Nov 26". */
export const monthKeyLabel = (key, { short = false } = {}) => {
  const p = keyParts(key);
  return p ? `${monthEn(p.m)} ${short ? String(p.y % 100).padStart(2, "0") : p.y}` : "";
};
/**
 * Two { d, m, y } → the range text: "1 – 30 Jun 2026" (same month) ·
 * "4 Nov – 1 Dec 2026" (same year) · "28 Dec 2026 – 3 Jan 2027" · one day "4 Dec 2026".
 */
export function rangeText(a, b) {
  if (a.y !== b.y) return `${dayMonth(a, true)} – ${dayMonth(b, true)}`;
  if (a.m !== b.m) return `${dayMonth(a)} – ${dayMonth(b, true)}`;
  if (a.d !== b.d) return `${a.d} – ${dayMonth(b, true)}`;
  return dayMonth(b, true);
}
/** Two day keys → rangeText. */
export const rangeKeyLabel = (start, end) => rangeText(keyParts(start), keyParts(end));

/** Project date (date-only) → "1 Jun 2026", or "—" when missing. */
export function formatProjectDate(value) {
  return value ? dayMonth(utcParts(value), true) : "—";
}

/** "12 Jun" (task due dates, date-only). */
export function formatShortDate(value) {
  return value ? dayMonth(utcParts(value)) : "";
}

/**
 * THE project date label (header, table, Project info). Both dates are optional:
 *   both  → "1 – 30 Jun 2026" · "1 Jun – 15 Jul 2026" · "1 Dec 2026 – 5 Jan 2027"
 *   start → "From 1 Jun 2026"
 *   end   → "Until 30 Jun 2026"
 *   none  → "" (header hides the date; table/info rows show "—")
 */
export function projectDateLabel({ startDate, endDate }) {
  if (startDate && endDate) return rangeText(utcParts(startDate), utcParts(endDate));
  if (startDate) return `From ${formatProjectDate(startDate)}`;
  if (endDate) return `Until ${formatProjectDate(endDate)}`;
  return "";
}

/** Timestamp → "15 Jun 2026 · 14:20" (Asia/Bangkok, 24h), or "—". */
export function formatUpdatedAt(value) {
  if (!value) return "—";
  const p = bangkokParts(value);
  return `${dayMonth(p, true)} · ${p.hh}:${p.mm}`;
}

/** Datetime → "12 Jun 2026 · 14:00" (Asia/Bangkok, 24h), or "" when missing. */
export function formatTaskDateTime(value) {
  if (!value) return "";
  const p = bangkokParts(value);
  return `${dayMonth(p, true)} · ${p.hh}:${p.mm}`;
}

/** Datetime → "28 Nov 2026 · 11:00" (Bangkok), or "". Review cards (round 46). */
export function formatThaiDateTime(value) {
  if (!value) return "";
  const p = bangkokParts(value);
  return `${dayMonth(p, true)} · ${p.hh}:${p.mm}`;
}

// Date-only labels for a calendar day "YYYY-MM-DD" (round 47 Work Plan). The
// weekday comes from a FIXED Thai table ("อ.", "พฤ."; round 47.1) and stays Thai.
const THAI_WEEKDAY = ["อา.", "จ.", "อ.", "พ.", "พฤ.", "ศ.", "ส."];

/** "2026-11-18" → "พ. 18 Nov" (weekday), "18 Nov" (weekday: false), "+ 2026" with year. "" when invalid. */
export function formatThaiDay(dateStr, { weekday = true, year = false } = {}) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(dateStr ?? ""));
  if (!m) return "";
  const dow = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3], 12)).getUTCDay();
  return [weekday ? THAI_WEEKDAY[dow] : "", dayKeyLabel(dateStr, { year })].filter(Boolean).join(" ");
}

/** Datetime → "24 Nov · 09:00" (Bangkok, no year), or "". Status cards (round 48). */
export function formatThaiDayTime(value) {
  if (!value) return "";
  const p = bangkokParts(value);
  return `${dayMonth(p)} · ${p.hh}:${p.mm}`;
}

const relative = new Intl.RelativeTimeFormat("en", { numeric: "auto" });

/** Datetime → "10 minutes ago", "yesterday", "3 days ago" (vs `now`), or "". */
export function relativeTimeLabel(value, now = Date.now()) {
  if (!value) return "";
  const secs = Math.round((new Date(value).getTime() - now) / 1000);
  const steps = [
    [60, "second", 1],
    [3600, "minute", 60],
    [86400, "hour", 3600],
    [86400 * 30, "day", 86400],
    [86400 * 365, "month", 86400 * 30],
    [Infinity, "year", 86400 * 365],
  ];
  for (const [limit, unit, div] of steps) {
    if (Math.abs(secs) < limit) return relative.format(Math.round(secs / div), unit);
  }
  return "";
}

/** Brief URL →"docs.google.com/document/d/…" (hostname + path, no trailing "/"). */
export function briefLabel(url) {
  try {
    const u = new URL(url);
    return `${u.hostname}${u.pathname.replace(/\/+$/, "")}`;
  } catch {
    return url;
  }
}

/** Every project is a Campaign (legacy "ongoing" documents included). */
export const PROJECT_TYPE_LABEL = "Campaign";

/** Content sequence number → "01", "02", … */
export const contentNumberLabel = (n) => String(n).padStart(2, "0");

/** A task's ID chip: its Folder ID, else "TASK 03" (Task Detail, All Tasks). */
export const taskIdLabel = (task) => task.folderId || `TASK ${contentNumberLabel(task.number)}`;
