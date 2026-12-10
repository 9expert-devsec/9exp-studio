// Article Management read model (round 63) — server only. Every Article the
// viewer may see, in and out of projects:
//   - in a project: the All Tasks rule (lib/projects/access.js
//     visibleProjectsFilter — members see their own projects, Manager /
//     superadmin all);
//   - standalone (no project): everyone (the menu is open to every signed-in user).
// ยกเลิก is left out (the page hides that group). Filters: lib/tasks/articleFilters.js.

import "server-only";
import mongoose from "mongoose";
import Project from "@/models/Project";
import Task from "@/models/Task";
import TaskOption from "@/models/TaskOption";
import User from "@/models/User";
import { listedProjectsFilter } from "@/lib/projects/access";
import { archiveFilter, liveFilter } from "@/lib/archive/scope";
import { formatThaiDay } from "@/lib/projects/format";
import { loadUsers } from "@/lib/projects/queries";
import { assetReadiness } from "./assets";
import { bkkDayKey } from "./allTasksFilters";
import { ARTICLES_MAX, assetsCell, groupArticles, monthLabel, monthWindow } from "./articleFilters";
import { normalizeRelated } from "./related";
import { NO_PROJECT, STANDALONE_LABEL } from "./standalone";
import { statusInfo } from "./types";

const idOf = (v) => (v ? String(v) : "");
const oid = (id) => new mongoose.Types.ObjectId(String(id));
const escapeRegex = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
/** A stored id field may hold an ObjectId or (older writes) its string. */
export const idIn = (id) => ({ $in: [oid(id), String(id)] });

/** Project clause: visible projects + standalone, or the one picked in the filter. */
export function scopeClause(visibleIds, project) {
  if (project === NO_PROJECT) return { project: null };
  if (project) return { project: { $in: visibleIds.filter((id) => idOf(id) === project) } };
  return { $or: [{ project: { $in: visibleIds } }, { project: null }] };
}

/**
 * The page data for parsed filters `f`.
 * @returns {Promise<{ groups: object[], total: number, truncated: boolean,
 *   options: { writers: object[], types: object[], projects: object[], months: object[] } }>}
 */
export async function loadArticleManagement(viewer, f) {
  // Round 97: the "Archive" toggle (?archive=1) shows ONLY archive articles; off shows only live ones.
  const mode = f.archive ? archiveFilter() : liveFilter();
  const projects = await Project.find(listedProjectsFilter(viewer, { archive: !!f.archive })).select("name icon").lean();
  const visibleIds = projects.map((p) => p._id);
  // Everything this viewer may see (filter options come from it, not from the filtered rows).
  const visible = { $and: [{ type: "article" }, { status: { $ne: "cancelled" } }, scopeClause(visibleIds, ""), mode] };

  const and = [mode, { type: "article" }, { status: { $ne: "cancelled" } }, scopeClause(visibleIds, f.project)];
  if (f.writer) and.push({ assignee: idIn(f.writer) });
  if (f.mine) and.push({ assignee: idIn(viewer.idStr) });
  if (f.atype) and.push({ "details.articleType": idIn(f.atype) });
  const win = monthWindow(f.month);
  if (win) and.push({ dueAt: { $gte: win.from, $lt: win.to } });
  if (f.q) {
    const rx = new RegExp(escapeRegex(f.q), "i");
    const writers = await User.find({ name: rx }).select("_id").limit(200).lean();
    and.push({
      $or: [
        { title: rx },
        { "details.related.snapshot.name": rx },
        { "details.related.snapshot.code": rx },
        // Legacy related snapshots (before round 28).
        { "details.relatedCourse.name": rx },
        { "details.relatedProgram.name": rx },
        { "details.relatedSkill.name": rx },
        ...(writers.length ? [{ assignee: { $in: writers.map((u) => u._id) } }] : []),
      ],
    });
  }

  const [docs, writerIds, monthRows, types] = await Promise.all([
    Task.find({ $and: and })
      .select("title status project assignee dueAt details.articleType details.related details.relatedCourse details.relatedProgram details.relatedSkill details.relatedAssets")
      .sort({ dueAt: 1, _id: 1 })
      .limit(ARTICLES_MAX + 1)
      .lean(),
    Task.distinct("assignee", visible),
    Task.aggregate([
      { $match: { ...visible, dueAt: { $ne: null } } },
      { $group: { _id: { $dateToString: { format: "%Y-%m", date: "$dueAt", timezone: "+07:00" } } } },
      { $sort: { _id: -1 } },
      { $limit: 36 },
    ]),
    TaskOption.find({ list: "article_type" }).select("label active order").sort({ order: 1, label: 1 }).lean(),
  ]);
  const truncated = docs.length > ARTICLES_MAX;
  if (truncated) docs.length = ARTICLES_MAX;

  // Related Assets readiness (one read for every row's assets).
  const assetIds = [...new Set(docs.flatMap((t) => (t.details?.relatedAssets ?? []).map(idOf)))].filter(Boolean);
  const [assets, users, writers] = await Promise.all([
    assetIds.length ? Task.find({ _id: { $in: assetIds } }).select("type status title").lean() : [],
    loadUsers(docs.map((t) => t.assignee).filter(Boolean)),
    loadUsers(writerIds.filter(Boolean)),
  ]);
  const assetById = new Map(assets.map((a) => [idOf(a._id), a]));
  const projectById = new Map(projects.map((p) => [idOf(p._id), p]));
  const typeLabel = new Map(types.map((o) => [idOf(o._id), o.label]));
  const todayYear = bkkDayKey(Date.now()).slice(0, 4);

  const rows = docs.map((t) => {
    const d = t.details ?? {};
    const info = statusInfo("article", t.status);
    const related = normalizeRelated(d).related;
    const readiness = assetReadiness((d.relatedAssets ?? []).map((id) => assetById.get(idOf(id))).filter(Boolean));
    const dueKey = t.dueAt ? bkkDayKey(t.dueAt) : "";
    const project = t.project ? projectById.get(idOf(t.project)) : null;
    return {
      id: idOf(t._id),
      title: t.title,
      articleType: d.articleType ? (typeLabel.get(idOf(d.articleType)) ?? null) : null,
      projectName: t.project ? (project?.name ?? "") : null,
      standalone: !t.project,
      writer: t.assignee ? (users.get(idOf(t.assignee)) ?? { name: "Unknown account", avatarUrl: null }) : null,
      related: related?.snapshot?.name || null,
      assets: assetsCell(readiness),
      dueLabel: dueKey ? formatThaiDay(dueKey, { weekday: false, year: dueKey.slice(0, 4) !== todayYear }) : "",
      status: t.status,
      statusLabel: info.label,
      group: info.group,
    };
  });

  return {
    groups: groupArticles(rows).map((g) => ({ ...g, label: statusInfo("article", g.key).label, group: statusInfo("article", g.key).group })),
    total: rows.length,
    truncated,
    options: {
      writers: [...writers.values()].map((u) => ({ id: u.id, label: u.name })).sort((a, b) => a.label.localeCompare(b.label, "th")),
      // Round 98: inactive article types only with the Archive switch on (live lists stay as they were).
      types: types.filter((o) => f.archive || o.active !== false).map((o) => ({ id: idOf(o._id), label: o.label })),
      projects: [
        { id: NO_PROJECT, label: STANDALONE_LABEL },
        ...[...projects].sort((a, b) => (a.name ?? "").localeCompare(b.name ?? "", "th")).map((p) => ({ id: idOf(p._id), label: p.name })),
      ],
      months: monthRows.map((m) => m._id).filter(Boolean).map((m) => ({ id: m, label: monthLabel(m) })),
    },
  };
}
