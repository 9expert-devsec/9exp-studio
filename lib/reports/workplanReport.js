// Work Plan Report data (round 79, Figma 546:427 "v3") — server only, full report
// access only. Plans vs logged time from task_work_entries (round 47: kind "plan" =
// intended, "log" = actual; one person, one task, one Bangkok day each).
//
// Filters (the "ตัวกรอง" popover): ?project= (id | none) · ?type= (task type; Photo
// has no Work Plan) · ?person= (user id).
//   ชั่วโมงที่วางแผน / จริง   plan / log minutes dated in the period (Q alike)
//   จริง / แผน %            actual ÷ planned
//   Task ที่เกินแผน          tasks with a plan in the period whose actual exceeds it
//   weekly                  Monday weeks of the period: planned vs actual, "+N" over
//   by type                 actual hours per task type, % of all; "เกินแผน N%" overall
//   buckets                 tasks with BOTH plan and actual in the period: actual ≤ plan
//                           (ตามแผน / ต่ำกว่า) · ≤ 120% · > 120%
//   weekday                 actual hours per weekday (จ.–อา.) in the period
//   รายคน                   per person: plan, actual, OT (round 85, lib/tasks/overtime.js),
//                           difference, actual vs plan
//   Top 5                   tasks most over plan (hours)
// Texts ("12 ชม. 30 น.") come from the original minutes; the hours numbers only
// drive bar lengths, sorting and the CSV.
// ONE read: the entries of P ∪ Q (indexed by date through the person / task keys),
// then their tasks and people in parallel.

import "server-only";
import { liveFilter } from "@/lib/archive/scope";
import { connection } from "next/server";
import mongoose from "mongoose";
import dbConnect from "@/lib/db";
import { loadUsers } from "@/lib/projects/queries";
import { formatThaiDateTime } from "@/lib/projects/format";
import { requireFullReport } from "@/lib/reports/access";
import { compareDuration, durationLines, durationParts, durationText, filterMenus, hoursOf, idParam, oneOfParam, signedDuration, signedHours } from "@/lib/reports/common";
import { compareCount, comparePoints, percent, periodWeeks } from "@/lib/reports/period";
import { dayLabelShort } from "@/lib/reports/range";
import { STANDALONE_LABEL } from "@/lib/tasks/standalone";
import { getTaskType } from "@/lib/tasks/types";
import { splitEntry } from "@/lib/tasks/overtime";
import { typeVar } from "@/lib/tasks/typeStyles";
import Project from "@/models/Project";
import Task from "@/models/Task";
import TaskWorkEntry from "@/models/TaskWorkEntry";
import User from "@/models/User";

export const WORKPLAN_BASE = "/reports/workplan";
export const WORKPLAN_TYPES = ["production", "clip", "graphic", "post", "article"]; // Photo has no Work Plan
const WEEKDAYS = ["จ.", "อ.", "พ.", "พฤ.", "ศ.", "ส.", "อา."]; // Monday first
const idOf = (v) => (v ? String(v) : "");
const oid = (s) => new mongoose.Types.ObjectId(s);

export function parseWorkplanFilters(sp) {
  return { project: idParam(sp, "project", ["none"]), type: oneOfParam(sp, "type", WORKPLAN_TYPES), person: idParam(sp, "person") };
}

const sumBy = (list, kind) => list.filter((e) => e.kind === kind).reduce((n, e) => n + e.minutes, 0);

export async function loadWorkplanReport(p, f) {
  await requireFullReport();
  await connection();
  await dbConnect();
  const now = new Date();

  const match = { date: { $gte: p.prevStart, $lte: p.end } };
  if (f.project === "none") match.project = null;
  else if (f.project) match.project = oid(f.project);
  if (f.person) match.person = oid(f.person);

  const [raw, projects, people] = await Promise.all([
    TaskWorkEntry.find(match).select("task project person kind date mode start end minutes").lean(),
    Project.find(liveFilter()).select("name").sort({ name: 1 }).lean(), // round 97: archive has no work entries
    User.find({ isActive: true }).select("name").sort({ name: 1 }).lean(),
  ]);
  const taskIds = [...new Set(raw.map((e) => idOf(e.task)))];
  const [taskDocs, users] = await Promise.all([
    taskIds.length ? Task.find({ _id: { $in: taskIds } }).select("title type assignee folderId").lean() : [],
    loadUsers([...new Set(raw.map((e) => idOf(e.person)))], { withRoles: true }),
  ]);
  const taskById = new Map(taskDocs.map((t) => [idOf(t._id), t]));
  const entries = raw
    .map((e) => ({ ...e, taskId: idOf(e.task), personId: idOf(e.person), type: taskById.get(idOf(e.task))?.type }))
    .filter((e) => e.type && (!f.type || e.type === f.type));
  const P = entries.filter((e) => e.date >= p.start && e.date <= p.end);
  const Q = entries.filter((e) => e.date >= p.prevStart && e.date <= p.prevEnd);

  // Per task in a range: { plan, actual } minutes.
  const perTask = (list) => {
    const m = new Map();
    for (const e of list) {
      const x = m.get(e.taskId) ?? { plan: 0, actual: 0 };
      if (e.kind === "plan") x.plan += e.minutes;
      else x.actual += e.minutes;
      m.set(e.taskId, x);
    }
    return m;
  };
  const tasksP = perTask(P);
  const tasksQ = perTask(Q);
  const overCount = (m) => [...m.values()].filter((x) => x.plan > 0 && x.actual > x.plan).length;

  const planP = sumBy(P, "plan");
  const actP = sumBy(P, "log");
  const planQ = sumBy(Q, "plan");
  const actQ = sumBy(Q, "log");
  const ratioP = percent(actP, planP);
  const ratioQ = percent(actQ, planQ);
  const kpis = [
    { key: "plan", label: "ชั่วโมงที่วางแผน", value: hoursOf(planP), unit: "ชม.", parts: durationParts(planP), compare: compareDuration(planP, planQ, "up") },
    { key: "actual", label: "ชั่วโมงจริง", value: hoursOf(actP), unit: "ชม.", parts: durationParts(actP), compare: compareDuration(actP, actQ, "up") },
    { key: "ratio", label: "จริง / แผน", value: ratioP == null ? "–" : `${ratioP}%`, unit: "", compare: comparePoints(ratioP, ratioQ, "down") },
    { key: "over", label: "Task ที่เกินแผน", value: overCount(tasksP), unit: "task", compare: compareCount(overCount(tasksP), overCount(tasksQ), "down") },
  ];

  // ── weekly ──
  const weeks = periodWeeks(p.start, p.end).map((w) => {
    const list = P.filter((e) => e.date >= w.start && e.date <= w.end);
    const minutes = { planned: sumBy(list, "plan"), actual: sumBy(list, "log") };
    return { label: `ส.${w.index}`, range: `${dayLabelShort(w.start)} – ${dayLabelShort(w.end)}`, planned: hoursOf(minutes.planned), actual: hoursOf(minutes.actual), minutes };
  });

  // ── actual by type ──
  const byType = WORKPLAN_TYPES.map((type) => {
    const m = P.filter((e) => e.type === type && e.kind === "log").reduce((n, e) => n + e.minutes, 0);
    return { key: type, type, minutes: m, text: durationText(m), pct: percent(m, actP) ?? 0, color: typeVar(type, "solid") };
  })
    .filter((r) => r.minutes)
    .sort((a, b) => b.minutes - a.minutes);
  const overallOver = planP > 0 ? Math.round(((actP - planP) / planP) * 100) : null;

  // ── buckets ──
  const both = [...tasksP.values()].filter((x) => x.plan > 0 && x.actual > 0);
  const b1 = both.filter((x) => x.actual <= x.plan).length;
  const b2 = both.filter((x) => x.actual > x.plan && x.actual <= x.plan * 1.2).length;
  const b3 = both.length - b1 - b2;
  const buckets = {
    total: both.length,
    rows: [
      { key: "ok", label: "ตามแผน / ต่ำกว่า", value: b1, pct: percent(b1, both.length) ?? 0, color: "var(--color-fg)" },
      { key: "over20", label: "เกินไม่เกิน 20%", value: b2, pct: percent(b2, both.length) ?? 0, color: "#fdba74" },
      { key: "overMore", label: "เกินมากกว่า 20%", value: b3, pct: percent(b3, both.length) ?? 0, color: "#ff6b00" },
    ],
  };

  // ── weekday ──
  const dow = (key) => (new Date(`${key}T00:00:00Z`).getUTCDay() + 6) % 7;
  const weekday = WEEKDAYS.map((label, i) => {
    const m = P.filter((e) => e.kind === "log" && dow(e.date) === i).reduce((n, e) => n + e.minutes, 0);
    return { key: String(i), label, value: hoursOf(m), display: durationLines(m), color: "var(--color-fg)", opacity: i >= 5 ? 0.35 : 1 };
  });

  // ── per person ──
  const personIds = [...new Set(P.map((e) => e.personId))];
  const persons = personIds
    .map((id) => {
      const list = P.filter((e) => e.personId === id);
      const plan = sumBy(list, "plan");
      const actual = sumBy(list, "log");
      const ot = list.filter((e) => e.kind === "log").reduce((n, e) => n + splitEntry(e).otMinutes, 0);
      const u = users.get(id);
      return {
        id,
        person: u ? { name: u.name, avatarUrl: u.avatarUrl, role: u.roleName } : { name: "Unknown account", avatarUrl: null, role: "" },
        plan: hoursOf(plan),
        actual: hoursOf(actual),
        ot: hoursOf(ot),
        diff: signedHours(actual - plan),
        diffSign: Math.sign(hoursOf(actual) - hoursOf(plan)),
        text: { plan: durationText(plan), actual: durationText(actual), ot: ot ? durationText(ot) : "", diff: signedDuration(actual - plan) },
        pct: percent(actual, plan),
      };
    })
    .sort((a, b) => b.actual - a.actual || a.person.name.localeCompare(b.person.name));
  const personMax = Math.max(1, ...persons.map((x) => Math.max(x.plan, x.actual)));

  // ── top 5 over plan ──
  const top = [...tasksP]
    .filter(([, x]) => x.plan > 0 && x.actual > x.plan)
    .map(([id, x]) => {
      const t = taskById.get(id);
      const u = t?.assignee ? users.get(idOf(t.assignee)) : null;
      return { id, title: t?.title ?? "—", type: t?.type, who: u?.name ?? "—", over: hoursOf(x.actual - x.plan), text: { plan: durationText(x.plan), actual: durationText(x.actual), over: signedDuration(x.actual - x.plan) } };
    })
    .sort((a, b) => b.over - a.over)
    .slice(0, 5);
  const topMax = Math.max(1, ...top.map((x) => x.over));

  const filters = { ...f };
  return {
    filters,
    filterMenus: filterMenus(WORKPLAN_BASE, p, filters, [
      { key: "project", label: "โปรเจกต์", allLabel: "ทุกโปรเจกต์", list: [...projects.map((x) => ({ value: idOf(x._id), label: x.name })), { value: "none", label: STANDALONE_LABEL }] },
      { key: "type", label: "ประเภท", allLabel: "ทุกประเภท (ไม่มี Photo)", list: WORKPLAN_TYPES.map((t) => ({ value: t, label: getTaskType(t)?.label ?? t })) },
      { key: "person", label: "คน", allLabel: "ทุกคน", list: people.map((u) => ({ value: idOf(u._id), label: u.name })) },
    ]),
    kpis,
    weeks,
    byType,
    totalActual: durationText(actP),
    overallOver,
    buckets,
    weekday,
    persons,
    personMax,
    top,
    topMax,
    asOf: formatThaiDateTime(now),
    exportData: {
      file: `work-plan-report_${p.start}_${p.end}`,
      columns: ["member", "role", "planned_hours", "actual_hours", "ot_hours", "difference_hours", "actual_vs_plan_pct"],
      rows: persons.map((x) => ({ member: x.person.name, role: x.person.role ?? "", planned_hours: x.plan, actual_hours: x.actual, ot_hours: x.ot, difference_hours: x.diff, actual_vs_plan_pct: x.pct ?? "" })),
    },
  };
}
