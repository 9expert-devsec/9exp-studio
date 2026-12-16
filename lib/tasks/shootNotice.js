// Shoot notice (round LINE-05) — pure rules (no DB): which Production shoot sessions are
// due a notice now, and how their day reads. Shared by the hourly job
// (lib/line/scheduled.js), the in-app text (lib/notifications/rules.js) and the tests.
//
// A session is due from 24 h before its start until it starts. Its marker lives on the
// TASK, outside details (a save rewrites the session rows):
//   task.shootNotices[<session _id>] = { startAt, claimId, claimedAt }
// The marker only counts for the start it was made for: a moved session is due again.

import { MONTHS_EN, keyParts } from "../projects/format.js";
import { addDays, bkkDayKey } from "./allTasksFilters.js";
import { isArchived } from "../archive/scope.js";
import { sessionsFromDetails } from "./shootSessions.js";
import { statusKeysForStages } from "./types.js";

export const NOTICE_WINDOW_MS = 24 * 3_600_000;

/** Production statuses that may still shoot: not finished, not cancelled. */
export const SHOOT_OPEN_STATUSES = statusKeysForStages(["not_started", "doing", "waiting", "fix"]).find((x) => x.type === "production").statuses;

/** The instant a session starts (its date and time are Bangkok wall time, UTC+7 all year). */
export const sessionStart = (session) => new Date(`${session.date}T${session.startTime}:00+07:00`);

/** Was this session already notified for the start it has NOW? */
export function isNotified(task, session) {
  const at = task?.shootNotices?.[session._id]?.startAt;
  return !!at && new Date(at).getTime() === sessionStart(session).getTime();
}

/** The task's sessions starting in (now, now + 24 h], notified or not; [] for a closed / archive task. */
export function sessionsInWindow(task, now) {
  if (task?.type !== "production" || isArchived(task) || !SHOOT_OPEN_STATUSES.includes(task.status)) return [];
  const from = new Date(now).getTime();
  return sessionsFromDetails(task.details).filter((s) => {
    const at = sessionStart(s).getTime();
    return at > from && at <= from + NOTICE_WINDOW_MS;
  });
}

/** The sessions to notify now. */
export const dueSessions = (task, now) => sessionsInWindow(task, now).filter((s) => !isNotified(task, s));

/** The Bangkok days a 24 h window can touch, for the query. */
export const windowDays = (now) => [bkkDayKey(now), addDays(bkkDayKey(now), 1)];

/** "วันนี้" / "พรุ่งนี้" by Bangkok calendar date; "" for any other day. */
export function shootDayLabel(dateKey, todayKey) {
  if (dateKey === todayKey) return "วันนี้";
  return dateKey === addDays(todayKey, 1) ? "พรุ่งนี้" : "";
}

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const weekday = (dateKey) => new Date(`${dateKey}T00:00:00Z`).getUTCDay();

/** "2026-12-21" → "Mon 21 Dec"; "" when not a day key. */
export function shootDateLabel(dateKey) {
  const p = keyParts(dateKey);
  return p?.d ? `${WEEKDAYS[weekday(dateKey)]} ${p.d} ${MONTHS_EN[p.m - 1]}` : "";
}

/** Monday–Friday? */
export const isWeekday = (dateKey) => ![0, 6].includes(weekday(dateKey));
