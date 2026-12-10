// Dashboard read model (round 76) — server only. ONE call loads every section of
// the page (no request per section); the rules are pure in ./week.js.
//
// Who sees what: everyone who can sign in sees ALL data — every project plus the
// standalone Post / Article tasks. No per-project scoping here (Task Detail keeps
// its own access check when a row is opened).
// Cancelled / stopped tasks (statuses with no stage) are excluded everywhere.
//
// Reads (in parallel):
//   tasks    every non-stopped task that can touch the selected week or the week
//            before it (Start–Due overlap, Due only, or a Production shoot session)
//            — round 85 "ทั้งหมด" (?week=all): every non-stopped task; the cards,
//            by-type and เลยกำหนด use all of them, the week grid stays on THIS week
//   reviews  every OPEN review cycle (the Review Queue's data, models/TaskReview.js)
// then the names of the people / projects involved.

import "server-only";
import { liveFilter } from "@/lib/archive/scope";
import { connection } from "next/server";
import dbConnect from "@/lib/db";
import { loadUsers, unknownUser } from "@/lib/projects/queries";
import { otherPeopleCount } from "@/lib/tasks/production";
import { reviewSections } from "@/lib/tasks/reviews";
import { sessionsFromDetails } from "@/lib/tasks/shootSessions";
import { STANDALONE_LABEL } from "@/lib/tasks/standalone";
import { addDays, bkkDayStart } from "@/lib/tasks/allTasksFilters";
import { TASK_STAGE_KEYS, getTaskType, statusInfo, statusKeysForStages, statusStage } from "@/lib/tasks/types";
import Project from "@/models/Project";
import Task from "@/models/Task";
import TaskReview from "@/models/TaskReview";
import {
  ALL_TIME,
  DASHBOARD_TYPES,
  bkkDayKey,
  bkkTime,
  compareDayItems,
  dayFull,
  dayShort,
  deltaText,
  dueDayLabel,
  isActiveInWeek,
  lateDays,
  placements,
  summarize,
  waitPill,
  weekDays,
  weekLabel,
  weekRange,
} from "./week";

const idOf = (v) => (v ? String(v) : "");
const REVIEW_TYPES = ["clip", "graphic"];
const TASK_FIELDS =
  "title type status project assignee startAt dueAt details.videographers details.presenters details.presentersSecondary details.editor details.shootSessions details.shoot";

/** Every staged (= not cancelled / stopped) status, per type, as a DB clause. */
// Round 97: + live only (archive tasks never reach the Dashboard).
const STAGED = { $and: [{ $or: statusKeysForStages(TASK_STAGE_KEYS).map(({ type, statuses }) => ({ type, status: { $in: statuses } })) }, liveFilter()] };

/** `/?week=prev&task=<id>` — the Dashboard with Task Detail open. */
const openHref = (which, taskId) => `/?${which !== "this" ? `week=${which}&` : ""}task=${taskId}`;

/**
 * @param {"this" | "prev" | "all"} which  the selected week ("all" = every task; grid = this week)
 */
export async function loadDashboard(which = "this") {
  await connection();
  const all = which === "all";
  const todayKey = bkkDayKey(Date.now());
  const week = weekRange(todayKey, all ? "this" : which);
  const before = { start: addDays(week.start, -7), end: addDays(week.start, -1) };
  const rs = bkkDayStart(before.start);
  const re = bkkDayStart(addDays(week.end, 1));

  // Start–Due overlap / Due only, anywhere in the two weeks (exact rule in JS).
  const inWeeks = {
    $or: [
      { dueAt: { $gte: rs }, $or: [{ startAt: { $lt: re } }, { dueAt: { $lt: re } }] },
      { type: "production", "details.shootSessions.date": { $gte: week.start, $lte: week.end } },
      { type: "production", "details.shoot.date": { $gte: week.start, $lte: week.end } },
    ],
  };

  await dbConnect();
  const [docs, cycles] = await Promise.all([
    Task.find(all ? STAGED : { $and: [STAGED, inWeeks] })
      .select(TASK_FIELDS)
      .lean(),
    TaskReview.find({ status: "open" }).select("task sections submittedAt").lean(),
  ]);

  // Review cycles' tasks (may be outside the weeks).
  const known = new Set(docs.map((d) => idOf(d._id)));
  const reviewTaskIds = [...new Set(cycles.map((c) => idOf(c.task)))].filter((id) => !known.has(id));
  const reviewDocs = reviewTaskIds.length
    ? await Task.find({ $and: [STAGED, { _id: { $in: reviewTaskIds }, type: { $in: REVIEW_TYPES } }] }).select("title type status project assignee").lean()
    : [];
  const taskById = new Map([...docs, ...reviewDocs].map((d) => [idOf(d._id), d]));

  const reviewerIds = cycles.flatMap((c) => (c.sections ?? []).filter((s) => s.verdict === "pending").map((s) => s.reviewerId));
  const [users, projects] = await Promise.all([
    loadUsers([...docs.map((d) => d.assignee), ...reviewerIds]),
    Project.find({ _id: { $in: [...new Set(docs.map((d) => idOf(d.project)).filter(Boolean))] } }).select("name").lean(),
  ]);
  const projectName = new Map(projects.map((p) => [idOf(p._id), p.name]));
  const personOf = (id) => (id ? (users.get(idOf(id)) ?? unknownUser(id)) : null);

  // Plain values for the pure rules + what the cards show.
  const tasks = docs.map((t) => {
    const id = idOf(t._id);
    const stage = statusStage(t.type, t.status);
    const a = personOf(t.assignee);
    return {
      id,
      title: t.title,
      type: t.type,
      typeLabel: getTaskType(t.type)?.label ?? t.type,
      stage,
      statusLabel: statusInfo(t.type, t.status).label,
      startKey: t.startAt ? bkkDayKey(t.startAt) : null,
      dueKey: t.dueAt ? bkkDayKey(t.dueAt) : null,
      dueTime: t.dueAt ? bkkTime(t.dueAt) : null,
      sessions: t.type === "production" ? sessionsFromDetails(t.details) : [],
      projectName: t.project ? (projectName.get(idOf(t.project)) ?? "—") : STANDALONE_LABEL,
      assignee: a ? { name: a.name, avatarUrl: a.avatarUrl ?? null } : null,
      extra: otherPeopleCount(t),
      href: openHref(which, id),
    };
  });

  // 1–2: active this week vs the week before ("all": every task, no comparison).
  const active = tasks.filter((t) => DASHBOARD_TYPES.includes(t.type) && (all || isActiveInWeek(t, week)));
  const prevTotal = all ? 0 : tasks.filter((t) => DASHBOARD_TYPES.includes(t.type) && isActiveInWeek(t, before)).length;
  const summary = summarize(active);

  // 3: the week plan.
  const view = (t, time) => ({
    key: `${t.id}:${time ?? "due"}`,
    id: t.id,
    title: t.title,
    type: t.type,
    typeLabel: t.typeLabel,
    time,
    stage: t.stage,
    statusLabel: t.statusLabel,
    projectName: t.projectName,
    assignee: t.assignee,
    extra: t.extra,
    href: t.href,
  });
  const byDay = new Map(weekDays(week.start).map((k) => [k, []]));
  for (const t of tasks) for (const p of placements(t, week)) byDay.get(p.day)?.push({ ...view(t, p.time), key: `${t.id}:${p.day}:${p.time ?? "due"}` });
  const days = [...byDay].map(([key, items]) => ({ key, short: dayShort(key), full: dayFull(key), today: key === todayKey, items: items.sort(compareDayItems) }));

  // 5: รอตรวจ — open cycles of Clip / Graphic tasks, longest wait first.
  const now = new Date();
  const review = cycles
    .map((c) => {
      const t = taskById.get(idOf(c.task));
      if (!t || !REVIEW_TYPES.includes(t.type) || !statusStage(t.type, t.status)) return null;
      const roles = reviewSections(t.type);
      const pending = (c.sections ?? []).filter((s) => s.verdict === "pending");
      const kinds = pending.map((s) => `${roles.find((r) => r.key === s.key)?.roleLabel ?? s.key} · ${personOf(s.reviewerId)?.name ?? "—"}`).join(", ");
      return {
        id: idOf(c._id),
        taskId: idOf(t._id),
        title: t.title,
        type: t.type,
        typeLabel: getTaskType(t.type)?.label ?? t.type,
        kinds,
        since: new Date(c.submittedAt).getTime(),
        wait: waitPill(c.submittedAt, now),
        href: openHref(which, idOf(t._id)),
      };
    })
    .filter(Boolean)
    .sort((a, b) => a.since - b.since);

  // 6: เลยกำหนด — Due inside the week ("all": any Due), passed, not done; most late first.
  const overdue = tasks
    .map((t) => ({ t, late: DASHBOARD_TYPES.includes(t.type) ? lateDays(t, all ? ALL_TIME : week, todayKey) : 0 }))
    .filter((x) => x.late > 0)
    .sort((a, b) => b.late - a.late || a.t.title.localeCompare(b.t.title, "th"))
    .map(({ t, late }) => ({ id: t.id, title: t.title, type: t.type, typeLabel: t.typeLabel, assignee: t.assignee, dueLabel: dueDayLabel(t.dueKey), late, href: t.href }));

  return {
    which,
    todayKey,
    week: { ...week, label: weekLabel(week) },
    summary: { ...summary, prevTotal, delta: deltaText(summary.total, prevTotal) },
    days,
    review,
    overdue,
  };
}
