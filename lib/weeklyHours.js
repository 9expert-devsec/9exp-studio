// Weekly working hours per account (round 80, Team Management → Accounts) — pure.
// Integer 1–80, default 40. Accounts saved before round 80 have no value and READ
// as 40 (no migration). Used by the Team Workload report (lib/reports/workload.js)
// to turn planned hours into a load %.

export const WEEKLY_HOURS_DEFAULT = 40;
export const WEEKLY_HOURS_MIN = 1;
export const WEEKLY_HOURS_MAX = 80;
export const WEEKLY_HOURS_ERROR = `ชั่วโมงทำงานต่อสัปดาห์ต้องเป็นจำนวนเต็ม ${WEEKLY_HOURS_MIN}–${WEEKLY_HOURS_MAX}`;

/** A stored value (or none) → the hours to use. */
export const weeklyHoursOf = (user) => {
  const n = Number(user?.weeklyHours);
  return Number.isInteger(n) && n >= WEEKLY_HOURS_MIN && n <= WEEKLY_HOURS_MAX ? n : WEEKLY_HOURS_DEFAULT;
};

/** Posted text → { value } (blank = the default) or { error }. */
export function parseWeeklyHours(raw) {
  const s = String(raw ?? "").trim();
  if (!s) return { value: WEEKLY_HOURS_DEFAULT };
  if (!/^\d+$/.test(s)) return { error: WEEKLY_HOURS_ERROR };
  const n = Number(s);
  return n >= WEEKLY_HOURS_MIN && n <= WEEKLY_HOURS_MAX ? { value: n } : { error: WEEKLY_HOURS_ERROR };
}
