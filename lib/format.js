// Small display helpers shared by the shell and account page.

import { bangkokParts, dayMonth } from "./projects/format.js";

const TZ = "Asia/Bangkok";

export function initialsOf(name = "") {
  const parts = String(name).trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  const first = Array.from(parts[0])[0] ?? "";
  const second = parts.length > 1 ? (Array.from(parts[parts.length - 1])[0] ?? "") : "";
  return (first + second).toUpperCase();
}

/** "15 Jun 2026 · 14:20" (Bangkok; English month, ค.ศ. — rounds 78 / 81), or "—". */
export function formatDateTime(value) {
  if (!value) return "—";
  const p = bangkokParts(value);
  return `${dayMonth(p, true)} · ${p.hh}:${p.mm}`;
}

/** "16 Dec 10:42" (Bangkok, 24-hour; + the year when it isn't this year), or "—". */
export function formatDayTime(value, now = new Date()) {
  if (!value) return "—";
  const p = bangkokParts(value);
  return `${dayMonth(p, p.y !== bangkokParts(now).y)} ${p.hh}:${p.mm}`;
}

/** "15 Jun 2026" (Bangkok), or "—". */
export function formatDate(value) {
  if (!value) return "—";
  return dayMonth(bangkokParts(value), true);
}

export function greetingFor(date = new Date()) {
  const hour = Number(
    new Intl.DateTimeFormat("en-US", { hour: "numeric", hourCycle: "h23", timeZone: TZ }).format(
      date
    )
  );
  if (hour < 12) return "Good morning";
  if (hour < 18) return "Good afternoon";
  return "Good evening";
}
