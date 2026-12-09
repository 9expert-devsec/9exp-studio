// Work Plan OT (overtime) — round 85. Pure (no DB, no React, no imports) so the
// Work Plan tab, the Reports and `node --test` share ONE rule set.
//
//   Saturday / Sunday   every minute is OT
//   Monday – Friday     minutes from 18:00 onward are OT
//   Asia/Bangkok calendar days ("YYYY-MM-DD", "HH:mm"); a range that crosses
//   midnight is split by day first, then each day gets its own rule.
//   Public holidays: not handled (yet).
//
// Hours-only entries (mode "hours": a duration, no start / end): a weekend day →
// all OT; a weekday → normal, flagged `untimed` (the OT part can't be known).

export const OT_FROM = "18:00";
const OT_FROM_MIN = 18 * 60;
const DAY_MIN = 24 * 60;
const DATE = /^(\d{4})-(\d{2})-(\d{2})$/;

const hhmm = (s) => {
  if (s === "24:00") return DAY_MIN;
  const m = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(String(s ?? ""));
  return m ? +m[1] * 60 + +m[2] : null;
};
const dayMs = (date) => {
  const m = DATE.exec(String(date ?? ""));
  return m ? Date.UTC(+m[1], +m[2] - 1, +m[3]) : NaN;
};
const nextDay = (date) => new Date(dayMs(date) + 86400000).toISOString().slice(0, 10);

/** Saturday or Sunday (the calendar day itself; no time zone math needed). */
export function isWeekend(date) {
  const ms = dayMs(date);
  if (Number.isNaN(ms)) return false;
  const wd = new Date(ms).getUTCDay();
  return wd === 0 || wd === 6;
}

/**
 * OT minutes of [s, e) (minutes since 00:00) on ONE day, as intervals —
 * the 24-hour bars colour these.
 * @returns {[number, number][]}
 */
export function otIntervals(date, s, e) {
  if (!(e > s)) return [];
  if (isWeekend(date)) return [[s, e]];
  return e > OT_FROM_MIN ? [[Math.max(s, OT_FROM_MIN), e]] : [];
}

function splitDay(date, s, e) {
  const total = Math.max(0, e - s);
  const ot = otIntervals(date, s, e).reduce((t, [a, b]) => t + (b - a), 0);
  return { date, normalMinutes: total - ot, otMinutes: ot };
}

/**
 * Split a time range into normal / OT minutes. `end` at or before `start` means
 * it runs past midnight into the next day ("24:00" = the end of `date`).
 * @param {string} date "YYYY-MM-DD" (the start's day)
 * @param {string} start "HH:mm" @param {string} end "HH:mm"
 * @returns {{ normalMinutes: number, otMinutes: number, days: { date: string, normalMinutes: number, otMinutes: number }[] }}
 */
export function splitRange(date, start, end) {
  const s = hhmm(start);
  const e = hhmm(end);
  if (s == null || e == null || Number.isNaN(dayMs(date))) return { normalMinutes: 0, otMinutes: 0, days: [] };
  const days = e > s ? [splitDay(date, s, e)] : [splitDay(date, s, DAY_MIN), splitDay(nextDay(date), 0, e)].filter((d) => d.normalMinutes + d.otMinutes > 0);
  return {
    normalMinutes: days.reduce((t, d) => t + d.normalMinutes, 0),
    otMinutes: days.reduce((t, d) => t + d.otMinutes, 0),
    days,
  };
}

/**
 * One Work Plan entry (plan or log) → { normalMinutes, otMinutes, untimed }.
 * @param {{ date: string, mode: "range"|"hours", start?: string, end?: string, minutes?: number }} e
 */
export function splitEntry(e) {
  if (e?.mode === "range") {
    const r = splitRange(e.date, e.start, e.end);
    return { normalMinutes: r.normalMinutes, otMinutes: r.otMinutes, untimed: false };
  }
  const minutes = Math.max(0, e?.minutes ?? 0);
  if (isWeekend(e?.date)) return { normalMinutes: 0, otMinutes: minutes, untimed: false };
  return { normalMinutes: minutes, otMinutes: 0, untimed: true };
}

/** OT minutes of a list of entries. */
export const otMinutesOf = (entries) => (entries ?? []).reduce((t, e) => t + splitEntry(e).otMinutes, 0);

/** Does this entry have any OT (a planned-OT marker for plans)? */
export const hasOt = (e) => splitEntry(e).otMinutes > 0;
