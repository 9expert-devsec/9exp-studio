// Notifications (round 83) — pure rules shared by the server (lib/notifications/*)
// and the bell / page (components/notifications/*).
// The daily job (เลยกำหนด · cleanup) runs at 08:30 Asia/Bangkok: vercel.json "30 1 * * *" UTC.
//   isTodo               "ต้องทำ" = unread OR not done
//   keys                 the dedupe key per type (models/Notification.js)
//   text                 the sentence parts ({ text, bold }) per type
//   time / day labels    "5 นาทีที่แล้ว" · "3 ชม.ที่แล้ว" · "เมื่อวาน 14:20" · "2 Dec 14:20";
//                        day groups "วันนี้" · "เมื่อวาน" · "2 Dec" (English month, ค.ศ.)

import { bangkokParts, dayMonth } from "../projects/format.js";
import { shootDateLabel, shootDayLabel } from "../tasks/shootNotice.js";

export const KEEP_DAYS = 90;
export const PAGE_SIZE = 20;
export const BADGE_MAX = 99;

export const TABS = [
  { key: "todo", label: "ต้องทำ" },
  { key: "all", label: "ทั้งหมด" },
];
export const EMPTY_TEXT = { todo: "ไม่มีงานที่ต้องทำ", all: "ยังไม่มีการแจ้งเตือน" };

/** "ต้องทำ" = unread OR its action is not done yet. */
export const isTodo = (n) => !n.readAt || !n.doneAt;
/** The Mongo filter for a recipient's "ต้องทำ". */
export const todoFilter = (recipient) => ({ recipient, $or: [{ readAt: null }, { doneAt: null }] });

/** Dedupe keys. State types end in ":open" (dropped when done → can happen again). */
export const notificationKey = {
  review_request: (task, user, cycle, section) => `review_request:${task}:${user}:${cycle}:${section}`,
  review_result: (task, user, cycle, section) => `review_result:${task}:${user}:${cycle}:${section}`,
  shoot_tomorrow: (task, user, sessionId, date) => `shoot_tomorrow:${task}:${user}:${sessionId}:${date}`,
  assigned: (task, user) => `assigned:${task}:${user}:open`,
  assets_ready: (task, user) => `assets_ready:${task}:${user}:open`,
  overdue: (task, user) => `overdue:${task}:${user}:open`,
};
/** Types whose key is dropped when done (a new one may be raised later). */
export const STATE_TYPES = ["assigned", "assets_ready", "overdue", "shoot_tomorrow"]; // shoot: a moved session is raised again

/** Badge text: "" at 0, "99+" above 99. */
export const badgeText = (n) => (!n ? "" : n > BADGE_MAX ? `${BADGE_MAX}+` : String(n));

/** Days late: Bangkok day of `dueKey` → `todayKey` (≥ 1 while overdue). */
export const daysLate = (dueKey, todayKey) => Math.max(1, Math.round((Date.parse(`${todayKey}T00:00:00Z`) - Date.parse(`${dueKey}T00:00:00Z`)) / 86_400_000));

/**
 * The sentence as parts [{ text, bold }]. `n` = { type, payload, actorName, title }.
 */
export function textParts(n, todayKey) {
  const p = n.payload ?? {};
  const t = { text: n.title, bold: true };
  switch (n.type) {
    case "review_request":
      return [{ text: `${n.actorName} ส่งงาน ` }, t, { text: ` ให้คุณตรวจ (${p.kindLabel ?? "Review"})` }];
    case "assigned":
      return [{ text: `${n.actorName} มอบหมายงาน ` }, t, { text: ` ให้คุณ${p.dueLabel ? ` · Due ${p.dueLabel}` : ""}` }];
    case "assets_ready":
      return [{ text: "ชิ้นงานครบแล้ว — " }, t, { text: " พร้อมเผยแพร่" }];
    case "shoot_tomorrow":
      // "วันนี้" / "พรุ่งนี้" as of the day it is READ; no word once the day has passed.
      return [
        { text: `นัดถ่าย${shootDayLabel(p.date, todayKey)} ${shootDateLabel(p.date)} ${p.time ?? ""}${p.locations ? ` · ${p.locations}` : ""} — ` },
        t,
        ...(p.projectName ? [{ text: ` · ${p.projectName}` }] : []),
      ];
    case "overdue":
      return [{ text: `เลยกำหนด ${daysLate(p.dueKey, todayKey)} วัน — ` }, t];
    case "review_result":
      return [{ text: "ผลรีวิว: " }, { text: p.verdict === "pass" ? "ผ่าน" : "ไม่ผ่าน", bold: true }, { text: ` — ${n.title}${n.actorName ? ` (${n.actorName})` : ""}` }];
    default:
      return [t];
  }
}

const bkkKey = (d) => {
  const p = bangkokParts(d);
  return `${p.y}-${String(p.m).padStart(2, "0")}-${String(p.d).padStart(2, "0")}`;
};
const prevKey = (key) => new Date(Date.parse(`${key}T00:00:00Z`) - 86_400_000).toISOString().slice(0, 10);

/** Day group label for a timestamp: "วันนี้" · "เมื่อวาน" · "2 Dec" (· 2025 when another year). */
export function dayGroup(at, now = new Date()) {
  const k = bkkKey(at);
  const today = bkkKey(now);
  if (k === today) return { key: k, label: "วันนี้" };
  if (k === prevKey(today)) return { key: k, label: "เมื่อวาน" };
  const p = bangkokParts(at);
  return { key: k, label: dayMonth(p, k.slice(0, 4) !== today.slice(0, 4)) };
}

/**
 * The item's time: เลยกำหนด / นัดถ่าย show the job's time ("08:30"); otherwise
 * "<n> นาทีที่แล้ว" (< 1 h) · "<n> ชม.ที่แล้ว" (today) · "เมื่อวาน HH:mm" · "2 Dec HH:mm".
 */
export function timeLabel(n, now = new Date()) {
  const at = new Date(n.createdAt);
  const p = bangkokParts(at);
  const hhmm = `${p.hh}:${p.mm}`;
  if (n.type === "shoot_tomorrow" || n.type === "overdue") return hhmm;
  const mins = Math.floor((now.getTime() - at.getTime()) / 60_000);
  const g = dayGroup(at, now);
  if (mins < 60) return `${Math.max(1, mins)} นาทีที่แล้ว`;
  if (g.label === "วันนี้") return `${Math.floor(mins / 60)} ชม.ที่แล้ว`;
  if (g.label === "เมื่อวาน") return `เมื่อวาน ${hhmm}`;
  return `${g.label} ${hhmm}`;
}
