// Global Search (round 82) — server side. Every result is something the viewer can
// OPEN without a 403 / 404, by the SAME rules the pages use:
//   Projects        visibleProjectsFilter (the Projects list: admin = all, else owner / member)
//   Content         content of those projects (Content detail = canView of its project)
//   Tasks           the All Tasks list rule: tasks of the visible projects + standalone
//                   Post / Article tasks (everyone). Task Detail itself would open any
//                   task read-only (round 76.1); search follows the LIST rule, so the
//                   footer note "แสดงเฉพาะงานในโปรเจกต์ที่คุณมีสิทธิ์" holds.
//   Content Library every signed-in user sees the whole library (lib/library) → all items
//   หลักสูตร         MSDB mirror rows (active) with ≥ 1 related task the viewer can see
//                   (the count is of those tasks); opens All Tasks ?rel=<refId>
// Matching: case-insensitive substring (escaped) on project name · content name ·
// task title + Folder ID · library title + Folder ID · course code + name
// (msdb_refs.searchText). Substring is required ("2611-0" inside a Folder ID, Thai
// titles without word breaks), which a text index can't do; every query is first
// narrowed by indexed fields (project $in the visible ids, type / status, active) and
// the collections are small (hundreds to a few thousand rows), so a regex scan over
// that slice is cheap. ONE call returns every group + its count.

import "server-only";
import { isArchived, liveFilter } from "@/lib/archive/scope";
import mongoose from "mongoose";
import dbConnect from "@/lib/db";
import { canAddContent, visibleProjectsFilter } from "@/lib/projects/access";
import { formatThaiDayTime, formatThaiDay } from "@/lib/projects/format";
import { escapeRegex } from "@/lib/projects/rules";
import { PROJECT_STATUS } from "@/lib/projects/status";
import { libraryMatch } from "@/lib/library/rules";
import { completionStages } from "@/lib/tasks/allTasks";
import { bkkDayKey } from "@/lib/tasks/allTasksFilters";
import { STANDALONE_LABEL } from "@/lib/tasks/standalone";
import { TASK_TYPE_KEYS, getTaskType, statusInfo, statusStage } from "@/lib/tasks/types";
import { ALL_LIMIT, GROUP_KEYS, QUERY_MAX, STATUS_NAMES, TAB_LIMIT, statusKeysForName } from "@/lib/search/rules";
import Content from "@/models/Content";
import MsdbRef from "@/models/MsdbRef";
import Project from "@/models/Project";
import Task from "@/models/Task";
import TaskOption from "@/models/TaskOption";
import User from "@/models/User";

const idOf = (v) => (v ? String(v) : "");
const isId = (v) => /^[a-f0-9]{24}$/i.test(String(v ?? ""));
const oid = (s) => new mongoose.Types.ObjectId(s);
const KIND_LABEL = { public_course: "Course", online_course: "Course", masterclass_course: "Masterclass", program: "Program", skill: "Skill" };

/** Parse the request: q, tab, person (user id), type (task type), status (status name). */
export function parseSearch(sp) {
  const get = (k) => String(sp.get(k) ?? "").trim();
  const tab = get("tab");
  const type = get("type");
  const status = get("status");
  return {
    q: get("q").slice(0, QUERY_MAX),
    tab: GROUP_KEYS.includes(tab) ? tab : "all",
    person: isId(get("person")) ? get("person") : "",
    type: TASK_TYPE_KEYS.includes(type) ? type : "",
    status: STATUS_NAMES.includes(status) ? status : "",
  };
}

/** The projects the viewer may list: [{ _id, name, status, owner, members }]. */
// Round 97: archive projects included (Search shows them with an "Archive" badge, after live ones).
const visibleProjects = (viewer) => Project.find(visibleProjectsFilter(viewer)).select("name status owner members icon archive").lean();

/** A person on a task (assignee, videographers, account presenters, Photo editor) — All Tasks' "who" rule. */
const personClause = (id) => {
  const u = oid(id);
  return {
    $or: [
      { assignee: u },
      { "details.videographers": u },
      { "details.presenters": { $elemMatch: { kind: "user", id: u } } },
      { "details.presentersSecondary": { $elemMatch: { kind: "user", id: u } } },
      { "details.editor": u },
    ],
  };
};

/** Done / total (non-stopped) tasks per content id. */
async function contentProgress(contentIds) {
  if (!contentIds.length) return new Map();
  const rows = await Task.find({ content: { $in: contentIds } }).select("content type status").lean();
  const m = new Map();
  for (const t of rows) {
    const stage = statusStage(t.type, t.status);
    if (!stage) continue;
    const x = m.get(idOf(t.content)) ?? { done: 0, total: 0 };
    x.total += 1;
    if (stage === "done") x.done += 1;
    m.set(idOf(t.content), x);
  }
  return m;
}

/** Content / task counts per project id. */
async function projectCounts(projectIds) {
  if (!projectIds.length) return new Map();
  const [c, t] = await Promise.all([
    Content.aggregate([{ $match: { project: { $in: projectIds } } }, { $group: { _id: "$project", n: { $sum: 1 } } }]),
    Task.aggregate([{ $match: { project: { $in: projectIds } } }, { $group: { _id: "$project", n: { $sum: 1 } } }]),
  ]);
  const m = new Map(projectIds.map((id) => [idOf(id), { content: 0, tasks: 0 }]));
  for (const r of c) m.get(idOf(r._id)).content = r.n;
  for (const r of t) m.get(idOf(r._id)).tasks = r.n;
  return m;
}

const projectRow = (p, counts) => ({
  kind: "project",
  id: idOf(p._id),
  title: p.name,
  subtitle: ["Project", PROJECT_STATUS[p.status]?.label ?? "Open", `${counts?.content ?? 0} Content`].join(" · "),
  href: `/projects/${idOf(p._id)}`,
  archive: isArchived(p),
});
const contentRow = (c, projectName, prog) => ({
  kind: "content",
  id: idOf(c._id),
  title: c.name,
  subtitle: ["Content", projectName, `${prog?.done ?? 0}/${prog?.total ?? 0} Tasks`].join(" · "),
  href: `/projects/${idOf(c.project)}/content/${idOf(c._id)}`,
  archive: isArchived(c),
});

/** Task rows: subtitle per the Figma; Post = "<Platform> · Due 6 Dec · 19:00". */
async function taskRows(tasks, projectName) {
  const userIds = [...new Set(tasks.map((t) => idOf(t.assignee)).filter(Boolean))];
  const platformIds = [...new Set(tasks.filter((t) => t.type === "post").flatMap((t) => [t.details?.platform, ...(t.details?.platforms ?? [])]).filter(Boolean).map(idOf))];
  const [users, platforms] = await Promise.all([
    userIds.length ? User.find({ _id: { $in: userIds } }).select("name").lean() : [],
    platformIds.length ? TaskOption.find({ _id: { $in: platformIds } }).select("label").lean() : [],
  ]);
  const userName = new Map(users.map((u) => [idOf(u._id), u.name]));
  const platformName = new Map(platforms.map((o) => [idOf(o._id), o.label]));
  return tasks.map((t) => {
    const project = t.project ? projectName.get(idOf(t.project)) : STANDALONE_LABEL;
    let subtitle;
    if (t.type === "post") {
      const plat = [t.details?.platform, ...(t.details?.platforms ?? [])].filter(Boolean).map((x) => platformName.get(idOf(x))).filter(Boolean)[0];
      subtitle = [plat, t.dueAt ? `Due ${formatThaiDayTime(t.dueAt)}` : "", t.project ? "" : STANDALONE_LABEL].filter(Boolean).join(" · ") || project;
    } else {
      subtitle = [t.folderId, project, t.assignee ? userName.get(idOf(t.assignee)) : ""].filter(Boolean).join(" · ");
    }
    return {
      kind: "task",
      id: idOf(t._id),
      title: t.title,
      type: t.type,
      typeLabel: getTaskType(t.type)?.label ?? t.type,
      statusLabel: statusInfo(t.type, t.status).label,
      subtitle,
      href: `/all-tasks?task=${idOf(t._id)}`,
      archive: isArchived(t),
    };
  });
}

/** The Mongo clause for the task tokens (person / type / status name). */
function tokenClauses(s) {
  const and = [];
  if (s.type) and.push({ type: s.type });
  if (s.person) and.push(personClause(s.person));
  if (s.status) {
    const by = statusKeysForName(s.status);
    and.push(by.length ? { $or: by.map(({ type, statuses }) => ({ type, status: { $in: statuses } })) } : { _id: null });
  }
  return and;
}

/**
 * The search. @param {object} viewer getProjectViewer() @param {ReturnType<typeof parseSearch>} s
 * @returns {Promise<{ q: string, counts: Record<string, number>, groups: Record<string, object[]> }>}
 */
export async function searchAll(viewer, s) {
  await dbConnect();
  const counts = Object.fromEntries(GROUP_KEYS.map((k) => [k, 0]));
  const groups = Object.fromEntries(GROUP_KEYS.map((k) => [k, []]));
  const hasTokens = !!(s.person || s.type || s.status);
  if (!s.q && !hasTokens) return { q: s.q, counts, groups };
  const limit = (key) => (s.tab === "all" ? ALL_LIMIT : s.tab === key ? TAB_LIMIT : 0);
  const rx = s.q ? new RegExp(escapeRegex(s.q), "i") : null;

  const projects = await visibleProjects(viewer);
  const projectIds = projects.map((p) => p._id);
  const projectName = new Map(projects.map((p) => [idOf(p._id), p.name]));
  const taskScope = { $or: [{ project: { $in: projectIds } }, { project: null, type: { $in: ["post", "article"] } }] };
  const tokens = tokenClauses(s);

  const jobs = [];
  // Projects / Content / Courses: text only (tokens narrow Tasks + Library).
  if (rx) {
    // Round 97: live first, archive after (stable within each).
    const pMatch = projects.filter((p) => rx.test(p.name ?? "")).sort((a, b) => Number(isArchived(a)) - Number(isArchived(b)));
    counts.projects = pMatch.length;
    if (limit("projects")) {
      const shown = pMatch.slice(0, limit("projects"));
      jobs.push(projectCounts(shown.map((p) => p._id)).then((pc) => (groups.projects = shown.map((p) => projectRow(p, pc.get(idOf(p._id)))))));
    }
    const cMatch = { project: { $in: projectIds }, name: rx };
    jobs.push(Content.countDocuments(cMatch).then((n) => (counts.content = n)));
    if (limit("content"))
      jobs.push(
        Content.find(cMatch)
          .select("name project archive")
          .sort({ archive: 1, updatedAt: -1 }) // round 97: live (missing / false) before archive
          .limit(limit("content"))
          .lean()
          .then(async (rows) => {
            const prog = await contentProgress(rows.map((c) => c._id));
            groups.content = rows.map((c) => contentRow(c, projectName.get(idOf(c.project)) ?? "—", prog.get(idOf(c._id))));
          })
      );
    jobs.push(searchCourses(s.q, projectIds, s.tab === "courses" ? TAB_LIMIT : ALL_LIMIT).then((r) => {
      counts.courses = r.total;
      groups.courses = limit("courses") ? r.rows : [];
    }));
  }

  // Tasks: visible scope + text (title / Folder ID) + tokens.
  const tMatch = { $and: [taskScope, ...(rx ? [{ $or: [{ title: rx }, { folderId: rx }] }] : []), ...tokens] };
  jobs.push(Task.countDocuments(tMatch).then((n) => (counts.tasks = n)));
  if (limit("tasks"))
    jobs.push(
      Task.find(tMatch)
        .select("title type status project assignee folderId dueAt details.platform details.platforms archive")
        .sort({ archive: 1, updatedAt: -1 }) // round 97: live before archive
        .limit(limit("tasks"))
        .lean()
        .then(async (rows) => (groups.tasks = await taskRows(rows, projectName)))
    );

  // Library: the whole library; type / person tokens where meaningful (status: library items are final anyway).
  const libTokens = [];
  if (s.type) libTokens.push({ type: s.type });
  if (s.person) libTokens.push(personClause(s.person));
  const lMatch = { $and: [libraryMatch(), ...(rx ? [{ $or: [{ title: rx }, { folderId: rx }] }] : []), ...libTokens, ...(s.status ? tokenClauses({ status: s.status }) : [])] };
  jobs.push(Task.countDocuments(lMatch).then((n) => (counts.library = n)));
  if (limit("library"))
    jobs.push(
      Task.aggregate([{ $match: lMatch }, { $sort: { archive: 1, updatedAt: -1 } }, { $limit: limit("library") }, ...completionStages, { $project: { title: 1, type: 1, folderId: 1, _doneAt: 1, archive: 1 } }]).then(
        (rows) =>
          (groups.library = rows.map((t) => ({
            kind: "library",
            id: idOf(t._id),
            title: t.title,
            type: t.type,
            subtitle: [getTaskType(t.type)?.label ?? t.type, t.folderId, t._doneAt ? `เสร็จ ${formatThaiDay(bkkDayKey(t._doneAt), { weekday: false, year: true })}` : ""].filter(Boolean).join(" · "),
            href: `/library?item=${idOf(t._id)}`,
            archive: isArchived(t),
          })))
      )
    );

  await Promise.all(jobs);
  return { q: s.q, counts, groups };
}

/** Courses / programs / skills matching `q`, with ≥ 1 related task in the viewer's scope. */
async function searchCourses(q, projectIds, max) {
  const refs = await MsdbRef.find({ active: true, searchText: new RegExp(escapeRegex(q.toLowerCase())) }).select("kind msdbId code name").limit(200).lean();
  if (!refs.length) return { total: 0, rows: [] };
  const ids = refs.map((r) => r.msdbId);
  // Round 97: live tasks only — the row links to All Tasks, which never lists archive.
  const scope = { $and: [{ $or: [{ project: { $in: projectIds } }, { project: null, type: { $in: ["post", "article"] } }] }, liveFilter()] };
  const counted = await Task.aggregate([
    { $match: { $and: [scope, { $or: [{ "details.related.refId": { $in: ids } }, { "details.relatedCourse.id": { $in: ids } }, { "details.relatedProgram.id": { $in: ids } }, { "details.relatedSkill.id": { $in: ids } }] }] } },
    { $project: { ref: { $ifNull: ["$details.related.refId", { $ifNull: ["$details.relatedCourse.id", { $ifNull: ["$details.relatedProgram.id", "$details.relatedSkill.id"] }] }] } } },
    { $group: { _id: "$ref", n: { $sum: 1 } } },
  ]);
  const n = new Map(counted.map((r) => [String(r._id), r.n]));
  const withTasks = refs.filter((r) => n.get(r.msdbId)).sort((a, b) => n.get(b.msdbId) - n.get(a.msdbId) || a.name.localeCompare(b.name));
  return {
    total: withTasks.length,
    rows: withTasks.slice(0, max).map((r) => ({
      kind: "course",
      id: r.msdbId,
      title: r.name || r.code,
      subtitle: `${KIND_LABEL[r.kind] ?? "Course"} · ${n.get(r.msdbId)} งานที่เกี่ยวข้อง → กดเพื่อดูงานทั้งหมด`,
      href: `/all-tasks?rel=${encodeURIComponent(r.msdbId)}`,
    })),
  };
}

/** "สร้าง Task ใหม่" → content the viewer may add tasks to (visible, project not cancelled). */
export async function searchContentTargets(viewer, q) {
  await dbConnect();
  const projects = (await visibleProjects(viewer)).filter((p) => canAddContent(viewer, p));
  const projectName = new Map(projects.map((p) => [idOf(p._id), p.name]));
  const match = { project: { $in: projects.map((p) => p._id) }, ...(q ? { name: new RegExp(escapeRegex(q.slice(0, QUERY_MAX)), "i") } : {}) };
  const rows = await Content.find(match).select("name project").sort({ updatedAt: -1 }).limit(20).lean();
  const prog = await contentProgress(rows.map((c) => c._id));
  return rows.map((c) => ({ ...contentRow(c, projectName.get(idOf(c.project)) ?? "—", prog.get(idOf(c._id))), href: `/projects/${idOf(c.project)}/content/${idOf(c._id)}?newTask=1` }));
}

/** "@…" suggestions: active Studio members. */
export async function searchPeople(q) {
  await dbConnect();
  const rx = q ? new RegExp(escapeRegex(q.slice(0, 50)), "i") : null;
  const rows = await User.find({ isActive: true, ...(rx ? { $or: [{ name: rx }, { email: rx }] } : {}) }).select("name avatar.url").sort({ name: 1 }).limit(8).lean();
  return rows.map((u) => ({ id: idOf(u._id), name: u.name, avatarUrl: u.avatar?.url ?? null }));
}


/** All Tasks ?rel= chip text: "Course · Power BI Desktop" (or the bare id when unknown). */
export async function relatedLabel(refId) {
  if (!refId) return "";
  await dbConnect();
  const r = await MsdbRef.findOne({ msdbId: refId }).select("kind code name").lean();
  return r ? `${KIND_LABEL[r.kind] ?? "Course"} · ${r.name || r.code}` : refId;
}
