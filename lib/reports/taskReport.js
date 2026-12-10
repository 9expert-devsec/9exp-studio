// Task Report data (round 79, Figma 539:453) — server only, full report access only.
// "งานเสร็จกี่ชิ้น ส่งมอบทันกำหนดไหม และแต่ละประเภทใช้เวลาเท่าไหร่?"
//
// Scope: every task (projects + standalone), cancelled / stopped never counted,
// narrowed by ?project= (id | none) · ?type= · ?assignee= (user id).
//   finish time   the type's stored stamp, else the Activity move into its final
//                 status, else updatedAt (allTasks.js completionStages)
//   งานที่สร้างใหม่    created in the period
//   งานที่เสร็จ        reached the final status in the period
//   เสร็จทันกำหนด %    of those finished in the period WITH a Due: finished on or
//                 before the Due's Bangkok DAY (Due is a day for most types; a task
//                 finished on its Due day counts as on time). No Due → left out
//   เลยกำหนด ยังค้าง   open (not final) and the Due has passed — now; Q: Due before
//                 the end of Q, created before then, not finished by then
//   weekly chart  the last 8 Monday weeks up to the period's end: created / finished
//   by type       finished in the period, per type
//   open by stage open tasks now, per type × stage (ยังไม่เริ่ม / กำลังทำ / รอ / ต้องแก้ไข)
//   avg days      tasks finished in the period: from the FIRST status change (the
//                 move out of the first status) — or Start when there is none — to
//                 the finish time; per type, in days (one decimal)
//   table         the open overdue tasks, most days late first
// ONE read: one aggregation for the tasks (indexed createdAt / updatedAt ranges plus
// the open stages), then the first status changes, users and projects in parallel.

import "server-only";
import { liveFilter } from "@/lib/archive/scope";
import { connection } from "next/server";
import mongoose from "mongoose";
import dbConnect from "@/lib/db";
import { loadUsers } from "@/lib/projects/queries";
import { formatThaiDateTime, formatThaiDay } from "@/lib/projects/format";
import { requireFullReport } from "@/lib/reports/access";
import { avg1, filterMenus, idParam, lastWeeks, oneOfParam } from "@/lib/reports/common";
import { compareCount, comparePoints, percent, reportUrl, within } from "@/lib/reports/period";
import { dayLabelShort } from "@/lib/reports/range";
import { completionStages } from "@/lib/tasks/allTasks";
import { bkkDayKey, daysBetween } from "@/lib/tasks/allTasksFilters";
import { STANDALONE_LABEL } from "@/lib/tasks/standalone";
import { TASK_STAGES, TASK_STAGE_KEYS, getTaskType, statusInfo, statusKeysForStages, statusStage } from "@/lib/tasks/types";
import { TYPE_STYLE_KEYS, typeVar } from "@/lib/tasks/typeStyles";
import Project from "@/models/Project";
import Task from "@/models/Task";
import TaskActivity from "@/models/TaskActivity";
import User from "@/models/User";

export const TASKS_BASE = "/reports/tasks";
const idOf = (v) => (v ? String(v) : "");
const oid = (s) => new mongoose.Types.ObjectId(s);
const STAGED = { $or: statusKeysForStages(TASK_STAGE_KEYS).map(({ type, statuses }) => ({ type, status: { $in: statuses } })) };
const OPEN = { $or: statusKeysForStages(["not_started", "doing", "waiting", "fix"]).map(({ type, statuses }) => ({ type, status: { $in: statuses } })) };
const OPEN_STAGES = ["not_started", "doing", "waiting", "fix"];

export function parseTaskFilters(sp) {
  return { project: idParam(sp, "project", ["none"]), type: oneOfParam(sp, "type", TYPE_STYLE_KEYS), assignee: idParam(sp, "assignee") };
}

const typeLabel = (t) => getTaskType(t)?.label ?? t;

export async function loadTaskReport(p, f) {
  await requireFullReport();
  await connection();
  await dbConnect();
  const now = new Date();
  const weeks = lastWeeks(p.end, 8).map((w) => ({ ...w, label: `ส.${w.index}`, range: `${dayLabelShort(w.start)} – ${dayLabelShort(w.end)}`, created: 0, done: 0 }));
  const since = new Date(Math.min(p.prevFrom.getTime(), Date.parse(`${weeks[0].start}T00:00:00+07:00`)));

  const and = [STAGED];
  if (f.project === "none") and.push({ project: null });
  else if (f.project) and.push({ project: oid(f.project) });
  if (f.type) and.push({ type: f.type });
  if (f.assignee) and.push({ assignee: oid(f.assignee) });
  and.push({ $or: [{ createdAt: { $gte: since } }, { updatedAt: { $gte: since } }, OPEN] });
  and.push(liveFilter()); // round 97

  const [docs, projects, people] = await Promise.all([
    Task.aggregate([
      { $match: { $and: and } },
      ...completionStages,
      { $project: { title: 1, type: 1, status: 1, project: 1, assignee: 1, folderId: 1, startAt: 1, dueAt: 1, createdAt: 1, _doneAt: 1 } },
    ]),
    Project.find(liveFilter()).select("name").sort({ name: 1 }).lean(),
    User.find({ isActive: true }).select("name").sort({ name: 1 }).lean(),
  ]);

  const tasks = docs.map((t) => {
    const stage = statusStage(t.type, t.status);
    return { ...t, id: idOf(t._id), stage, doneAt: stage === "done" ? t._doneAt : null };
  });

  const inP = (at) => within(at, p.from, p.to);
  const inQ = (at) => within(at, p.prevFrom, p.prevTo);
  const createdP = tasks.filter((t) => inP(t.createdAt));
  const createdQ = tasks.filter((t) => inQ(t.createdAt));
  const doneP = tasks.filter((t) => t.doneAt && inP(t.doneAt));
  const doneQ = tasks.filter((t) => t.doneAt && inQ(t.doneAt));
  const onTime = (list) => {
    const withDue = list.filter((t) => t.dueAt);
    return { pct: percent(withDue.filter((t) => bkkDayKey(t.doneAt) <= bkkDayKey(t.dueAt)).length, withDue.length), noDue: list.length - withDue.length };
  };
  const otP = onTime(doneP);
  const otQ = onTime(doneQ);
  const nowMs = now.getTime();
  const qEnd = p.prevTo.getTime();
  const overdueNow = tasks.filter((t) => t.stage !== "done" && t.dueAt && new Date(t.dueAt).getTime() < nowMs);
  const overdueQ = tasks.filter(
    (t) => t.dueAt && new Date(t.dueAt).getTime() < qEnd && new Date(t.createdAt).getTime() < qEnd && !(t.doneAt && new Date(t.doneAt).getTime() < qEnd)
  );

  const kpis = [
    { key: "created", label: "งานที่สร้างใหม่", value: createdP.length, unit: "งาน", compare: compareCount(createdP.length, createdQ.length, "up") },
    { key: "done", label: "งานที่เสร็จ", value: doneP.length, unit: "งาน", compare: compareCount(doneP.length, doneQ.length, "up") },
    {
      key: "ontime",
      label: "เสร็จทันกำหนด",
      value: otP.pct == null ? "–" : `${otP.pct}%`,
      unit: "",
      compare: comparePoints(otP.pct, otQ.pct, "up"),
      hint: `ไม่นับงานที่ไม่มี Due${otP.noDue ? ` (${otP.noDue} งานในช่วงนี้)` : ""} · เสร็จภายในวัน Due ถือว่าทัน`,
    },
    { key: "overdue", label: "เลยกำหนด ยังค้าง", value: overdueNow.length, unit: "งาน", compare: compareCount(overdueNow.length, overdueQ.length, "down") },
  ];

  // ── weekly (last 8 weeks) ──
  const weekOf = (at) => {
    const k = bkkDayKey(at);
    return weeks.find((w) => k >= w.start && k <= w.end);
  };
  for (const t of tasks) {
    const c = weekOf(t.createdAt);
    if (c) c.created += 1;
    if (t.doneAt) {
      const d = weekOf(t.doneAt);
      if (d) d.done += 1;
    }
  }

  // ── finished by type ──
  const doneByType = TYPE_STYLE_KEYS.map((type) => ({ key: type, type, value: doneP.filter((t) => t.type === type).length, color: typeVar(type, "solid") }))
    .filter((r) => r.value)
    .sort((a, b) => b.value - a.value);

  // ── open by stage, per type ──
  const openNow = tasks.filter((t) => OPEN_STAGES.includes(t.stage));
  const openRows = TYPE_STYLE_KEYS.map((type) => {
    const list = openNow.filter((t) => t.type === type);
    return { key: type, type, total: list.length, parts: OPEN_STAGES.map((s) => ({ key: s, value: list.filter((t) => t.stage === s).length })) };
  })
    .filter((r) => r.total)
    .sort((a, b) => b.total - a.total);

  // ── average days start → done (tasks finished in P) ──
  const firstMoves = doneP.length
    ? await TaskActivity.aggregate([
        { $match: { task: { $in: doneP.map((t) => t._id) }, type: "status_changed" } },
        { $group: { _id: "$task", at: { $min: "$createdAt" } } },
      ])
    : [];
  const firstMove = new Map(firstMoves.map((m) => [idOf(m._id), m.at]));
  const avgRows = TYPE_STYLE_KEYS.map((type) => {
    const spans = doneP
      .filter((t) => t.type === type)
      .map((t) => {
        const start = firstMove.get(t.id) ?? t.startAt;
        if (!start) return null;
        const d = (new Date(t.doneAt).getTime() - new Date(start).getTime()) / 86400000;
        return d >= 0 ? d : null;
      })
      .filter((d) => d != null);
    return { key: type, type, value: avg1(spans), n: spans.length };
  })
    .filter((r) => r.value != null)
    .sort((a, b) => b.value - a.value);

  // ── overdue table ──
  const late = overdueNow
    .map((t) => ({ ...t, lateDays: daysBetween(bkkDayKey(t.dueAt), p.todayKey) }))
    .sort((a, b) => new Date(a.dueAt) - new Date(b.dueAt) || a.title.localeCompare(b.title));
  const users = await loadUsers(late.slice(0, 200).map((t) => t.assignee).filter(Boolean), { withRoles: true });
  const projectName = new Map(projects.map((x) => [idOf(x._id), x.name]));
  const filters = { ...f };
  const rows = late.slice(0, 200).map((t) => {
    const u = t.assignee ? users.get(idOf(t.assignee)) : null;
    return {
      id: t.id,
      title: t.title,
      folderId: t.folderId || "",
      type: t.type,
      project: t.project ? (projectName.get(idOf(t.project)) ?? "—") : STANDALONE_LABEL,
      assignee: u ? { name: u.name, avatarUrl: u.avatarUrl, role: u.roleName } : null,
      due: formatThaiDay(bkkDayKey(t.dueAt), { weekday: false, year: bkkDayKey(t.dueAt).slice(0, 4) !== p.todayKey.slice(0, 4) }),
      lateDays: t.lateDays,
      lateText: t.lateDays <= 0 ? "วันนี้" : `${t.lateDays} วัน`,
      stage: t.stage,
      statusLabel: statusInfo(t.type, t.status).label,
      href: reportUrl(TASKS_BASE, p, filters, { task: t.id }),
    };
  });

  return {
    filters,
    filterMenus: filterMenus(TASKS_BASE, p, filters, [
      { key: "project", label: "โปรเจกต์", allLabel: "ทุกโปรเจกต์", list: [...projects.map((x) => ({ value: idOf(x._id), label: x.name })), { value: "none", label: STANDALONE_LABEL }] },
      { key: "type", label: "Task type", allLabel: "ทุกประเภท", list: TYPE_STYLE_KEYS.map((t) => ({ value: t, label: typeLabel(t) })) },
      { key: "assignee", label: "ผู้รับผิดชอบ", allLabel: "ทุกคน", list: people.map((u) => ({ value: idOf(u._id), label: u.name })) },
    ]),
    kpis,
    weeks,
    doneTotal: doneP.length,
    doneByType,
    openRows,
    openSeries: TASK_STAGES.filter((s) => OPEN_STAGES.includes(s.key)).map((s) => s.key),
    avgRows,
    rows,
    overdueTotal: late.length,
    asOf: formatThaiDateTime(now),
    exportData: {
      file: `task-report_${p.start}_${p.end}`,
      columns: ["task", "folder_id", "type", "project", "assignee", "due", "days_late", "status"],
      rows: rows.map((r) => ({ task: r.title, folder_id: r.folderId, type: typeLabel(r.type), project: r.project, assignee: r.assignee?.name ?? "", due: r.due, days_late: r.lateDays, status: r.statusLabel })),
    },
  };
}
