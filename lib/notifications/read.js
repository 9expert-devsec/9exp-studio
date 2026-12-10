// Notifications (round 83) — read side. Server only; the viewer only ever sees
// their own rows (recipient = viewer).
//   counts(viewer)      { todo, all } — indexed counts only (the bell badge = todo)
//   liveMarker(viewer)  "<todo>.<all>.<latest change>" for /api/live?scope=notifications
//   listNotifications   one page of a tab, newest first (cursor = createdAt|_id),
//                       shaped for the bell / page: sentence parts, type capsule,
//                       time label, day group, targets
//   markRead / markAllRead   READ only — never done (undone items stay in ต้องทำ)
// Targets: Task Detail (/all-tasks?task=…; every signed-in user may read any task,
// round 76.1) and, for ส่งงานให้ตรวจ, the reviewer's Review Queue item.

import "server-only";
import { liveFilter } from "@/lib/archive/scope";
import mongoose from "mongoose";
import dbConnect from "@/lib/db";
import { formatThaiDay } from "@/lib/projects/format";
import { PAGE_SIZE, dayGroup, textParts, timeLabel, todoFilter } from "@/lib/notifications/rules";
import { bkkDayKey } from "@/lib/tasks/allTasksFilters";
import { getTaskType } from "@/lib/tasks/types";
import Notification from "@/models/Notification";
import Task from "@/models/Task";
import User from "@/models/User";

const idOf = (v) => (v ? String(v) : "");
const isId = (v) => /^[a-f0-9]{24}$/i.test(idOf(v));

export async function counts(viewer) {
  await dbConnect();
  const [todo, all] = await Promise.all([Notification.countDocuments(todoFilter(viewer.id)), Notification.countDocuments({ recipient: viewer.id })]);
  return { todo, all };
}

export async function liveMarker(viewer) {
  await dbConnect();
  const [c, last] = await Promise.all([counts(viewer), Notification.findOne({ recipient: viewer.id }).sort({ updatedAt: -1 }).select("updatedAt").lean()]);
  return `${c.todo}.${c.all}.${last?.updatedAt ? new Date(last.updatedAt).getTime() : 0}`;
}

/** "<ms>|<id>" → the page boundary. */
function parseCursor(raw) {
  const m = /^(\d{1,15})\|([a-f0-9]{24})$/i.exec(String(raw ?? ""));
  return m ? { at: new Date(Number(m[1])), id: new mongoose.Types.ObjectId(m[2]) } : null;
}

/** @returns {Promise<{ items: object[], next: string | null, counts: { todo: number, all: number } }>} */
export async function listNotifications(viewer, { tab = "todo", cursor = "", limit = PAGE_SIZE } = {}) {
  await dbConnect();
  const base = tab === "all" ? { recipient: viewer.id } : todoFilter(viewer.id);
  const c = parseCursor(cursor);
  const filter = c ? { $and: [base, { $or: [{ createdAt: { $lt: c.at } }, { createdAt: c.at, _id: { $lt: c.id } }] }] } : base;
  const n = Math.min(Math.max(1, limit), 50);
  const [rows, cnt] = await Promise.all([Notification.find(filter).sort({ createdAt: -1, _id: -1 }).limit(n + 1).lean(), counts(viewer)]);
  const more = rows.length > n;
  if (more) rows.length = n;

  const taskIds = [...new Set(rows.map((r) => idOf(r.task)))];
  const userIds = [...new Set(rows.flatMap((r) => [idOf(r.actor), r.payload?.reviewerId ?? ""]).filter(isId))];
  const [tasks, users] = await Promise.all([
    // Round 97: live tasks only — a row about an archive task is never shown.
    taskIds.length ? Task.find({ _id: { $in: taskIds }, ...liveFilter() }).select("title type dueAt").lean() : [],
    userIds.length ? User.find({ _id: { $in: userIds } }).select("name avatar.url").lean() : [],
  ]);
  const taskById = new Map(tasks.map((t) => [idOf(t._id), t]));
  const userById = new Map(users.map((u) => [idOf(u._id), u]));
  const now = new Date();
  const todayKey = bkkDayKey(now);

  const items = rows
    .map((r) => {
      const t = taskById.get(idOf(r.task));
      if (!t) return null; // deleted meanwhile (rows go with the task)
      const actor = userById.get(idOf(r.actor));
      const reviewer = userById.get(idOf(r.payload?.reviewerId));
      const payload = { ...r.payload, ...(r.type === "assigned" && t.dueAt ? { dueLabel: formatThaiDay(bkkDayKey(t.dueAt), { weekday: false }) } : {}) };
      const actorName = r.type === "review_result" ? (reviewer?.name ?? "") : (actor?.name ?? "ระบบ");
      return {
        id: idOf(r._id),
        type: r.type,
        parts: textParts({ type: r.type, payload, actorName, title: t.title }, todayKey),
        taskType: t.type,
        taskTypeLabel: getTaskType(t.type)?.label ?? t.type,
        actor: actor ? { name: actor.name, avatarUrl: actor.avatar?.url ?? null } : null,
        verdict: r.payload?.verdict ?? null,
        unread: !r.readAt,
        done: !!r.doneAt,
        time: timeLabel(r, now),
        day: dayGroup(r.createdAt, now),
        taskHref: `/all-tasks?task=${idOf(r.task)}`,
        reviewHref: r.type === "review_request" && r.cycle ? `/review-queue?item=${idOf(r.cycle)}.${r.payload?.section ?? ""}` : null,
      };
    })
    .filter(Boolean);
  const last = rows.at(-1);
  return { items, next: more && last ? `${new Date(last.createdAt).getTime()}|${idOf(last._id)}` : null, counts: cnt };
}

export async function markRead(viewer, id) {
  if (!isId(id)) return;
  await dbConnect();
  await Notification.updateOne({ _id: id, recipient: viewer.id, readAt: null }, { $set: { readAt: new Date() } });
}

export async function markAllRead(viewer) {
  await dbConnect();
  await Notification.updateMany({ recipient: viewer.id, readAt: null }, { $set: { readAt: new Date() } });
}
