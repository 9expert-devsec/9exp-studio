// Project date display. Dates are date-only (UTC midnight), so format in UTC.
//
// Round 64.1 — every year shown in Studio is พ.ศ. (ค.ศ. + 543); display only,
// stored dates are unchanged. THE shared helpers are buddhistYear /
// buddhistParts / formatBuddhist / keyBuddhistYear below: every formatter in
// this file is GREGORIAN (en-*, or th-TH-u-ca-gregory) and its year part goes
// through them, so the output never depends on a runtime's default Thai
// calendar. Formats are otherwise unchanged (Thai short month, 24-hour time,
// short dates without a year stay so).

export const BE_OFFSET = 543;
/** ค.ศ. year (number or "2026") → พ.ศ. (2569). */
export const buddhistYear = (ceYear) => Number(ceYear) + BE_OFFSET;
/** A calendar key "YYYY-MM-DD" / "YYYY-MM" → its พ.ศ. year. */
export const keyBuddhistYear = (key) => buddhistYear(String(key ?? "").slice(0, 4));
const yearText = (ce, short) => {
  const y = buddhistYear(ce);
  return short ? String(y % 100).padStart(2, "0") : String(y);
};

/**
 * A gregorian formatter's parts as an object, the year as พ.ศ. (`short`: 2
 * digits, "69"). The formatter must print the full year (year: "numeric").
 */
export function buddhistParts(fmt, value, { short = false } = {}) {
  const out = {};
  for (const x of fmt.formatToParts(new Date(value))) out[x.type] = x.type === "year" ? yearText(x.value, short) : x.value;
  return out;
}

/** A gregorian formatter's full string with the year as พ.ศ. */
export function formatBuddhist(fmt, value, { short = false } = {}) {
  return fmt
    .formatToParts(new Date(value))
    .map((x) => (x.type === "year" ? yearText(x.value, short) : x.value))
    .join("");
}

const md = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
const mdy = new Intl.DateTimeFormat("en-US", {
  month: "short",
  day: "numeric",
  year: "numeric",
  timeZone: "UTC",
});

const yearOf = (d) => new Date(d).getUTCFullYear();

/** "Jun 1, 2569" (พ.ศ.), or "—" when missing. */
export function formatProjectDate(value) {
  return value ? formatBuddhist(mdy, value) : "—";
}

/** "Jun 12" (task due dates). */
export function formatShortDate(value) {
  return value ? md.format(new Date(value)) : "";
}

/**
 * THE project date label (header, table, Project info). Both dates are optional:
 *   both  → "Jun 1 – Jun 30, 2026" ("Dec 1, 2026 – Jan 5, 2027" across years)
 *   start → "From Jun 1, 2026"
 *   end   → "Until Jun 30, 2026"
 *   none  → "" (header hides the date; table/info rows show "—")
 */
export function projectDateLabel({ startDate, endDate }) {
  if (startDate && endDate) {
    if (yearOf(startDate) === yearOf(endDate)) return `${md.format(new Date(startDate))} – ${formatProjectDate(endDate)}`;
    return `${formatProjectDate(startDate)} – ${formatProjectDate(endDate)}`;
  }
  if (startDate) return `From ${formatProjectDate(startDate)}`;
  if (endDate) return `Until ${formatProjectDate(endDate)}`;
  return "";
}

const bkk = new Intl.DateTimeFormat("en-US", {
  month: "long",
  day: "numeric",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
  timeZone: "Asia/Bangkok",
});

/** Timestamp → "June 15, 2569 14:20" (Asia/Bangkok, 24h, พ.ศ.), or "—". */
export function formatUpdatedAt(value) {
  if (!value) return "—";
  const p = buddhistParts(bkk, value);
  return `${p.month} ${p.day}, ${p.year} ${p.hour}:${p.minute}`;
}

const bkkShort = new Intl.DateTimeFormat("en-US", {
  month: "short",
  day: "numeric",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
  timeZone: "Asia/Bangkok",
});

/** Datetime → "Jun 12, 2569 · 14:00" (Asia/Bangkok, 24h, พ.ศ.), or "" when missing. */
export function formatTaskDateTime(value) {
  if (!value) return "";
  const p = buddhistParts(bkkShort, value);
  return `${p.month} ${p.day}, ${p.year} · ${p.hour}:${p.minute}`;
}

const thaiShort = new Intl.DateTimeFormat("th-TH-u-ca-gregory", {
  day: "numeric",
  month: "short",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
  timeZone: "Asia/Bangkok",
});

/** Datetime → "28 พ.ย. 69 11:00" (Bangkok, Buddhist year), or "". Review cards (round 46). */
export function formatThaiDateTime(value) {
  if (!value) return "";
  const p = buddhistParts(thaiShort, value, { short: true });
  return `${p.day} ${p.month} ${p.year} ${p.hour}:${p.minute}`;
}

// Date-only Thai labels for a calendar day "YYYY-MM-DD" (round 47 Work Plan): the
// same th-TH (Buddhist year, 2 digits) as formatThaiDateTime. The day is read at
// UTC noon and printed in UTC, so it never shifts across a time zone.
// Round 47.1: the weekday comes from a FIXED table ("อ.", "พฤ.") — browsers' own
// th-TH data may print full names ("อังคาร") for weekday "short".
const thaiDayParts = new Intl.DateTimeFormat("th-TH-u-ca-gregory", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
const THAI_WEEKDAY = ["อา.", "จ.", "อ.", "พ.", "พฤ.", "ศ.", "ส."];

/** "2026-11-18" → "พ. 18 พ.ย." (weekday), "18 พ.ย." (weekday: false), "+ 69" with year. "" when invalid. */
export function formatThaiDay(dateStr, { weekday = true, year = false } = {}) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(dateStr ?? ""));
  if (!m) return "";
  const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3], 12));
  const p = buddhistParts(thaiDayParts, d, { short: true });
  return [weekday ? THAI_WEEKDAY[d.getUTCDay()] : "", `${p.day} ${p.month}`, year ? p.year : ""].filter(Boolean).join(" ");
}

const thaiDayTime = new Intl.DateTimeFormat("th-TH", {
  day: "numeric",
  month: "short",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
  timeZone: "Asia/Bangkok",
});

/** Datetime → "24 พ.ย. 09:00" (Bangkok, no year), or "". Status cards (round 48). */
export function formatThaiDayTime(value) {
  if (!value) return "";
  const p = Object.fromEntries(thaiDayTime.formatToParts(new Date(value)).map((x) => [x.type, x.value]));
  return `${p.day} ${p.month} ${p.hour}:${p.minute}`;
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
