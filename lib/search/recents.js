// Global Search "เปิดล่าสุด" (round 82) — server side. Per user, on the server (it
// follows the person across devices): models/UserRecent.js.
//   recordRecent   called AFTER the response (next/server after()) when Task Detail,
//                  Project detail or Content detail is opened. One atomic pipeline
//                  update: the item moves to the front, de-duplicated, ≤ RECENT_KEEP.
//   loadRecents    the newest RECENT_SHOW items the person can STILL open, shaped like
//                  search rows: a deleted item, or one they lost access to, is skipped
//                  (Task Detail: any existing task — round 76.1, standalone Post /
//                  Article included; projects / content: canView of the project).

import "server-only";
import mongoose from "mongoose";
import dbConnect from "@/lib/db";
import { canView } from "@/lib/projects/access";
import { RECENT_SHOW } from "@/lib/search/rules";
import { STANDALONE_LABEL, isStandaloneType } from "@/lib/tasks/standalone";
import { getTaskType, statusStage } from "@/lib/tasks/types";
import Content from "@/models/Content";
import Project from "@/models/Project";
import Task from "@/models/Task";
import UserRecent, { RECENT_KEEP, RECENT_KINDS } from "@/models/UserRecent";

const idOf = (v) => (v ? String(v) : "");
const isId = (v) => /^[a-f0-9]{24}$/i.test(String(v ?? ""));

/** Remember that `viewer` opened `kind` `id` (never throws: a failure only loses a recent). */
export async function recordRecent(viewer, kind, id) {
  if (!viewer || !RECENT_KINDS.includes(kind) || !isId(id)) return;
  try {
    await dbConnect();
    const item = { kind, id: new mongoose.Types.ObjectId(id), at: new Date() };
    await UserRecent.updateOne(
      { user: viewer.id },
      [
        {
          $set: {
            items: {
              $slice: [
                {
                  $concatArrays: [
                    [item],
                    { $filter: { input: { $ifNull: ["$items", []] }, cond: { $not: [{ $and: [{ $eq: ["$$this.kind", kind] }, { $eq: ["$$this.id", item.id] }] }] } } },
                  ],
                },
                RECENT_KEEP,
              ],
            },
          },
        },
      ],
      // Mongoose 9: an aggregation-pipeline update must be allowed explicitly.
      { upsert: true, updatePipeline: true }
    );
  } catch (err) {
    console.error(`[recents] record failed: ${err?.message ?? "error"}`);
  }
}

/** The newest openable recents as palette rows (≤ RECENT_SHOW). */
export async function loadRecents(viewer) {
  if (!viewer) return [];
  await dbConnect();
  const doc = await UserRecent.findOne({ user: viewer.id }).lean();
  const items = doc?.items ?? [];
  if (!items.length) return [];
  const ids = (k) => items.filter((i) => i.kind === k).map((i) => i.id);
  const [tasks, contents] = await Promise.all([
    Task.find({ _id: { $in: ids("task") } }).select("title type project folderId").lean(),
    Content.find({ _id: { $in: ids("content") } }).select("name project").lean(),
  ]);
  const projectIds = [...new Set([...ids("project").map(idOf), ...tasks.map((t) => idOf(t.project)), ...contents.map((c) => idOf(c.project))].filter(Boolean))];
  const projects = projectIds.length ? await Project.find({ _id: { $in: projectIds } }).select("name owner members status").lean() : [];
  const projectById = new Map(projects.map((p) => [idOf(p._id), p]));
  const taskById = new Map(tasks.map((t) => [idOf(t._id), t]));
  const contentById = new Map(contents.map((c) => [idOf(c._id), c]));

  // Counts for the rows that will show (project: content + tasks; content: done / total).
  const shownProjects = items.filter((i) => i.kind === "project").map((i) => i.id);
  const shownContents = items.filter((i) => i.kind === "content").map((i) => i.id);
  const [pContent, pTasks, cTasks] = await Promise.all([
    shownProjects.length ? Content.aggregate([{ $match: { project: { $in: shownProjects } } }, { $group: { _id: "$project", n: { $sum: 1 } } }]) : [],
    shownProjects.length ? Task.aggregate([{ $match: { project: { $in: shownProjects } } }, { $group: { _id: "$project", n: { $sum: 1 } } }]) : [],
    shownContents.length ? Task.find({ content: { $in: shownContents } }).select("content type status").lean() : [],
  ]);
  const nContent = new Map(pContent.map((r) => [idOf(r._id), r.n]));
  const nTasks = new Map(pTasks.map((r) => [idOf(r._id), r.n]));
  const prog = new Map();
  for (const t of cTasks) {
    const stage = statusStage(t.type, t.status);
    if (!stage) continue;
    const x = prog.get(idOf(t.content)) ?? { done: 0, total: 0 };
    x.total += 1;
    if (stage === "done") x.done += 1;
    prog.set(idOf(t.content), x);
  }

  const out = [];
  for (const i of items) {
    if (out.length >= RECENT_SHOW) break;
    const id = idOf(i.id);
    if (i.kind === "task") {
      const t = taskById.get(id);
      if (!t) continue;
      const p = t.project ? projectById.get(idOf(t.project)) : null;
      if (t.project ? !p : !isStandaloneType(t.type)) continue; // Task Detail opens any existing task (76.1)
      out.push({
        kind: "task",
        id,
        title: t.title,
        type: t.type,
        subtitle: [getTaskType(t.type)?.label ?? t.type, t.folderId, p ? p.name : STANDALONE_LABEL].filter(Boolean).join(" · "),
        href: `/all-tasks?task=${id}`,
      });
    } else if (i.kind === "project") {
      const p = projectById.get(id);
      if (!p || !canView(viewer, p)) continue;
      out.push({ kind: "project", id, title: p.name, subtitle: `Project · ${nContent.get(id) ?? 0} Content · ${nTasks.get(id) ?? 0} Task`, href: `/projects/${id}` });
    } else {
      const c = contentById.get(id);
      const p = c ? projectById.get(idOf(c.project)) : null;
      if (!c || !p || !canView(viewer, p)) continue;
      const x = prog.get(id) ?? { done: 0, total: 0 };
      out.push({ kind: "content", id, title: c.name, subtitle: `Content · ${p.name} · ${x.done}/${x.total} Tasks`, href: `/projects/${idOf(c.project)}/content/${id}` });
    }
  }
  return out;
}
