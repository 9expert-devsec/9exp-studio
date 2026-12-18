"use server";

// Work Plan actions (round 47). Every export is a public POST endpoint: export
// ONLY the actions below. Rules are pure in lib/tasks/workplan.js (parseEntry,
// checkPlans, checkLogs, workPlanPeople, canWriteFor) — the dialogs run the same
// checks; everything is re-checked here against the DB.
//
// Scope: viewer from the DB, project via findViewableProject (not cancelled),
// content within it, task within both. Writers: the Work Plan person themself,
// or full access (Manager / superadmin) on their behalf (onBehalf: true), or the
// task's creator on their behalf for PLANS only (planOnly: no logs, no
// "บันทึกตามแผน"; never for former people).
// Activity only (no notifications). Saving a log never changes plans or status.

import mongoose from "mongoose";
import { DENIED, WRITE_NOT_FOUND, findContentTask, findPostedScope, getProjectViewer, writeScopeMessage } from "@/lib/projects/access";
import { logActivity } from "@/lib/tasks/activity";
import {
  MAX_CARDS,
  NOTE_MAX,
  bangkokDay,
  canWriteFor,
  checkLogs,
  notStartedMessage,
  checkPlans,
  entryMinutes,
  parseEntry,
  workPlanPeople,
} from "@/lib/tasks/workplan";
import Task from "@/models/Task";
import TaskWorkEntry from "@/models/TaskWorkEntry";
import { taskFormers, taskStarted } from "@/lib/tasks/workplanStore";
import { SHOOT_PLAN_SOURCE, plannedRowsForDay, workRightsByStatus } from "@/lib/tasks/shootSessions";
import User from "@/models/User";

const fail = (error, fieldErrors) => ({ ok: false, error, ...(fieldErrors ? { fieldErrors } : {}) });
const str = (v) => (typeof v === "string" ? v : "");
const SIGNED_OUT = "Your session has expired. Please sign in again.";
const FIX = "แก้ไขรายการที่มีปัญหาก่อนบันทึก";
const FORMER_ADD = "ผู้รับงานเดิม: แก้ไขหรือลบรายการที่มีอยู่ได้เท่านั้น";
const LINKED = "แผนนี้สร้างจากนัดถ่าย · แก้ที่นัดถ่าย";
const PLAN_ONLY = "ผู้สร้าง Task ลงแผนแทนได้ แต่บันทึกเวลาจริงได้เฉพาะเจ้าตัวหรือ Manager";

const json = (v, fallback) => {
  try {
    return JSON.parse(str(v));
  } catch {
    return fallback;
  }
};

/** Viewer + project + content + task + the person being written for (allowed), or { error }. */
async function loadScope(formData) {
  const viewer = await getProjectViewer();
  if (!viewer) return { error: SIGNED_OUT };
  // Round 63: an empty projectId = a standalone Post / Article (access.js findPostedScope).
  const scope = await findPostedScope(viewer, str(formData.get("projectId")), str(formData.get("contentId")));
  // Round 76.2: "not found" vs "not yours" (access.js writeScopeMessage).
  if (scope.error) return { error: writeScopeMessage(scope.error) };
  const { project, content } = scope;
  if (project.status === "cancelled") return { error: DENIED.taskProjectCancelled };
  const task = await findContentTask(project, content, str(formData.get("taskId")));
  if (!task) return { error: WRITE_NOT_FOUND };
  // Round 57.1: Photo has no Work Plan any more (its old entries stay, unread).
  if (task.type === "photo") return { error: "Task ประเภท Photo ไม่มี Work Plan" };
  const person = str(formData.get("person"));
  // Round 50: former people (handover) — Manager / superadmin may edit / delete their entries only.
  const formers = await taskFormers(task);
  const who = canWriteFor(person, {
    viewerId: viewer.idStr,
    fullAccess: !!viewer.isAdmin,
    people: workPlanPeople(task),
    formers,
    creatorId: String(task.createdBy ?? ""),
  });
  if (!who.ok) return { error: "บันทึกได้เฉพาะแผน/เวลาของตัวเอง (หรือ Manager / ผู้สร้าง Task ลงแผนแทน)" };
  const user = await User.findById(person).select("name").lean();
  // Round 57.1: Production plan / log rights by status (enforced here, not only hidden).
  const rights = workRightsByStatus(task.type, task.status, { fullAccess: !!viewer.isAdmin });
  return { viewer, project, task, person, personName: user?.name ?? "Unknown", onBehalf: who.onBehalf, former: who.former, planOnly: who.planOnly, rights };
}

/** The person's saved entries of `kind` on `dates`, on EVERY task, with the task titles. */
async function personEntries(person, kind, dates) {
  if (!dates.length) return [];
  const docs = await TaskWorkEntry.find({ person, kind, date: { $in: dates } }).lean();
  const tasks = docs.length ? await Task.find({ _id: { $in: [...new Set(docs.map((d) => String(d.task)))] } }).select("title").lean() : [];
  const title = new Map(tasks.map((t) => [String(t._id), t.title]));
  return docs.map((d) => ({
    id: String(d._id),
    taskId: String(d.task),
    taskTitle: title.get(String(d.task)) ?? "Unknown task",
    date: d.date,
    mode: d.mode,
    start: d.start,
    end: d.end,
    minutes: d.minutes,
  }));
}

/**
 * Dialog checks need the person's other entries: their plans / logs on `dates`
 * across every task (only for someone allowed to write for that person).
 */
export async function loadWorkContextAction(formData) {
  const scope = await loadScope(formData);
  if (scope.error) return fail(scope.error);
  const kind = str(formData.get("kind")) === "log" ? "log" : "plan";
  if (kind === "log" && scope.planOnly) return fail(PLAN_ONLY);
  const dates = [...new Set((json(formData.get("dates"), []) ?? []).map(str))].filter(Boolean).slice(0, MAX_CARDS);
  return { ok: true, entries: await personEntries(scope.person, kind, dates) };
}

const dueDay = (task) => bangkokDay(task.dueAt);
const base = (scope) => ({ task: scope.task._id, project: scope.project._id, actor: scope.viewer.id, type: "work_plan" });
const act = (scope, data) => ({ ...base(scope), data: { personName: scope.personName, onBehalf: scope.onBehalf, ...data } });

/**
 * Add plans (several cards, all-or-nothing) or edit ONE plan (a card with `id`).
 * Form: projectId, contentId, taskId, person, cards (JSON [{ id?, date, mode, start, end, hours }]).
 * Errors: fieldErrors { "<card index>": message }.
 */
export async function savePlansAction(formData) {
  const scope = await loadScope(formData);
  if (scope.error) return fail(scope.error);
  const raw = json(formData.get("cards"), []);
  if (!Array.isArray(raw) || !raw.length) return fail("เพิ่มอย่างน้อย 1 แผน");
  if (raw.length > MAX_CARDS) return fail(`ไม่เกิน ${MAX_CARDS} แผนต่อครั้ง`);
  const editId = raw.find((c) => c?.id) ? str(raw[0]?.id) : "";
  if (editId && raw.length !== 1) return fail("แก้ไขได้ครั้งละ 1 แผน");
  if (scope.former && !editId) return fail(FORMER_ADD);
  if (!scope.rights.plan) return fail(scope.rights.planMessage);

  const errors = {};
  const cards = raw.map((c, i) => {
    const p = parseEntry(c, { kind: "plan" });
    if (p.error) errors[i] = p.error;
    return p.value ? { ...p.value, ...(editId ? { id: editId } : {}) } : null;
  });
  if (Object.keys(errors).length) return fail(FIX, errors);

  let editing = null;
  if (editId) {
    if (!mongoose.isValidObjectId(editId)) return fail("This plan no longer exists.");
    editing = await TaskWorkEntry.findOne({ _id: editId, task: scope.task._id, person: scope.person, kind: "plan" }).lean();
    if (!editing) return fail("This plan no longer exists.");
    if (editing.source === SHOOT_PLAN_SOURCE) return fail(LINKED);
  }

  const existing = await personEntries(scope.person, "plan", [...new Set(cards.map((c) => c.date))]);
  const checks = checkPlans(cards, { taskId: String(scope.task._id), existing, dueDate: dueDay(scope.task) });
  checks.forEach((c, i) => c.error && (errors[i] = c.error));
  if (Object.keys(errors).length) return fail(FIX, errors);

  const fields = (c) => ({ date: c.date, mode: c.mode, start: c.start, end: c.end, minutes: c.minutes });
  const entries = [];
  if (editing) {
    const c = cards[0];
    const moved = c.date !== editing.date;
    await TaskWorkEntry.updateOne(
      { _id: editing._id },
      {
        $set: {
          ...fields(c),
          ...(moved && !editing.movedFrom ? { movedFrom: editing.date } : {}),
          onBehalf: scope.onBehalf,
          updatedBy: scope.viewer.id,
        },
      }
    );
    entries.push(moved ? act(scope, { action: "plan_moved", from: editing.date, date: c.date }) : act(scope, { action: "plan_edited", date: c.date }));
  } else {
    await TaskWorkEntry.insertMany(
      cards.map((c) => ({
        ...fields(c),
        task: scope.task._id,
        project: scope.project._id,
        person: scope.person,
        kind: "plan",
        onBehalf: scope.onBehalf,
        createdBy: scope.viewer.id,
      }))
    );
    entries.push(act(scope, { action: "plans_added", count: cards.length, minutes: cards.reduce((t, c) => t + entryMinutes(c), 0) }));
  }
  const pastDue = Math.max(0, ...checks.map((c) => c.dueDays));
  if (pastDue) entries.push(act(scope, { action: "plan_past_due", days: pastDue }));
  await logActivity(entries);
  return { ok: true };
}

/**
 * Log time on ONE date: several ranges, or hours only. Edit = ONE entry (`id`).
 * Form: projectId, contentId, taskId, person, id?, date, mode, rows (JSON [{ start, end }]), hours, note.
 * Errors: fieldErrors { date | hours | "<row index>": message }.
 */
export async function saveLogsAction(formData) {
  const scope = await loadScope(formData);
  if (scope.error) return fail(scope.error);
  if (scope.planOnly) return fail(PLAN_ONLY);
  const today = bangkokDay(Date.now());
  const date = str(formData.get("date"));
  const mode = str(formData.get("mode")) === "hours" ? "hours" : "range";
  const note = str(formData.get("note")).trim();
  if (note.length > NOTE_MAX) return fail(FIX, { note: `ไม่เกิน ${NOTE_MAX} ตัวอักษร` });
  const editId = str(formData.get("id"));
  if (scope.former && !editId) return fail(FORMER_ADD);
  if (!scope.rights.log) return fail(scope.rights.logMessage);
  // Round 50: actual time only once the work has started (editing existing logs is fine).
  if (!editId && !(await taskStarted(scope.task))) return fail(notStartedMessage(scope.task.type));

  const rawRows = mode === "hours" ? [{ date, mode, hours: formData.get("hours") }] : (json(formData.get("rows"), []) ?? []).map((r) => ({ date, mode, start: r?.start, end: r?.end }));
  if (!rawRows.length) return fail("เพิ่มช่วงเวลาอย่างน้อย 1 ช่วง");
  if (rawRows.length > 12) return fail("ไม่เกิน 12 ช่วงต่อครั้ง");
  if (editId && rawRows.length !== 1) return fail("แก้ไขได้ครั้งละ 1 รายการ");

  const errors = {};
  const rows = rawRows.map((r, i) => {
    const p = parseEntry(r, { kind: "log", today });
    if (p.error) errors[p.field === "date" ? "date" : mode === "hours" ? "hours" : i] = p.error;
    return p.value ? { ...p.value, ...(editId ? { id: editId } : {}) } : null;
  });
  if (Object.keys(errors).length) return fail(FIX, errors);

  let editing = null;
  if (editId) {
    if (!mongoose.isValidObjectId(editId)) return fail("This time log no longer exists.");
    editing = await TaskWorkEntry.findOne({ _id: editId, task: scope.task._id, person: scope.person, kind: "log" }).lean();
    if (!editing) return fail("This time log no longer exists.");
  }

  const existing = await personEntries(scope.person, "log", [date]);
  checkLogs(rows, { existing }).forEach((e, i) => e && (errors[mode === "hours" ? "hours" : i] = e));
  if (Object.keys(errors).length) return fail(FIX, errors);

  const fields = (r) => ({ date: r.date, mode: r.mode, start: r.start, end: r.end, minutes: r.minutes, note });
  if (editing) {
    await TaskWorkEntry.updateOne({ _id: editing._id }, { $set: { ...fields(rows[0]), onBehalf: scope.onBehalf, updatedBy: scope.viewer.id } });
    await logActivity(act(scope, { action: "log_edited", date }));
  } else {
    await TaskWorkEntry.insertMany(
      rows.map((r) => ({
        ...fields(r),
        task: scope.task._id,
        project: scope.project._id,
        person: scope.person,
        kind: "log",
        onBehalf: scope.onBehalf,
        createdBy: scope.viewer.id,
      }))
    );
    await logActivity(act(scope, { action: "log_added", date, minutes: rows.reduce((t, r) => t + r.minutes, 0) }));
  }
  return { ok: true };
}

/** Delete ONE plan or log (behind the confirm modal). Form: projectId, contentId, taskId, person, id. */
export async function deleteWorkEntryAction(formData) {
  const scope = await loadScope(formData);
  if (scope.error) return fail(scope.error);
  const id = str(formData.get("id"));
  if (!mongoose.isValidObjectId(id)) return fail("This entry no longer exists.");
  const found = await TaskWorkEntry.findOne({ _id: id, task: scope.task._id, person: scope.person }).select("kind source").lean();
  if (!found) return fail("This entry no longer exists.");
  if (found.source === SHOOT_PLAN_SOURCE) return fail(LINKED);
  if (found.kind === "log" && scope.planOnly) return fail(PLAN_ONLY);
  if (found.kind === "plan" ? !scope.rights.plan : !scope.rights.log) return fail(found.kind === "plan" ? scope.rights.planMessage : scope.rights.logMessage);
  const entry = await TaskWorkEntry.findOneAndDelete({ _id: id, task: scope.task._id, person: scope.person }).lean();
  if (!entry) return fail("This entry no longer exists.");
  await logActivity(act(scope, { action: entry.kind === "plan" ? "plan_deleted" : "log_deleted", date: entry.date }));
  return { ok: true };
}

/**
 * "บันทึกตามแผน" (round 57.1): ONE click logs actual time = that day's planned
 * ranges of the person (read here from the DB, never from the client). Only on a
 * day with a linked (นัดถ่าย) plan; same rules as Log time (started, status
 * rights, not in the future, no overlap with the person's logs on any task).
 * Form: projectId, contentId, taskId, person, date.
 */
export async function logAsPlannedAction(formData) {
  const scope = await loadScope(formData);
  if (scope.error) return fail(scope.error);
  if (scope.planOnly) return fail(PLAN_ONLY);
  if (scope.former) return fail(FORMER_ADD);
  if (!scope.rights.log) return fail(scope.rights.logMessage);
  if (!(await taskStarted(scope.task))) return fail(notStartedMessage(scope.task.type));
  const today = bangkokDay(Date.now());
  const date = str(formData.get("date"));
  const plans = await TaskWorkEntry.find({ task: scope.task._id, person: scope.person, kind: "plan", date }).lean();
  if (!plans.some((p) => p.source === SHOOT_PLAN_SOURCE)) return fail("วันนี้ไม่มีแผนจากนัดถ่าย");
  const raw = plannedRowsForDay(plans, scope.person, date).map((r) => ({ date, mode: "range", ...r }));
  if (!raw.length) return fail("วันนี้ไม่มีแผนที่ระบุเวลา");
  const rows = [];
  for (const r of raw) {
    const p = parseEntry(r, { kind: "log", today });
    if (p.error) return fail(p.error);
    rows.push(p.value);
  }
  const existing = await personEntries(scope.person, "log", [date]);
  const clash = checkLogs(rows, { existing }).find(Boolean);
  if (clash) return fail(clash);
  await TaskWorkEntry.insertMany(
    rows.map((r) => ({
      date: r.date,
      mode: r.mode,
      start: r.start,
      end: r.end,
      minutes: r.minutes,
      note: "",
      task: scope.task._id,
      project: scope.project._id,
      person: scope.person,
      kind: "log",
      onBehalf: scope.onBehalf,
      createdBy: scope.viewer.id,
    }))
  );
  await logActivity(act(scope, { action: "log_added", date, minutes: rows.reduce((t, r) => t + r.minutes, 0), asPlanned: true }));
  return { ok: true };
}
