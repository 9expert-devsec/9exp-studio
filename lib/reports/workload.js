// Team Workload data (round 80, Figma 540:427) — server only, full report access
// only. "ตอนนี้ใครงานล้น ใครยังรับงานเพิ่มได้?" — the state AS OF TODAY (no period).
//
// Filters: ?role= (role key) · ?project= (id | none).
// A person HAS a task when they are its main assignee (Photo: the Camera Man), a
// Videographer, or a ผู้ดำเนินรายการหลัก / ผู้ร่วมดำเนินรายการ who is a Studio
// account (lib/tasks/production.js involvedUserIds). Open = a stage before done;
// cancelled / stopped never count.
//   people          active accounts (of the role) with an open task, a plan in the
//                   4 weeks, or a pending review
//   งานค้างทั้งหมด     distinct open tasks of those people
//   เฉลี่ยต่อคน        open tasks per person, averaged over the people listed
//   ภาระงานเกินเกณฑ์   people whose planned hours THIS week exceed their weekly hours
//   งานรอตรวจค้าง      review sections still waiting on a listed reviewer
//   heatmap         planned Work Plan hours (shoot-session plans included — they are
//                   plan entries too) for this week + the next 3 (Mon–Sun), coloured
//                   by % of the person's weekly hours: < 50 · 50–80 · 80–100 · > 100
//   table           most loaded this week first (% of weekly hours)
// ONE read: open tasks, plan entries, open review cycles, accounts and roles in parallel.

import "server-only";
import { liveFilter } from "@/lib/archive/scope";
import { connection } from "next/server";
import mongoose from "mongoose";
import dbConnect from "@/lib/db";
import { loadUsers } from "@/lib/projects/queries";
import { formatThaiDateTime, formatThaiDay } from "@/lib/projects/format";
import { requireFullReport } from "@/lib/reports/access";
import { avg1, durationText, filterMenus, hoursOf, idParam } from "@/lib/reports/common";
import { dayLabelShort } from "@/lib/reports/range";
import { addDays, bkkDayKey, weekStart } from "@/lib/tasks/allTasksFilters";
import { involvedUserIds } from "@/lib/tasks/production";
import { STANDALONE_LABEL } from "@/lib/tasks/standalone";
import { getTaskType, statusKeysForStages } from "@/lib/tasks/types";
import { TYPE_STYLE_KEYS, typeVar } from "@/lib/tasks/typeStyles";
import { weeklyHoursOf } from "@/lib/weeklyHours";
import Project from "@/models/Project";
import Role from "@/models/Role";
import Task from "@/models/Task";
import TaskReview from "@/models/TaskReview";
import TaskWorkEntry from "@/models/TaskWorkEntry";
import User from "@/models/User";

export const WORKLOAD_BASE = "/reports/workload";
const OPEN = { $or: statusKeysForStages(["not_started", "doing", "waiting", "fix"]).map(({ type, statuses }) => ({ type, status: { $in: statuses } })) };
const idOf = (v) => (v ? String(v) : "");
const oid = (s) => new mongoose.Types.ObjectId(s);
const one = (v) => (Array.isArray(v) ? v[0] : v);

/** Load band of a % of weekly hours. */
export const loadBand = (pct) => (pct > 100 ? "over" : pct >= 80 ? "high" : pct >= 50 ? "mid" : "low");
export const LOAD_BANDS = [
  { key: "low", label: "< 50%" },
  { key: "mid", label: "50–80%" },
  { key: "high", label: "80–100%" },
  { key: "over", label: "เกิน 100%" },
];

export function parseWorkloadFilters(sp) {
  const role = String(one(sp?.role) ?? "").trim().toLowerCase();
  return { role: /^[a-z0-9_-]{1,40}$/.test(role) ? role : "", project: idParam(sp, "project", ["none"]) };
}

export async function loadWorkload(f) {
  await requireFullReport();
  await connection();
  await dbConnect();
  const now = new Date();
  const todayKey = bkkDayKey(now);
  const w0 = weekStart(todayKey);
  const weeks = [0, 1, 2, 3].map((i) => {
    const start = addDays(w0, i * 7);
    const end = addDays(start, 6);
    return { key: start, start, end, label: i === 0 ? `สัปดาห์นี้ (${dayLabelShort(start)} – ${dayLabelShort(end)})` : `${dayLabelShort(start)} – ${dayLabelShort(end)}` };
  });
  const in7 = new Date(Date.parse(`${addDays(todayKey, 8)}T00:00:00+07:00`)); // through the end of today + 7

  const scope = f.project === "none" ? { project: null } : f.project ? { project: oid(f.project) } : {};
  const [tasks, plans, cycles, roles, projects] = await Promise.all([
    Task.find({ $and: [OPEN, scope, liveFilter()] }).select("title type status project assignee dueAt details.videographers details.presenters details.presentersSecondary").lean(),
    TaskWorkEntry.find({ kind: "plan", date: { $gte: weeks[0].start, $lte: weeks[3].end }, ...scope }).select("person date minutes").lean(),
    TaskReview.find({ status: "open", ...(f.project === "none" ? { _id: null } : scope) }).select("task sections").lean(),
    Role.find().select("key name").sort({ isSystem: -1, name: 1 }).lean(),
    Project.find(liveFilter()).select("name").sort({ name: 1 }).lean(),
  ]);

  // Per person: open tasks, plan minutes per week, pending review sections.
  const people = new Map();
  const get = (id) => {
    if (!people.has(id)) people.set(id, { id, open: [], plan: [0, 0, 0, 0], pending: 0 });
    return people.get(id);
  };
  for (const t of tasks) for (const id of involvedUserIds(t)) get(id).open.push(t);
  for (const e of plans) {
    const i = weeks.findIndex((w) => e.date >= w.start && e.date <= w.end);
    if (i >= 0) get(idOf(e.person)).plan[i] += e.minutes;
  }
  for (const c of cycles) for (const s of c.sections ?? []) if (s.verdict === "pending" && s.reviewerId) get(idOf(s.reviewerId)).pending += 1;

  const accounts = await User.find({ _id: { $in: [...people.keys()] }, isActive: true, ...(f.role ? { role: f.role } : {}) })
    .select("name role weeklyHours")
    .lean();
  const info = await loadUsers(accounts.map((u) => u._id), { withRoles: true });
  const nowMs = now.getTime();

  const rows = accounts
    .map((u) => {
      const p = people.get(idOf(u._id));
      const weekly = weeklyHoursOf(u);
      const pi = info.get(idOf(u._id));
      const cells = weeks.map((w, i) => {
        const hours = hoursOf(p.plan[i]);
        const pct = Math.round((hours / weekly) * 100);
        return { key: w.key, hours, text: durationText(p.plan[i]), pct, band: loadBand(pct) };
      });
      const byType = TYPE_STYLE_KEYS.map((type) => ({ key: type, value: p.open.filter((t) => t.type === type).length }));
      return {
        id: idOf(u._id),
        person: { name: u.name, avatarUrl: pi?.avatarUrl ?? null, role: pi?.roleName ?? "" },
        weekly,
        cells,
        open: p.open.length,
        overdue: p.open.filter((t) => t.dueAt && new Date(t.dueAt).getTime() < nowMs).length,
        due7: p.open.filter((t) => t.dueAt && new Date(t.dueAt).getTime() >= nowMs && new Date(t.dueAt) < in7).length,
        pending: p.pending,
        byType,
        taskIds: p.open.map((t) => idOf(t._id)),
      };
    })
    .sort((a, b) => b.cells[0].pct - a.cells[0].pct || b.open - a.open || a.person.name.localeCompare(b.person.name, "th"));

  const openIds = new Set(rows.flatMap((r) => r.taskIds));
  const kpis = [
    { key: "open", label: "งานค้างทั้งหมด", value: openIds.size, unit: "งาน" },
    { key: "avg", label: "เฉลี่ยต่อคน", value: avg1(rows.map((r) => r.open)) ?? 0, unit: "งาน" },
    { key: "over", label: "ภาระงานเกินเกณฑ์", value: rows.filter((r) => r.cells[0].pct > 100).length, unit: "คน", hint: "ชั่วโมงที่วางแผนสัปดาห์นี้เกินชั่วโมงทำงานต่อสัปดาห์ของคนนั้น" },
    { key: "review", label: "งานรอตรวจค้างกับ reviewer", value: rows.reduce((n, r) => n + r.pending, 0), unit: "งาน" },
  ];

  const typeSeries = TYPE_STYLE_KEYS.filter((t) => rows.some((r) => r.byType.find((x) => x.key === t).value)).map((t) => ({ key: t, label: getTaskType(t)?.label ?? t, color: typeVar(t, "solid") }));
  const openRows = rows
    .filter((r) => r.open)
    .map((r) => ({ key: r.id, label: r.person.name, total: r.open, parts: r.byType }))
    .sort((a, b) => b.total - a.total);
  const reviewRows = rows
    .filter((r) => r.pending)
    .map((r) => ({ key: r.id, label: r.person.name, value: r.pending, color: "var(--color-fg)" }))
    .sort((a, b) => b.value - a.value);

  const filters = { ...f };
  const p0 = { period: "30d" }; // filter links carry no period (as-of-today report)
  return {
    filters,
    filterMenus: filterMenus(WORKLOAD_BASE, p0, filters, [
      { key: "role", label: "Role", allLabel: "ทุก Role", list: roles.map((r) => ({ value: r.key, label: r.name })) },
      { key: "project", label: "โปรเจกต์", allLabel: "ทุกโปรเจกต์", list: [...projects.map((x) => ({ value: idOf(x._id), label: x.name })), { value: "none", label: STANDALONE_LABEL }] },
    ]),
    statusLine: `สถานะ ณ วันนี้ ${formatThaiDay(todayKey, { weekday: false, year: true })} · มองงานค้างและ 4 สัปดาห์ข้างหน้า`,
    weeks,
    kpis,
    rows,
    typeSeries,
    openRows,
    reviewRows,
    pendingTotal: kpis[3].value,
    asOf: formatThaiDateTime(now),
    exportData: {
      file: `team-workload_${todayKey}`,
      columns: ["member", "role", "open_tasks", "overdue", "due_in_7_days", "to_review", "planned_hours_this_week", "weekly_hours", "load_pct", ...weeks.slice(1).map((w) => `planned_${w.start}`)],
      rows: rows.map((r) => ({
        member: r.person.name,
        role: r.person.role,
        open_tasks: r.open,
        overdue: r.overdue,
        due_in_7_days: r.due7,
        to_review: r.pending,
        planned_hours_this_week: r.cells[0].hours,
        weekly_hours: r.weekly,
        load_pct: r.cells[0].pct,
        ...Object.fromEntries(weeks.slice(1).map((w, i) => [`planned_${w.start}`, r.cells[i + 1].hours])),
      })),
    },
  };
}
