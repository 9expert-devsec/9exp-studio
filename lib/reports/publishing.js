// Publishing Report data (round 78, Figma 537:427) — server only, full report
// access only. "โพสต์ตามแผนครบไหม อะไรเลื่อนออกไป และติดอะไร?"
//
// Scope: every Post task (projects + standalone), cancelled excluded, narrowed by
// the filters (?platform= option id · ?ptype= Post Type id · ?project= id | none).
// Times: Bangkok days; the period P and the previous period Q of equal length
// (lib/reports/period.js).
//   publish time  flow.publishedAt, else the latest Activity move INTO เผยแพร่แล้ว,
//                 else updatedAt (allTasks.js completionStages — the same rule the
//                 Content Library and My Workspace use)
//   โพสต์ตามแผน   Due in the period
//   เผยแพร่แล้ว    status เผยแพร่แล้ว with its publish time in the period
//   ตรงเวลา %      of those published in the period WITH a Due: publish time ≤ Due
//   เลยกำหนด      Due in the period and already passed, not published (Q: not
//                 published by the end of Q)
//   chart          per Monday week of the period: planned (Due) vs published (time)
//   platforms      published in the period, once per platform of the post
//   not published  Due in the period, by status: ร่างแผนงาน / รอชิ้นงาน / รอเผยแพร่
//   table          Due passed (in the period), not published, most days late first;
//                  ติดที่ = related assets not at their final status (type + Folder ID)
// ONE read: a single aggregation over the indexed { type, dueAt } / updatedAt ranges,
// then the lookups (options, projects, assets) in parallel.

import "server-only";
import { liveFilter } from "@/lib/archive/scope";
import { connection } from "next/server";
import dbConnect from "@/lib/db";
import { requireFullReport } from "@/lib/reports/access";
import { compareCount, comparePoints, percent, periodWeeks, reportUrl, weekIndexOf, within } from "@/lib/reports/period";
import { formatThaiDateTime, formatThaiDayTime } from "@/lib/projects/format";
import { completionStages } from "@/lib/tasks/allTasks";
import { bkkDayKey, daysBetween } from "@/lib/tasks/allTasksFilters";
import { assetState } from "@/lib/tasks/assets";
import { canonicalStatus, getTaskType, statusInfo, statusStage } from "@/lib/tasks/types";
import Project from "@/models/Project";
import Task from "@/models/Task";
import TaskOption from "@/models/TaskOption";
import mongoose from "mongoose";

const idOf = (v) => (v ? String(v) : "");
const ID = /^[a-f0-9]{24}$/;
const one = (v) => (Array.isArray(v) ? v[0] : v);
export const PUBLISHING_BASE = "/reports/publishing";
export const TABLE_CAP = 200;

const PLATFORM_COLOR = {
  youtube: "#e62117",
  facebook: "#1877f2",
  tiktok: "var(--color-fg)",
  instagram: "#d62976",
  line: "#06c755",
  x: "var(--color-fg)",
  shopee: "#ee4d2d",
};
const UNPUBLISHED = [
  { key: "drafting", color: "var(--color-fg-muted)" },
  { key: "waiting_assets", color: "#ff6b00" },
  { key: "scheduled", color: "var(--color-fg)" },
];

/** The report's own filters from the URL (invalid values dropped). */
export function parsePublishingFilters(sp) {
  const platform = String(one(sp?.platform) ?? "");
  const ptype = String(one(sp?.ptype) ?? "");
  const project = String(one(sp?.project) ?? "");
  return {
    platform: ID.test(platform) ? platform : "",
    ptype: ID.test(ptype) ? ptype : "",
    project: project === "none" || ID.test(project) ? project : "",
  };
}

const oid = (s) => new mongoose.Types.ObjectId(s);
const platformIdsOf = (d) => [...new Set([d?.platform, ...(Array.isArray(d?.platforms) ? d.platforms : [])].filter(Boolean).map(idOf))];

/**
 * @param {ReturnType<import("./period").parsePeriod>} p
 * @param {ReturnType<typeof parsePublishingFilters>} f
 */
export async function loadPublishingReport(p, f) {
  await requireFullReport();
  await connection();
  await dbConnect();
  const now = new Date();

  const and = [{ type: "post" }, { status: { $nin: ["cancelled"] } }];
  if (f.platform) and.push({ $or: [{ "details.platform": oid(f.platform) }, { "details.platform": f.platform }, { "details.platforms": oid(f.platform) }, { "details.platforms": f.platform }] });
  if (f.ptype) and.push({ $or: [{ "details.workType": oid(f.ptype) }, { "details.workType": f.ptype }] });
  if (f.project === "none") and.push({ project: null });
  else if (f.project) and.push({ project: oid(f.project) });
  // Due in Q ∪ P, or published and touched since Q began (publish time ≤ updatedAt).
  and.push({ $or: [{ dueAt: { $gte: p.prevFrom, $lt: p.to } }, { status: "published", updatedAt: { $gte: p.prevFrom } }] });
  and.push(liveFilter()); // round 97: archive posts aren't live publishing

  const [docs, platforms, postTypes, projects] = await Promise.all([
    Task.aggregate([
      { $match: { $and: and } },
      ...completionStages,
      { $project: { title: 1, status: 1, project: 1, dueAt: 1, _doneAt: 1, "details.platform": 1, "details.platforms": 1, "details.relatedAssets": 1 } },
    ]),
    TaskOption.find({ list: "platform" }).select("label icon active order").sort({ order: 1, label: 1 }).lean(),
    TaskOption.find({ list: "post_type" }).select("label active order").sort({ order: 1, label: 1 }).lean(),
    Project.find(liveFilter()).select("name").sort({ name: 1 }).lean(),
  ]);
  const platformById = new Map(platforms.map((o) => [idOf(o._id), o]));

  const posts = docs.map((t) => {
    const published = statusStage("post", t.status) === "done";
    return { ...t, id: idOf(t._id), published, pubAt: published ? t._doneAt : null, platformIds: platformIdsOf(t.details) };
  });

  // ── KPIs (P and Q) ──
  const inP = (at) => within(at, p.from, p.to);
  const inQ = (at) => within(at, p.prevFrom, p.prevTo);
  const plannedP = posts.filter((t) => inP(t.dueAt));
  const plannedQ = posts.filter((t) => inQ(t.dueAt));
  const pubP = posts.filter((t) => t.published && inP(t.pubAt));
  const pubQ = posts.filter((t) => t.published && inQ(t.pubAt));
  const onTime = (list) => {
    const withDue = list.filter((t) => t.dueAt);
    return percent(withDue.filter((t) => new Date(t.pubAt) <= new Date(t.dueAt)).length, withDue.length);
  };
  const pEndNow = Math.min(p.to.getTime(), now.getTime());
  const overdueP = plannedP.filter((t) => new Date(t.dueAt).getTime() < pEndNow && !t.published);
  const overdueQ = plannedQ.filter((t) => new Date(t.dueAt).getTime() < p.prevTo.getTime() && !(t.published && new Date(t.pubAt) < p.prevTo));
  const onTimeP = onTime(pubP);
  const onTimeQ = onTime(pubQ);

  const kpis = [
    { key: "planned", label: "โพสต์ตามแผน", value: plannedP.length, unit: "โพสต์", compare: compareCount(plannedP.length, plannedQ.length, "up") },
    { key: "published", label: "เผยแพร่แล้ว", value: pubP.length, unit: "โพสต์", compare: compareCount(pubP.length, pubQ.length, "up") },
    { key: "ontime", label: "เผยแพร่ตรงเวลา", value: onTimeP == null ? "–" : `${onTimeP}%`, unit: "", compare: comparePoints(onTimeP, onTimeQ, "up") },
    { key: "overdue", label: "เลยกำหนด ยังไม่เผยแพร่", value: overdueP.length, unit: "โพสต์", compare: compareCount(overdueP.length, overdueQ.length, "down") },
  ];

  // ── แผน vs เผยแพร่จริง (weekly) ──
  const weeks = periodWeeks(p.start, p.end).map((w) => ({ ...w, label: `สัปดาห์ ${w.index}`, planned: 0, published: 0 }));
  for (const t of plannedP) {
    const i = weekIndexOf(weeks, bkkDayKey(t.dueAt));
    if (i >= 0) weeks[i].planned += 1;
  }
  for (const t of pubP) {
    const i = weekIndexOf(weeks, bkkDayKey(t.pubAt));
    if (i >= 0) weeks[i].published += 1;
  }

  // ── platforms (published in P, once per platform) ──
  const perPlatform = new Map();
  for (const t of pubP) for (const id of t.platformIds) perPlatform.set(id, (perPlatform.get(id) ?? 0) + 1);
  const platformRows = [...perPlatform]
    .map(([id, value]) => {
      const o = platformById.get(id);
      return { key: id, label: o?.label ?? "—", value, color: PLATFORM_COLOR[o?.icon] ?? "var(--color-fg-muted)" };
    })
    .sort((a, b) => b.value - a.value || a.label.localeCompare(b.label));

  // ── not published, by status (Due in P) ──
  const notPub = plannedP.filter((t) => !t.published);
  const statusRows = UNPUBLISHED.map((s) => ({
    key: s.key,
    label: statusInfo("post", s.key).label,
    value: notPub.filter((t) => canonicalStatus("post", t.status) === s.key).length,
    color: s.color,
  }));

  // ── โพสต์ที่เลื่อน / ค้าง ──
  const late = overdueP
    .map((t) => ({ ...t, lateDays: daysBetween(bkkDayKey(t.dueAt), p.todayKey) }))
    .sort((a, b) => new Date(a.dueAt) - new Date(b.dueAt) || a.title.localeCompare(b.title));
  const tableTotal = late.length;
  const shownLate = late.slice(0, TABLE_CAP);
  const assetIds = [...new Set(shownLate.flatMap((t) => (t.details?.relatedAssets ?? []).map(idOf)))].filter(Boolean);
  const assets = assetIds.length ? await Task.find({ _id: { $in: assetIds } }).select("type status title folderId").lean() : [];
  const assetById = new Map(assets.map((a) => [idOf(a._id), a]));

  const filters = { platform: f.platform, ptype: f.ptype, project: f.project };
  const rows = shownLate.map((t) => {
    const blocking = (t.details?.relatedAssets ?? [])
      .map((id) => assetById.get(idOf(id)))
      .filter((a) => a && assetState(a) === "pending")
      .map((a) => `${getTaskType(a.type)?.label ?? a.type} ${a.folderId || a.title}`);
    const info = statusInfo("post", t.status);
    return {
      id: t.id,
      title: t.title,
      href: reportUrl(PUBLISHING_BASE, p, filters, { task: t.id }),
      platforms: t.platformIds.map((id) => ({ id, label: platformById.get(id)?.label ?? "—", icon: platformById.get(id)?.icon ?? null })),
      due: formatThaiDayTime(t.dueAt),
      status: t.status,
      statusLabel: info.label,
      group: info.group,
      lateDays: t.lateDays,
      lateText: t.lateDays <= 0 ? "วันนี้" : `${t.lateDays} วัน`,
      blocking,
    };
  });

  // ── filter options ──
  const menu = (key, list, allLabel) => [
    { label: allLabel, href: reportUrl(PUBLISHING_BASE, p, { ...filters, [key]: "" }), on: !filters[key] },
    ...list.map((o) => ({ label: o.label, href: reportUrl(PUBLISHING_BASE, p, { ...filters, [key]: o.value }), on: filters[key] === o.value })),
  ];
  const labelOf = (list, v, fallback) => list.find((o) => o.value === v)?.label ?? fallback;
  const platformList = platforms.filter((o) => o.active || idOf(o._id) === f.platform).map((o) => ({ value: idOf(o._id), label: o.label }));
  const typeList = postTypes.filter((o) => o.active || idOf(o._id) === f.ptype).map((o) => ({ value: idOf(o._id), label: o.label }));
  const projectList = [...projects.map((x) => ({ value: idOf(x._id), label: x.name })), { value: "none", label: "ไม่สังกัดโปรเจกต์" }];

  return {
    filters,
    filterMenus: [
      { key: "platform", label: f.platform ? labelOf(platformList, f.platform, "แพลตฟอร์ม") : "แพลตฟอร์ม", active: !!f.platform, options: menu("platform", platformList, "ทุกแพลตฟอร์ม") },
      { key: "ptype", label: f.ptype ? labelOf(typeList, f.ptype, "Post Type") : "Post Type", active: !!f.ptype, options: menu("ptype", typeList, "ทุก Post Type") },
      { key: "project", label: f.project ? labelOf(projectList, f.project, "โปรเจกต์") : "โปรเจกต์", active: !!f.project, options: menu("project", projectList, "ทุกโปรเจกต์") },
    ],
    kpis,
    weeks,
    platformRows,
    statusRows,
    notPublishedTotal: notPub.length,
    rows,
    tableTotal,
    asOf: formatThaiDateTime(now),
    exportData: {
      file: `publishing-report_${p.start}_${p.end}`,
      columns: ["post", "platforms", "due", "status", "days_late", "blocked_by"],
      rows: rows.map((r) => ({ post: r.title, platforms: r.platforms.map((x) => x.label).join(" / "), due: r.due, status: r.statusLabel, days_late: r.lateDays, blocked_by: r.blocking.join(" / ") })),
    },
    closeHref: reportUrl(PUBLISHING_BASE, p, filters),
  };
}
