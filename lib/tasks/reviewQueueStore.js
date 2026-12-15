// Review Queue read model (round 70). Server only. Tab rules are pure in
// lib/tasks/reviewQueue.js; the data is the round-46 review cycles
// (models/TaskReview.js) — read here, written only by
// app/(app)/projects/review-actions.js.
//
// Loads the cycles that can appear in any of the viewer's tabs (every open cycle,
// the ones they submitted — plus every cycle of those tasks, so "newest per task"
// is decided correctly — and the ones they decided), then shapes the selected tab.
// The review data is small (one document per Submit), so search / filters / sort
// run in memory.

import "server-only";
import { isArchived } from "@/lib/archive/scope";
import dbConnect from "@/lib/db";
import { formatThaiDateTime } from "@/lib/projects/format";
import { loadUsers, unknownUser } from "@/lib/projects/queries";
import {
  allOpen,
  heldItem,
  nextCycleItemId,
  nextItemId,
  overallResult,
  pendingForMe,
  reviewedByMe,
  selectItemId,
  sentByMe,
  tabItems,
  verdictOptions,
  waitLabel,
  sentLabel,
} from "@/lib/tasks/reviewQueue";
import { pendingForViewer, sectionLabel } from "@/lib/tasks/reviews";
import { sectionViews } from "@/lib/tasks/reviewSectionView";
import Content from "@/models/Content";
import Project from "@/models/Project";
import Task from "@/models/Task";
import TaskReview from "@/models/TaskReview";

const id = (v) => (v ? String(v) : "");
const pad2 = (n) => String(n ?? "").padStart(2, "0");
const norm = (s) => String(s ?? "").toLocaleLowerCase("th");

async function byIds(Model, ids, select) {
  const list = [...new Set(ids.filter(Boolean).map(String))];
  if (!list.length) return new Map();
  const rows = await Model.find({ _id: { $in: list } }).select(select).lean();
  return new Map(rows.map((r) => [String(r._id), r]));
}

async function loadCycles(me) {
  const base = await TaskReview.find({ $or: [{ status: "open" }, { submittedBy: me }, { "sections.decidedBy": me }] }).lean();
  const mineTasks = [...new Set(base.filter((c) => id(c.submittedBy) === id(me)).map((c) => id(c.task)))];
  const more = mineTasks.length ? await TaskReview.find({ task: { $in: mineTasks } }).lean() : [];
  const all = new Map([...base, ...more].map((c) => [id(c._id), c]));
  return [...all.values()];
}

/**
 * @param {{ id: unknown, idStr: string, isAdmin: boolean }} viewer  getProjectViewer()
 * @param {ReturnType<import("./reviewQueue.js").parseQueueParams>} p
 */
export async function loadReviewQueue(viewer, p) {
  await dbConnect();
  const me = viewer.idStr;
  const full = !!viewer.isAdmin;
  const now = new Date();
  const cycles = await loadCycles(viewer.id);

  const counts = {
    mine: pendingForMe(cycles, me).length,
    sent: sentByMe(cycles, me, now).length,
    reviewed: reviewedByMe(cycles, me).length,
    ...(full ? { all: allOpen(cycles).length } : {}),
  };
  const rows = tabItems(p.tab, cycles, me, now);
  const held = p.tab === "mine" ? heldItem(p.item, rows, cycles, { fullAccess: full }) : null;
  const raw = held ? [...rows, held] : rows;

  const tasks = await byIds(Task, raw.map((x) => x.cycle.task), "title type number folderId project content status archive");
  // Round 97: archive tasks never appear (the import creates no reviews; belt and braces).
  const live = raw.filter((x) => tasks.has(id(x.cycle.task)) && !isArchived(tasks.get(id(x.cycle.task))));
  const [projects, contents] = await Promise.all([
    byIds(Project, live.map((x) => tasks.get(id(x.cycle.task)).project), "name"),
    byIds(Content, live.map((x) => tasks.get(id(x.cycle.task)).content), "name"),
  ]);

  let items = live.map(({ itemId, cycle, section }) => {
    const t = tasks.get(id(cycle.task));
    const kinds = (cycle.sections ?? []).map((s) => ({ key: s.key, label: sectionLabel(t.type, s.key), verdict: s.verdict }));
    const others = (cycle.sections ?? []).filter((s) => s.key !== section && s.verdict === "pass").map((s) => sectionLabel(t.type, s.key));
    const lastDecided = Math.max(0, ...(cycle.sections ?? []).map((s) => (s.decidedAt ? new Date(s.decidedAt).getTime() : 0)));
    return {
      itemId,
      held: !!held && itemId === held.itemId, // detail pane only
      cycleId: id(cycle._id),
      section,
      taskId: id(t._id),
      title: t.title,
      type: t.type,
      code: t.folderId || `TASK ${pad2(t.number)}`,
      projectName: projects.get(id(t.project))?.name ?? "—",
      cycleNo: cycle.cycleNo,
      status: cycle.status,
      submittedTs: new Date(cycle.submittedAt).getTime(),
      recentTs: Math.max(new Date(cycle.submittedAt).getTime(), lastDecided),
      wait: waitLabel(cycle.submittedAt, now),
      sent: sentLabel(cycle.submittedAt, now),
      kinds,
      myKind: section ? sectionLabel(t.type, section) : null,
      otherPassed: section ? others : [],
    };
  });

  if (p.q) {
    const q = norm(p.q);
    items = items.filter((i) => i.held || [i.title, i.code, i.projectName].some((v) => norm(v).includes(q)));
  }
  if (p.type) items = items.filter((i) => i.held || i.type === p.type);
  if (p.status) items = items.filter((i) => i.status === p.status);
  const key = p.tab === "reviewed" ? "recentTs" : "submittedTs";
  items.sort((a, b) => (p.sort === "recent" ? b[key] - a[key] : a[key] - b[key]) || a.title.localeCompare(b.title, "en"));

  // `ids` keeps the held round in its sorted place, so "next" is the row after it.
  const ids = items.map((i) => i.itemId);
  const selectedId = selectItemId(ids, p.item);
  const titleOf = new Map(items.map((i) => [i.itemId, i.title]));
  const detail = selectedId ? await loadDetail(items.find((i) => i.itemId === selectedId), { cycles, tasks, projects, contents, viewer, p, ids, titleOf }) : null;
  return { counts, items: items.filter((i) => !i.held), selectedId, detail };
}

async function loadDetail(item, { cycles, tasks, projects, contents, viewer, p, ids, titleOf }) {
  const t = tasks.get(item.taskId);
  const cycle = cycles.find((c) => id(c._id) === item.cycleId);
  // Every cycle of this task (the history may include rounds outside the viewer's tabs).
  const taskCycles = await TaskReview.find({ task: t._id }).sort({ cycleNo: -1 }).lean();
  const earlier = taskCycles.filter((c) => c.cycleNo < cycle.cycleNo && c.status !== "withdrawn");
  const people = [
    cycle.submittedBy,
    ...cycle.sections.flatMap((s) => [s.reviewerId, s.decidedBy]),
    ...earlier.flatMap((c) => c.sections.flatMap((s) => [s.reviewerId, s.decidedBy])),
  ];
  const users = await loadUsers(people);
  const names = new Map([...users].map(([k, u]) => [k, u.name]));
  const person = (v) => {
    if (!v) return null;
    const { name, avatarUrl } = users.get(id(v)) ?? unknownUser(v);
    return { name, avatarUrl };
  };
  const nameOf = (v) => names.get(id(v)) ?? "—";

  const canVerdict = p.tab === "mine" || (p.tab === "all" && viewer.isAdmin);
  // The desktop cards: every section the viewer may decide (a Manager: any pending one).
  const mine = canVerdict ? pendingForViewer(cycle, { viewerId: viewer.idStr, fullAccess: !!viewer.isAdmin }) : [];
  // The mobile panel's choices.
  const options = canVerdict ? verdictOptions(cycle, t.type, { viewerId: viewer.idStr, fullAccess: !!viewer.isAdmin && p.tab === "all", namesById: names }) : [];
  // รอฉันตรวจ: the item's own section first.
  if (item.section) options.sort((a, b) => Number(b.section === item.section) - Number(a.section === item.section));
  // After a verdict the list moves on: the next item (else the previous one).
  const nextId = canVerdict ? nextItemId(ids, item.itemId) : null;
  const nextCycleId = canVerdict ? nextCycleItemId(ids, item.itemId) : null;

  return {
    ...item,
    projectId: id(t.project),
    contentId: id(t.content),
    taskStatus: t.status,
    breadcrumb: `${projects.get(id(t.project))?.name ?? "—"}${contents.get(id(t.content))?.name ? ` › ${contents.get(id(t.content)).name}` : ""}`,
    submittedBy: nameOf(cycle.submittedBy),
    submittedAt: formatThaiDateTime(cycle.submittedAt),
    link: cycle.link,
    note: cycle.note ?? "",
    sections: sectionViews(cycle, t.type, { mine, viewerId: viewer.idStr, person, cycles: taskCycles }),
    reviewers: cycle.sections.map((s) => ({
      key: s.key,
      kind: sectionLabel(t.type, s.key),
      name: nameOf(s.reviewerId),
      own: id(s.reviewerId) === viewer.idStr,
      verdict: s.verdict,
      feedback: s.feedback ?? "",
      onBehalfBy: s.onBehalf && s.decidedBy ? nameOf(s.decidedBy) : null,
    })),
    history: earlier.map((c) => ({
      cycleNo: c.cycleNo,
      link: c.link,
      rows: c.sections
        .filter((s) => s.verdict !== "pending" && !s.carriedOver)
        .map((s) => ({ kind: sectionLabel(t.type, s.key), name: nameOf(s.reviewerId), verdict: s.verdict, at: s.decidedAt ? formatThaiDateTime(s.decidedAt) : "—", feedback: s.feedback ?? "" })),
    })),
    options,
    overall: p.tab === "sent" ? overallResult(cycle, t.type) : null,
    next: nextId ? { itemId: nextId, title: titleOf.get(nextId) ?? "" } : null,
    nextCycle: nextCycleId ? { itemId: nextCycleId, title: titleOf.get(nextCycleId) ?? "" } : null,
  };
}
