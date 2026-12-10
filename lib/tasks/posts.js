// Post Management read model (round 64) — server only. Every Post the viewer may
// see, in and out of projects (the round-63 rule: lib/tasks/articles.js
// scopeClause — visible projects by the All Tasks rule + standalone for
// everyone). URL state and pure rules: lib/tasks/postFilters.js.
//   calendar (month / week)  posts whose Due falls in the drawn days, after the
//                            calendar filters (Platform, โปรเจกต์, สถานะ, เฉพาะของฉัน);
//                            stat cards count the period (month / week) from them
//   table                    every post but ยกเลิก, after the table filters, grouped by status

import "server-only";
import { connection } from "next/server";
import Project from "@/models/Project";
import Task from "@/models/Task";
import TaskOption from "@/models/TaskOption";
import User from "@/models/User";
import { STANDALONE_PROJECT, canEditTask, listedProjectsFilter } from "@/lib/projects/access";
import { archiveFilter, liveFilter } from "@/lib/archive/scope";
import { formatThaiDayTime } from "@/lib/projects/format";
import { loadUsers } from "@/lib/projects/queries";
import { assetReadiness } from "./assets";
import { addDays, bkkDayKey, bkkDayStart } from "./allTasksFilters";
import { assetsCell, monthLabel, monthWindow } from "./articleFilters";
import { idIn, scopeClause } from "./articles";
import { LOCKED_POST_STATUSES, POSTS_MAX, POST_GROUPS, bkkTime, groupPosts, postPeriod, postStats } from "./postFilters";
import { NO_PROJECT, STANDALONE_LABEL } from "./standalone";
import { statusInfo } from "./types";

const idOf = (v) => (v ? String(v) : "");
const escapeRegex = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Today's Bangkok day, per request (after connection(): never prerendered). */
export async function postsToday() {
  await connection();
  return bkkDayKey(Date.now());
}

/** A post's platform ids: details.platform, plus a legacy details.platforms list. */
const platformIdsOf = (d) => [...new Set([d?.platform, ...(Array.isArray(d?.platforms) ? d.platforms : [])].filter(Boolean).map(idOf))];

const platformClause = (id) => ({ $or: [{ "details.platform": idIn(id) }, { "details.platforms": idIn(id) }] });

/**
 * Round 97: the "Archive" toggle (?archive=1) shows ONLY archive posts (their archive
 * projects in the picker); off (the default) shows only live ones — never mixed.
 */
const modeClause = (archive) => (archive ? archiveFilter() : liveFilter());

/** Shared: visible projects, the filter options, and the option lookups. */
async function basics(viewer, archive = false) {
  const projects = await Project.find(listedProjectsFilter(viewer, { archive })).select("name icon owner members status").lean();
  const visibleIds = projects.map((p) => p._id);
  const visible = { $and: [{ type: "post" }, { status: { $ne: "cancelled" } }, scopeClause(visibleIds, ""), modeClause(archive)] };
  const [platforms, postTypes, monthRows] = await Promise.all([
    TaskOption.find({ list: "platform" }).select("label icon active order").sort({ order: 1, label: 1 }).lean(),
    TaskOption.find({ list: "post_type" }).select("label active order").sort({ order: 1, label: 1 }).lean(),
    Task.aggregate([
      { $match: { ...visible, dueAt: { $ne: null } } },
      { $group: { _id: { $dateToString: { format: "%Y-%m", date: "$dueAt", timezone: "+07:00" } } } },
      { $sort: { _id: -1 } },
      { $limit: 36 },
    ]),
  ]);
  const platformById = new Map(platforms.map((o) => [idOf(o._id), { id: idOf(o._id), label: o.label, icon: o.icon ?? null }]));
  const options = {
    // Chips / filter: the active platforms (a filtered inactive one stays listed by its row).
    platforms: platforms.filter((o) => o.active).map((o) => platformById.get(idOf(o._id))),
    // Round 98: inactive post types (e.g. the AppSheet import's archive-only ones) only with the Archive switch on.
    postTypes: postTypes.filter((o) => archive || o.active !== false).map((o) => ({ id: idOf(o._id), label: o.label })),
    projects: [
      { id: NO_PROJECT, label: STANDALONE_LABEL },
      ...[...projects].sort((a, b) => (a.name ?? "").localeCompare(b.name ?? "", "th")).map((p) => ({ id: idOf(p._id), label: p.name })),
    ],
    months: monthRows.map((m) => m._id).filter(Boolean).map((m) => ({ id: m, label: monthLabel(m) })),
  };
  return { projects, visibleIds, platformById, postTypes, options };
}

const projectOf = (t, projectById) => (t.project ? projectById.get(idOf(t.project)) : STANDALONE_PROJECT);

/**
 * Calendar data: { todayKey, anchor, period, stats, items, truncated, options }.
 * items: { id, title, dueKey, time, status, statusLabel, platforms, canDrag }.
 */
export async function loadPostCalendar(viewer, f, todayKey) {
  const { projects, visibleIds, platformById, options } = await basics(viewer, f.archive);
  const period = postPeriod(f.view, f.anchor);
  const and = [
    modeClause(f.archive),
    { type: "post" },
    { status: { $in: f.statuses } },
    scopeClause(visibleIds, f.project),
    { dueAt: { $gte: bkkDayStart(period.grid.start), $lt: bkkDayStart(addDays(period.grid.end, 1)) } },
  ];
  if (f.platform) and.push(platformClause(f.platform));
  if (f.mine) and.push({ assignee: idIn(viewer.idStr) });
  const docs = await Task.find({ $and: and })
    .select("title status project assignee createdBy dueAt details.platform details.platforms")
    .sort({ dueAt: 1, _id: 1 })
    .limit(POSTS_MAX + 1)
    .lean();
  const truncated = docs.length > POSTS_MAX;
  if (truncated) docs.length = POSTS_MAX;
  const projectById = new Map(projects.map((p) => [idOf(p._id), p]));

  const items = docs.map((t) => {
    const project = projectOf(t, projectById);
    return {
      id: idOf(t._id),
      title: t.title,
      dueKey: bkkDayKey(t.dueAt),
      time: bkkTime(t.dueAt),
      status: t.status,
      statusLabel: statusInfo("post", t.status).label,
      platforms: platformIdsOf(t.details).map((id) => platformById.get(id) ?? { id, label: "—", icon: null }),
      // Drag = Edit right (the reschedule action re-checks), never once published / cancelled.
      canDrag: !!project && canEditTask(viewer, project, t) && !LOCKED_POST_STATUSES.includes(t.status),
    };
  });
  return { todayKey, anchor: f.anchor, period, stats: postStats(items, period.stats), items, truncated, options };
}

/**
 * Table data: { groups, total, truncated, options }; rows: { id, title, postType,
 * projectName, standalone, platforms, assignee, assets, dueLabel, status, statusLabel, group }.
 */
export async function loadPostTable(viewer, f) {
  const { projects, visibleIds, platformById, postTypes, options } = await basics(viewer, f.archive);
  const and = [modeClause(f.archive), { type: "post" }, { status: { $ne: "cancelled" } }, scopeClause(visibleIds, f.project)];
  if (f.platform) and.push(platformClause(f.platform));
  if (f.ptype) and.push({ "details.workType": idIn(f.ptype) });
  if (f.mine) and.push({ assignee: idIn(viewer.idStr) });
  const win = monthWindow(f.month);
  if (win) and.push({ dueAt: { $gte: win.from, $lt: win.to } });
  if (f.q) {
    const rx = new RegExp(escapeRegex(f.q), "i");
    const people = await User.find({ name: rx }).select("_id").limit(200).lean();
    and.push({
      $or: [
        { title: rx },
        { "details.related.snapshot.name": rx },
        { "details.related.snapshot.code": rx },
        { "details.relatedCourse.name": rx },
        { "details.relatedProgram.name": rx },
        { "details.relatedSkill.name": rx },
        ...(people.length ? [{ assignee: { $in: people.map((u) => u._id) } }] : []),
      ],
    });
  }
  const docs = await Task.find({ $and: and })
    .select("title status project assignee dueAt details.platform details.platforms details.workType details.relatedAssets")
    .sort({ dueAt: 1, _id: 1 })
    .limit(POSTS_MAX + 1)
    .lean();
  const truncated = docs.length > POSTS_MAX;
  if (truncated) docs.length = POSTS_MAX;

  const assetIds = [...new Set(docs.flatMap((t) => (t.details?.relatedAssets ?? []).map(idOf)))].filter(Boolean);
  const [assets, users] = await Promise.all([
    assetIds.length ? Task.find({ _id: { $in: assetIds } }).select("type status title").lean() : [],
    loadUsers(docs.map((t) => t.assignee).filter(Boolean)),
  ]);
  const assetById = new Map(assets.map((a) => [idOf(a._id), a]));
  const projectById = new Map(projects.map((p) => [idOf(p._id), p]));
  // Post Type label (the post_type list; a legacy id of another list shows "—").
  const typeLabel = new Map(postTypes.map((o) => [idOf(o._id), o.label]));

  const rows = docs.map((t) => {
    const d = t.details ?? {};
    const info = statusInfo("post", t.status);
    const readiness = assetReadiness((d.relatedAssets ?? []).map((id) => assetById.get(idOf(id))).filter(Boolean));
    return {
      id: idOf(t._id),
      title: t.title,
      postType: d.workType ? (typeLabel.get(idOf(d.workType)) ?? null) : null,
      projectName: t.project ? (projectById.get(idOf(t.project))?.name ?? "") : null,
      standalone: !t.project,
      platforms: platformIdsOf(d).map((id) => platformById.get(id) ?? { id, label: "—", icon: null }),
      assignee: t.assignee ? (users.get(idOf(t.assignee)) ?? { name: "Unknown account", avatarUrl: null }) : null,
      assets: assetsCell(readiness),
      dueLabel: t.dueAt ? formatThaiDayTime(t.dueAt) : "",
      status: t.status,
      statusLabel: info.label,
      group: info.group,
    };
  });
  return {
    groups: groupPosts(rows).map((g) => ({ ...g, label: statusInfo("post", g.key).label })),
    groupDefaults: POST_GROUPS,
    total: rows.length,
    truncated,
    options,
  };
}
