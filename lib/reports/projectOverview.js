// Project Overview data (round 78, Figma 537:817) — server only, full report
// access only. "แต่ละโปรเจกต์คืบหน้าแค่ไหน มีอะไรค้างอยู่?"
//
// Scope: every project, narrowed by ?status= (open | in_progress | completed |
// cancelled) and ?owner= (user id). Tasks: cancelled / stopped ones never count.
//   completion time of a project  its LATEST task completion (allTasks.js
//                 completionStages: flow stamp → Activity into done → updatedAt) —
//                 projects store no "completed at" of their own
//   โปรเจกต์ที่กำลังทำ   status In Progress now. Q (end of the previous period),
//                 reconstructed: created before it, not cancelled / completed by
//                 then, with at least one task created by then
//   ปิดได้ในช่วงนี้      status Completed with its completion time in the period (Q alike)
//   มีงานเลยกำหนด      not cancelled, ≥ 1 open task whose Due has passed (now); Q: Due
//                 before the end of Q and not done by then
//   งานรอตรวจทุกโปรเจกต์ open review cycles now; Q: submitted before the end of Q and
//                 still open then
//   status chart   Open / In Progress / Completed / Cancel (cancelled shown here)
//   timeline       projects with BOTH Start and End (cancelled left out), today line
//   table          most overdue tasks first; Content count, done / total, overdue,
//                  รอตรวจ, Start–End, อัปเดต (latest project / task change)
// ONE read: projects, their tasks (one aggregation), contents and review cycles in
// parallel, then owners.

import "server-only";
import { liveFilter } from "@/lib/archive/scope";
import { connection } from "next/server";
import dbConnect from "@/lib/db";
import { loadUsers } from "@/lib/projects/queries";
import { PROJECT_STATUS } from "@/lib/projects/status";
import { MONTHS_EN, formatThaiDateTime, monthKeyLabel } from "@/lib/projects/format";
import { requireFullReport } from "@/lib/reports/access";
import { compareCount, percent, relativeDays, reportUrl, within } from "@/lib/reports/period";
import { completionStages } from "@/lib/tasks/allTasks";
import { bkkDayKey } from "@/lib/tasks/allTasksFilters";
import { statusStage } from "@/lib/tasks/types";
import Content from "@/models/Content";
import Project from "@/models/Project";
import Task from "@/models/Task";
import TaskReview from "@/models/TaskReview";

const idOf = (v) => (v ? String(v) : "");
const ID = /^[a-f0-9]{24}$/;
const one = (v) => (Array.isArray(v) ? v[0] : v);
export const PROJECTS_BASE = "/reports/projects";
export const PROJECT_STATUS_ORDER = ["open", "in_progress", "completed", "cancelled"];
const STATUS_LABEL = { open: "Open", in_progress: "In Progress", completed: "Completed", cancelled: "Cancel" };
const STATUS_COLOR = { open: "var(--color-fg-muted)", in_progress: "var(--color-fg)", completed: "var(--color-success)", cancelled: "var(--color-danger)" };

export function parseProjectFilters(sp) {
  const status = String(one(sp?.status) ?? "");
  const owner = String(one(sp?.owner) ?? "");
  return { status: PROJECT_STATUS_ORDER.includes(status) ? status : "", owner: ID.test(owner) ? owner : "" };
}

/** Start–End by month (English, round 81): "Oct–Dec 2026" · "Nov 2026–Jan 2027" · "ตั้งแต่ Oct 2026" · "—". */
export function monthSpan(start, end) {
  const m = (d) => MONTHS_EN[new Date(d).getUTCMonth()];
  const y = (d) => new Date(d).getUTCFullYear();
  if (start && end) return y(start) === y(end) ? `${m(start)}–${m(end)} ${y(end)}` : `${m(start)} ${y(start)}–${m(end)} ${y(end)}`;
  if (start) return `ตั้งแต่ ${m(start)} ${y(start)}`;
  if (end) return `ถึง ${m(end)} ${y(end)}`;
  return "—";
}

/** Month columns for the timeline: [{ key, label, from (ms), to (ms) }], at most 18. */
function monthAxis(minMs, maxMs, nowMs) {
  const span = (a, b) => (b.getUTCFullYear() - a.getUTCFullYear()) * 12 + b.getUTCMonth() - a.getUTCMonth();
  let a = new Date(minMs);
  let b = new Date(maxMs);
  if (span(a, b) > 17) {
    const n = new Date(nowMs);
    a = new Date(Date.UTC(n.getUTCFullYear(), n.getUTCMonth() - 8, 1));
    b = new Date(Date.UTC(n.getUTCFullYear(), n.getUTCMonth() + 9, 1));
  }
  const out = [];
  for (let d = new Date(Date.UTC(a.getUTCFullYear(), a.getUTCMonth(), 1)); d <= b && out.length < 18; d = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1))) {
    const next = Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1);
    // Round 81: "Nov 26" on every column (tight axis), English month.
    out.push({ key: d.toISOString().slice(0, 7), label: monthKeyLabel(d.toISOString().slice(0, 7), { short: true }), from: d.getTime(), to: next });
  }
  return out;
}

/**
 * @param {ReturnType<import("./period").parsePeriod>} p
 * @param {ReturnType<typeof parseProjectFilters>} f
 */
export async function loadProjectOverview(p, f) {
  await requireFullReport();
  await connection();
  await dbConnect();
  const now = new Date();
  const nowMs = now.getTime();
  const qEnd = p.prevTo.getTime();

  // Round 97: archive projects are history, not live work — never in this report.
  const allProjects = await Project.find(liveFilter())
    .select("name icon status owner startDate endDate createdAt updatedAt cancelledAt")
    .sort({ name: 1 })
    .lean();
  const byOwner = f.owner ? allProjects.filter((x) => idOf(x.owner) === f.owner) : allProjects;
  const projects = f.status ? byOwner.filter((x) => x.status === f.status) : byOwner;
  const ids = byOwner.map((x) => x._id);

  const [tasks, contentCounts, cycles, owners] = await Promise.all([
    ids.length
      ? Task.aggregate([
          { $match: { project: { $in: ids } } },
          ...completionStages,
          { $project: { project: 1, type: 1, status: 1, dueAt: 1, createdAt: 1, updatedAt: 1, _doneAt: 1 } },
        ])
      : [],
    ids.length ? Content.aggregate([{ $match: { project: { $in: ids } } }, { $group: { _id: "$project", n: { $sum: 1 } } }]) : [],
    ids.length
      ? TaskReview.find({
          project: { $in: ids },
          $or: [{ status: "open" }, { submittedAt: { $lt: p.prevTo }, closedAt: { $gte: p.prevTo } }],
        })
          .select("project status submittedAt closedAt")
          .lean()
      : [],
    loadUsers(allProjects.map((x) => x.owner), { withRoles: true }),
  ]);

  // Per project: task facts.
  const facts = new Map(byOwner.map((x) => [idOf(x._id), { total: 0, done: 0, overdue: 0, overdueQ: 0, firstTaskMs: Infinity, lastDoneMs: 0, lastTaskMs: 0, reviews: 0, reviewsQ: 0 }]));
  for (const t of tasks) {
    const k = facts.get(idOf(t.project));
    if (!k) continue;
    const stage = statusStage(t.type, t.status);
    if (!stage) continue; // cancelled / stopped
    const doneMs = stage === "done" && t._doneAt ? new Date(t._doneAt).getTime() : null;
    const created = new Date(t.createdAt ?? 0).getTime();
    k.total += 1;
    k.firstTaskMs = Math.min(k.firstTaskMs, created);
    k.lastTaskMs = Math.max(k.lastTaskMs, new Date(t.updatedAt ?? 0).getTime());
    if (stage === "done") {
      k.done += 1;
      k.lastDoneMs = Math.max(k.lastDoneMs, doneMs ?? 0);
    }
    const due = t.dueAt ? new Date(t.dueAt).getTime() : null;
    if (due != null && stage !== "done" && due < nowMs) k.overdue += 1;
    if (due != null && due < qEnd && created < qEnd && (doneMs == null || doneMs >= qEnd)) k.overdueQ += 1;
  }
  for (const c of cycles) {
    const k = facts.get(idOf(c.project));
    if (!k) continue;
    if (c.status === "open") k.reviews += 1;
    const sub = new Date(c.submittedAt).getTime();
    if (sub < qEnd && (c.status === "open" || (c.closedAt && new Date(c.closedAt).getTime() >= qEnd))) k.reviewsQ += 1;
  }
  const contents = new Map(contentCounts.map((c) => [idOf(c._id), c.n]));
  const factOf = (x) => facts.get(idOf(x._id));
  const completedAt = (x) => (x.status === "completed" && factOf(x)?.lastDoneMs ? new Date(factOf(x).lastDoneMs) : null);

  // ── KPIs (the status filter narrows them too) ──
  const inProgressNow = projects.filter((x) => x.status === "in_progress").length;
  const inProgressQ = projects.filter((x) => {
    const k = factOf(x);
    if (new Date(x.createdAt).getTime() >= qEnd || !(k.firstTaskMs < qEnd)) return false;
    if (x.status === "cancelled" && (!x.cancelledAt || new Date(x.cancelledAt).getTime() < qEnd)) return false;
    const done = completedAt(x);
    return !(done && done.getTime() < qEnd);
  }).length;
  const closedP = projects.filter((x) => within(completedAt(x), p.from, p.to)).length;
  const closedQ = projects.filter((x) => within(completedAt(x), p.prevFrom, p.prevTo)).length;
  const overdueNow = projects.filter((x) => x.status !== "cancelled" && factOf(x).overdue > 0).length;
  const overdueQ = projects.filter((x) => (x.status !== "cancelled" || (x.cancelledAt && new Date(x.cancelledAt).getTime() >= qEnd)) && factOf(x).overdueQ > 0).length;
  const reviewsNow = projects.reduce((n, x) => n + factOf(x).reviews, 0);
  const reviewsQ = projects.reduce((n, x) => n + factOf(x).reviewsQ, 0);

  const kpis = [
    { key: "active", label: "โปรเจกต์ที่กำลังทำ", value: inProgressNow, unit: "", compare: compareCount(inProgressNow, inProgressQ, "up") },
    { key: "closed", label: "ปิดได้ในช่วงนี้", value: closedP, unit: "", compare: compareCount(closedP, closedQ, "up") },
    { key: "overdue", label: "มีงานเลยกำหนด", value: overdueNow, unit: "โปรเจกต์", compare: compareCount(overdueNow, overdueQ, "down") },
    { key: "review", label: "งานรอตรวจทุกโปรเจกต์", value: reviewsNow, unit: "งาน", compare: compareCount(reviewsNow, reviewsQ, "down") },
  ];

  // ── โปรเจกต์ตามสถานะ ──
  const statusRows = PROJECT_STATUS_ORDER.map((s) => ({ key: s, label: STATUS_LABEL[s], value: projects.filter((x) => x.status === s).length, color: STATUS_COLOR[s] }));

  // ── Timeline ──
  const dated = projects
    .filter((x) => x.startDate && x.endDate && x.status !== "cancelled")
    .sort((a, b) => new Date(a.startDate) - new Date(b.startDate) || a.name.localeCompare(b.name));
  let timeline = null;
  if (dated.length) {
    const endOf = (d) => new Date(d).getTime() + 86400000; // date-only: the whole end day
    const axis = monthAxis(Math.min(...dated.map((x) => new Date(x.startDate).getTime())), Math.max(...dated.map((x) => endOf(x.endDate))), nowMs);
    const lo = axis[0].from;
    const hi = axis.at(-1).to;
    const pos = (ms) => Math.min(100, Math.max(0, ((ms - lo) / (hi - lo)) * 100));
    const rows = dated
      .filter((x) => endOf(x.endDate) > lo && new Date(x.startDate).getTime() < hi)
      .slice(0, 12)
      .map((x) => {
        const left = pos(new Date(x.startDate).getTime());
        return { id: idOf(x._id), name: x.name, status: x.status, color: STATUS_COLOR[x.status], left, width: Math.max(1, pos(endOf(x.endDate)) - left), span: monthSpan(x.startDate, x.endDate) };
      });
    // Today on the Bangkok calendar (dates are UTC-midnight days).
    const todayMs = Date.parse(`${bkkDayKey(nowMs)}T12:00:00Z`);
    timeline = {
      months: axis.map((m) => ({ key: m.key, label: m.label, left: pos(m.from) })),
      rows,
      more: dated.length - rows.length,
      today: todayMs >= lo && todayMs < hi ? pos(todayMs) : null,
    };
  }

  // ── Table ──
  const table = projects
    .map((x) => {
      const k = factOf(x);
      const owner = owners.get(idOf(x.owner));
      const touched = Math.max(new Date(x.updatedAt ?? 0).getTime(), k.lastTaskMs);
      return {
        id: idOf(x._id),
        name: x.name,
        icon: x.icon,
        href: `/projects/${idOf(x._id)}`,
        owner: owner ? { name: owner.name, avatarUrl: owner.avatarUrl, role: owner.roleName } : { name: "Unknown account", avatarUrl: null, role: "" },
        status: x.status,
        statusLabel: STATUS_LABEL[x.status] ?? PROJECT_STATUS[x.status]?.label ?? x.status,
        contents: contents.get(idOf(x._id)) ?? 0,
        done: k.done,
        total: k.total,
        pct: percent(k.done, k.total) ?? 0,
        overdue: k.overdue,
        reviews: k.reviews,
        span: monthSpan(x.startDate, x.endDate),
        updated: relativeDays(touched, p.todayKey),
      };
    })
    .sort((a, b) => b.overdue - a.overdue || b.reviews - a.reviews || a.name.localeCompare(b.name));

  // ── filters ──
  const filters = { status: f.status, owner: f.owner };
  const menu = (key, list, allLabel) => [
    { label: allLabel, href: reportUrl(PROJECTS_BASE, p, { ...filters, [key]: "" }), on: !filters[key] },
    ...list.map((o) => ({ label: o.label, href: reportUrl(PROJECTS_BASE, p, { ...filters, [key]: o.value }), on: filters[key] === o.value })),
  ];
  const statusList = PROJECT_STATUS_ORDER.map((s) => ({ value: s, label: STATUS_LABEL[s] }));
  const ownerIds = [...new Set(allProjects.map((x) => idOf(x.owner)))];
  const ownerList = ownerIds
    .map((id) => ({ value: id, label: owners.get(id)?.name ?? "Unknown account" }))
    .sort((a, b) => a.label.localeCompare(b.label, "th"));

  return {
    filters,
    filterMenus: [
      { key: "status", label: f.status ? STATUS_LABEL[f.status] : "สถานะโปรเจกต์", active: !!f.status, options: menu("status", statusList, "ทุกสถานะ") },
      { key: "owner", label: f.owner ? (ownerList.find((o) => o.value === f.owner)?.label ?? "เจ้าของ") : "เจ้าของ", active: !!f.owner, options: menu("owner", ownerList, "ทุกคน") },
    ],
    kpis,
    statusRows,
    projectTotal: projects.length,
    timeline,
    table,
    asOf: formatThaiDateTime(now),
    exportData: {
      file: `project-overview_${p.start}_${p.end}`,
      columns: ["project", "owner", "status", "contents", "tasks_done", "tasks_total", "done_pct", "overdue", "waiting_review", "start_end", "updated"],
      rows: table.map((r) => ({
        project: r.name,
        owner: r.owner.name,
        status: r.statusLabel,
        contents: r.contents,
        tasks_done: r.done,
        tasks_total: r.total,
        done_pct: r.pct,
        overdue: r.overdue,
        waiting_review: r.reviews,
        start_end: r.span,
        updated: r.updated,
      })),
    },
  };
}

