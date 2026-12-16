// Notifications (round 83) — the ONE server module that writes them. Every call site
// is one line and every export is best effort: a failure is logged, never thrown, so
// it can't fail the user's action.
//
// Created at the event:
//   notifyAssigned(before, after, actor)    create / edit (not duplicate): every person NEWLY
//                                           on the task (assignee, Production videographers
//                                           + account presenters, Photo editor)
//   notifyReviewSubmitted(taskId, cycleNo)  each reviewer of the submission's sections
//   notifyVerdict(cycleId, section, …)      the submitter; ผ่าน is done at once
//   runDailyJob(now)                        นัดถ่ายพรุ่งนี้ · เลยกำหนด · expiry · 90-day cleanup
// Kept in step where the task changes — afterActivity(entries), called by logActivity
// (every task write logs Activity), runs syncTask on each task touched and on the
// Posts / Articles that use it as a Related Asset (Status Asset is derived, so an
// asset's change is what moves it):
//   assigned        done when the task leaves its first status, the person is no
//                   longer on it, or it is cancelled / stopped
//   review_request  done when that section has a verdict, or the cycle closed /
//                   was withdrawn, or the task stopped
//   review_result   (ไม่ผ่าน) done when a newer submission exists, or the task stopped
//   assets_ready    raised when Status Asset is พร้อม (all related assets final); done
//                   when published, stopped, or assets drop below พร้อม
//   overdue         done when final / stopped, or the Due moved to today or later
//   shoot_tomorrow  done when the session is gone / moved, or its date has passed
// Deleting a task / content / project deletes its notifications (deleteRules / here).
// No self-notification: the person who caused the event is never the recipient.

import "server-only";
import { isArchived, liveFilter } from "@/lib/archive/scope";
import mongoose from "mongoose";
import dbConnect from "@/lib/db";
import { STATE_TYPES, KEEP_DAYS, notificationKey } from "@/lib/notifications/rules";
import { ASSET_FLOW_TYPES, deriveAssetStatus } from "@/lib/tasks/assets";
import { addDays, bkkDayKey, bkkDayStart } from "@/lib/tasks/allTasksFilters";
import { presenterUserIds, taskPeopleIds } from "@/lib/tasks/production";
import { reviewSections } from "@/lib/tasks/reviews";
import { sessionsFromDetails } from "@/lib/tasks/shootSessions";
import { canonicalStatus, statusKeysForStages, statusStage, taskStatuses } from "@/lib/tasks/types";
import Notification from "@/models/Notification";
import Task from "@/models/Task";
import TaskReview from "@/models/TaskReview";

const idOf = (v) => (v ? String(v) : "");
const oid = (v) => new mongoose.Types.ObjectId(String(v));
const isId = (v) => /^[a-f0-9]{24}$/i.test(idOf(v));

async function safe(label, fn) {
  try {
    await dbConnect();
    return await fn();
  } catch (err) {
    console.error(`[notifications] ${label} failed: ${err?.name ?? "Error"} ${String(err?.message ?? "").slice(0, 200)}`);
    return null;
  }
}

/** Insert once per key (never for the actor themselves). true = a new row. */
async function raise({ type, recipient, task, actor = null, cycle = null, payload = {}, key, done = false }) {
  if (!isId(recipient) || (actor && idOf(actor) === idOf(recipient))) return false;
  if (isArchived(task)) return false; // round 97: never a notification about archive work
  try {
    const res = await Notification.updateOne(
      { key },
      {
        $setOnInsert: {
          type,
          recipient: oid(recipient),
          task: task._id,
          project: task.project ?? null,
          actor: actor ? oid(actor) : null,
          cycle: cycle ? oid(cycle) : null,
          payload,
          readAt: null,
          doneAt: done ? new Date() : null,
        },
      },
      { upsert: true }
    );
    return res.upsertedCount > 0;
  } catch (err) {
    if (err?.code === 11000) return false; // a parallel request raised it first
    throw err;
  }
}

/**
 * Mark rows done (state types drop their key so the state can be raised again).
 * When the recipient is the one who finished it (`actor`, e.g. they recorded the
 * verdict themselves in the Review Queue, or moved their own task on), it is read
 * too — they've dealt with it, so it leaves "ต้องทำ" at once.
 */
async function markDone(docs, actor = null) {
  if (!docs.length) return 0;
  const now = new Date();
  const mine = actor ? docs.filter((d) => idOf(d.recipient) === idOf(actor)).map((d) => d._id) : [];
  const state = docs.filter((d) => STATE_TYPES.includes(d.type)).map((d) => d._id);
  const other = docs.filter((d) => !STATE_TYPES.includes(d.type)).map((d) => d._id);
  const [a, b] = await Promise.all([
    state.length ? Notification.updateMany({ _id: { $in: state }, doneAt: null }, { $set: { doneAt: now }, $unset: { key: 1 } }) : null,
    other.length ? Notification.updateMany({ _id: { $in: other }, doneAt: null }, { $set: { doneAt: now } }) : null,
  ]);
  if (mine.length) await Notification.updateMany({ _id: { $in: mine }, readAt: null }, { $set: { readAt: now } });
  return (a?.modifiedCount ?? 0) + (b?.modifiedCount ?? 0);
}

// ── Events ─────────────────────────────────────────────────────────────────

/** มอบหมายงาน: everyone on `after` who was not on `before` (null = a new task). */
export function notifyAssigned(before, after, actor) {
  return safe("assigned", async () => {
    if (!after?._id) return;
    const was = new Set(before ? taskPeopleIds(before) : []);
    const added = taskPeopleIds(after).filter((id) => !was.has(id));
    for (const user of added) await raise({ type: "assigned", recipient: user, task: after, actor, key: notificationKey.assigned(idOf(after._id), user) });
    if (added.length) await syncTask(after._id, actor);
  });
}

/** ส่งงานให้ตรวจ: each reviewer of the submission (carried-over passes need no review). */
export function notifyReviewSubmitted(taskId, cycleNo, actor) {
  return safe("review_request", async () => {
    const [task, cycle] = await Promise.all([Task.findById(taskId).select("type project title").lean(), TaskReview.findOne({ task: taskId, cycleNo }).lean()]);
    if (!task || !cycle) return;
    const sections = reviewSections(task.type);
    for (const s of cycle.sections ?? []) {
      if (s.carriedOver || !s.reviewerId || s.verdict !== "pending") continue;
      const role = sections.find((x) => x.key === s.key)?.roleLabel ?? "Review";
      const kindLabel = role.replace(/ review$/i, " Review");
      await raise({ type: "review_request", recipient: s.reviewerId, task, actor, cycle: cycle._id, payload: { section: s.key, kindLabel }, key: notificationKey.review_request(idOf(task._id), idOf(s.reviewerId), idOf(cycle._id), s.key) });
    }
  });
}

/** ผลรีวิว: the submitter. ผ่าน is done at once; ไม่ผ่าน stays until a resubmission. */
export function notifyVerdict(cycleId, section, verdict, actor) {
  return safe("review_result", async () => {
    const cycle = await TaskReview.findById(cycleId).lean();
    if (!cycle) return;
    const task = await Task.findById(cycle.task).select("type project title").lean();
    if (!task) return;
    const reviewerId = cycle.sections.find((s) => s.key === section)?.reviewerId ?? null; // on-behalf → the assigned reviewer
    await raise({
      type: "review_result",
      recipient: cycle.submittedBy,
      task,
      actor,
      cycle: cycle._id,
      payload: { section, verdict, cycleNo: cycle.cycleNo, reviewerId: reviewerId ? idOf(reviewerId) : null },
      key: notificationKey.review_result(idOf(task._id), idOf(cycle.submittedBy), idOf(cycle._id), section),
      done: verdict === "pass",
    });
    await markDone(await Notification.find({ type: "review_request", cycle: cycle._id, "payload.section": section, doneAt: null }).select("type recipient").lean(), actor);
  });
}

// ── Keeping "done" in step with the task ───────────────────────────────────

/** Re-check one task's open notifications (and raise ชิ้นงานครบ when it applies). */
export async function syncTask(taskId, actor = null, todayKey = bkkDayKey(Date.now())) {
  const task = await Task.findById(taskId).select("type status project title assignee dueAt details archive").lean();
  // Round 97: an archive task has no notifications (a missing task: its rows go).
  if (!task || isArchived(task)) {
    await Notification.deleteMany({ task: taskId });
    return;
  }
  const stage = statusStage(task.type, task.status);
  const stopped = !stage;
  const final = stage === "done";
  const open = await Notification.find({ task: task._id, doneAt: null }).lean();

  // Status Asset (Post / Article): พร้อม = every live related asset final (lib/tasks/assets.js).
  let assetsReady = false;
  if (ASSET_FLOW_TYPES.includes(task.type) && (task.details?.relatedAssets ?? []).length) {
    const assets = await Task.find({ _id: { $in: task.details.relatedAssets } }).select("type status").lean();
    assetsReady = deriveAssetStatus(assets) === "ready";
  }
  const people = new Set(taskPeopleIds(task));
  const first = taskStatuses(task.type)[0]?.key;
  const cycleIds = [...new Set(open.filter((n) => n.cycle).map((n) => idOf(n.cycle)))];
  const [cycles, latestCycle] = await Promise.all([
    cycleIds.length ? TaskReview.find({ _id: { $in: cycleIds } }).lean() : [],
    open.some((n) => n.type === "review_result") ? TaskReview.findOne({ task: task._id }).sort({ cycleNo: -1 }).select("cycleNo").lean() : null,
  ]);
  const cycleById = new Map(cycles.map((c) => [idOf(c._id), c]));
  const sessions = sessionsFromDetails(task.details);
  const dueKey = task.dueAt ? bkkDayKey(task.dueAt) : null;

  const done = open.filter((n) => {
    if (stopped) return true;
    const p = n.payload ?? {};
    switch (n.type) {
      case "assigned":
        return canonicalStatus(task.type, task.status) !== first || !people.has(idOf(n.recipient));
      case "review_request": {
        const c = cycleById.get(idOf(n.cycle));
        return !c || c.status !== "open" || (c.sections.find((s) => s.key === p.section)?.verdict ?? "pass") !== "pending";
      }
      case "review_result":
        return p.verdict === "pass" || (latestCycle?.cycleNo ?? 0) > (p.cycleNo ?? 0);
      case "assets_ready":
        return final || !assetsReady;
      case "overdue":
        return final || !dueKey || dueKey >= todayKey;
      case "shoot_tomorrow":
        return !p.date || p.date < todayKey || !sessions.some((s) => s._id === p.sessionId && s.date === p.date);
      default:
        return false;
    }
  });
  await markDone(done, actor);

  if (assetsReady && !final && !stopped && task.assignee) {
    await raise({ type: "assets_ready", recipient: task.assignee, task, actor, key: notificationKey.assets_ready(idOf(task._id), idOf(task.assignee)) });
  }
}

/**
 * After Activity was logged (lib/tasks/activity.js logActivity): sync every task
 * touched, and the Posts / Articles that use one of them as a Related Asset.
 * @param {{ task: unknown, actor?: unknown }[]} entries
 */
export function afterActivity(entries) {
  return safe("sync", async () => {
    const ids = [...new Set(entries.map((e) => idOf(e.task)).filter(isId))];
    if (!ids.length) return;
    const actor = entries.find((e) => e.actor)?.actor ?? null;
    // Round 97: archive posts / articles never get notifications.
    const dependents = await Task.find({ type: { $in: ASSET_FLOW_TYPES }, "details.relatedAssets": { $in: ids.map(oid) }, ...liveFilter() }).select("_id").lean();
    const all = [...new Set([...ids, ...dependents.map((t) => idOf(t._id))])];
    for (const id of all) await syncTask(id, actor);
  });
}

/** Content delete (task / project deletes go through lib/tasks/deleteRules.js). */
export function deleteTaskNotifications(taskIds) {
  return safe("delete", async () => {
    if (taskIds.length) await Notification.deleteMany({ task: { $in: taskIds } });
  });
}

// ── The daily job (app/api/cron/notifications, DAILY_JOB_HOUR_BKK) ─────────

const OPEN_STAGES = ["not_started", "doing", "waiting", "fix"];

/**
 * นัดถ่ายพรุ่งนี้ + เลยกำหนด (idempotent: keys), expiry of passed shoots / moved Dues,
 * and the 90-day cleanup of DONE rows (never undone ones).
 */
export async function runDailyJob(now = new Date()) {
  await dbConnect();
  const todayKey = bkkDayKey(now);
  const tomorrow = addDays(todayKey, 1);
  const out = { shoot: 0, overdue: 0, expired: 0, cleaned: 0 };
  // Round 97: + not archive (an imported task is never due / shot again).
  const live = { $and: [{ $or: statusKeysForStages(OPEN_STAGES).map(({ type, statuses }) => ({ type, status: { $in: statuses } })) }, liveFilter()] };

  // นัดถ่ายพรุ่งนี้: every Production session dated tomorrow (Bangkok) → videographers + account presenters.
  const shoots = await Task.find({ $and: [live, { type: "production" }, { $or: [{ "details.shootSessions.date": tomorrow }, { "details.shoot.date": tomorrow }] }] })
    .select("type status project title details")
    .lean();
  for (const t of shoots) {
    const people = [...new Set([...(t.details?.videographers ?? []).map(idOf), ...presenterUserIds(t.details)])];
    const locations = (t.details?.locations ?? []).filter(Boolean).join(", ");
    for (const s of sessionsFromDetails(t.details).filter((x) => x.date === tomorrow)) {
      for (const user of people) {
        const isNew = await raise({ type: "shoot_tomorrow", recipient: user, task: t, payload: { date: s.date, time: s.startTime, sessionId: s._id || "legacy", locations }, key: notificationKey.shoot_tomorrow(idOf(t._id), user, s._id || "legacy", s.date) });
        if (isNew) out.shoot += 1;
      }
    }
  }

  // เลยกำหนด: Due before today, not final, not stopped → the people doing it
  // (assignee, Production videographers, Photo editor). One open row per task × person.
  const late = await Task.find({ $and: [live, { dueAt: { $lt: bkkDayStart(todayKey) } }] })
    .select("type status project title assignee dueAt details.videographers details.editor")
    .lean();
  for (const t of late) {
    const people = [...new Set([idOf(t.assignee), ...(t.type === "production" ? (t.details?.videographers ?? []).map(idOf) : []), t.type === "photo" ? idOf(t.details?.editor) : ""].filter(Boolean))];
    for (const user of people) {
      if (await raise({ type: "overdue", recipient: user, task: t, payload: { dueKey: bkkDayKey(t.dueAt) }, key: notificationKey.overdue(idOf(t._id), user) })) out.overdue += 1;
    }
  }

  // Expiry: tasks with open shoot / overdue rows (a passed shoot date, a moved Due…).
  const openRows = await Notification.find({ type: { $in: ["shoot_tomorrow", "overdue"] }, doneAt: null }).select("task").lean();
  const before = await Notification.countDocuments({ doneAt: { $ne: null } });
  for (const id of [...new Set(openRows.map((n) => idOf(n.task)))]) await syncTask(id, null, todayKey);
  out.expired = (await Notification.countDocuments({ doneAt: { $ne: null } })) - before;

  // Cleanup: done rows older than KEEP_DAYS; undone rows are never deleted.
  const res = await Notification.deleteMany({ doneAt: { $ne: null }, createdAt: { $lt: new Date(now.getTime() - KEEP_DAYS * 86_400_000) } });
  out.cleaned = res.deletedCount ?? 0;
  return out;
}
