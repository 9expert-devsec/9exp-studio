// Shared bits of the Studio reports (round 79; rounds 78–80 reports) — pure.
//   filterMenus   the shell's filter dropdowns from { key, label, allLabel, list }
//   STAGE_COLOR   the 5 status-group colours as CSS colours (bars, stacked charts)
//   hours / signedHours   minutes → "12.5" hours text
//   lastWeeks     the N Monday weeks ending with the week of a day

import { reportUrl } from "./period.js";
import { addDays, weekStart } from "../tasks/allTasksFilters.js";

const ID = /^[a-f0-9]{24}$/;
const one = (v) => (Array.isArray(v) ? v[0] : v);

/** A URL id param (or one of `extra` literal values) — else "". */
export function idParam(sp, key, extra = []) {
  const v = String(one(sp?.[key]) ?? "");
  return ID.test(v) || extra.includes(v) ? v : "";
}
/** A URL param that must be one of `allowed` — else "". */
export function oneOfParam(sp, key, allowed) {
  const v = String(one(sp?.[key]) ?? "");
  return allowed.includes(v) ? v : "";
}

/**
 * The shell's filter dropdowns (FilterMenu props). `defs`: [{ key, label, allLabel,
 * list: [{ value, label }] }]; the current values are in `filters`.
 */
export function filterMenus(base, p, filters, defs) {
  return defs.map((d) => {
    const cur = filters[d.key] ?? "";
    const on = d.list.find((o) => o.value === cur);
    return {
      key: d.key,
      label: on ? on.label : d.label,
      active: !!cur,
      options: [
        { label: d.allLabel, href: reportUrl(base, p, { ...filters, [d.key]: "" }), on: !cur },
        ...d.list.map((o) => ({ label: o.label, href: reportUrl(base, p, { ...filters, [d.key]: o.value }), on: cur === o.value })),
      ],
    };
  });
}

/** Status-group (stage) colours, the same as the TASK_STAGES dots. */
export const STAGE_COLOR = {
  not_started: "var(--color-fg-muted)",
  doing: "var(--color-brand-500)",
  waiting: "var(--color-info)",
  fix: "var(--color-warning)",
  done: "var(--color-success)",
};

/** Minutes → hours, one decimal at most (12, 12.5). */
export const hoursOf = (minutes) => Math.round(((Number(minutes) || 0) / 60) * 10) / 10;
export const hoursText = (minutes) => hoursOf(minutes).toLocaleString("en-US");
/** "+16" · "−4" · "0" (hours). */
export function signedHours(minutes) {
  const h = hoursOf(minutes);
  return `${h > 0 ? "+" : h < 0 ? "−" : ""}${Math.abs(h).toLocaleString("en-US")}`;
}

/** The `n` Monday weeks ending with the week holding `endKey`: [{ index, start, end }]. */
export function lastWeeks(endKey, n = 8) {
  const last = weekStart(endKey);
  return Array.from({ length: n }, (_, i) => {
    const start = addDays(last, -7 * (n - 1 - i));
    return { index: i + 1, start, end: addDays(start, 6) };
  });
}

/** Average of numbers (null when empty), one decimal. */
export const avg1 = (list) => (list.length ? Math.round((list.reduce((a, b) => a + b, 0) / list.length) * 10) / 10 : null);
