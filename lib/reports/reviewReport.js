// Review Report data (round 79, Figma 540:1033) — server only, full report access
// only. "งานผ่านรีวิวรอบแรกกี่ชิ้น ต้องแก้กี่รอบ และรอตรวจนานแค่ไหน?"
// Source: task_reviews (round 46) — one cycle per Submit / Resubmit, each with its
// sections (present = Content · video = Video · design = Design; Graphic's content
// section counts as the Content kind too) and verdicts.
//
// Filters: ?kind= (present | video | design) · ?reviewer= (user id) · ?type= (clip |
// graphic). With kind / reviewer set, only the matching SECTIONS count, and a cycle
// counts when it has one.
// A verdict recorded on a reviewer's behalf (onBehalf) counts for the ASSIGNED
// reviewer (section.reviewerId), never for who clicked. Passes carried over from an
// earlier cycle are not a new check and never count.
//   ส่งตรวจ          cycles submitted in the period (Q alike)
//   ผ่านรอบแรก %      per task, its FIRST cycle submitted in the period: passed (every
//                  counted section ผ่าน) vs not (any ไม่ผ่าน); undecided / withdrawn
//                  cycles are left out
//   รอบแก้เฉลี่ย      tasks whose review CLOSED (a passed cycle closed in the period):
//                  their cycles closed as ส่งแก้ (revision), averaged
//   รอตรวจเฉลี่ย      verdicts decided in the period: hours from the submission (or
//                  the reviewer's assignment, when later) to the verdict
//   weekly         verdicts per Monday week of the period: ผ่าน vs ไม่ผ่าน
//   rounds         the closed reviews above: 0 / 1 / 2 / 3+ revision rounds
//   ราย reviewer    checked (verdicts in the period), pending now, average wait
//   by kind        pass / fail % of the verdicts in the period
//   ราย ผู้ส่งงาน     cycles submitted, first-pass %, average rounds (closed reviews)
//   most revised   tasks with a cycle in the period, by revision rounds (all time)
// ONE read: the cycles touching P ∪ Q (+ every open one), then every cycle of those
// tasks (round counts), the tasks and people in parallel.

import "server-only";
import { connection } from "next/server";
import dbConnect from "@/lib/db";
import { loadUsers } from "@/lib/projects/queries";
import { formatThaiDateTime } from "@/lib/projects/format";
import { requireFullReport } from "@/lib/reports/access";
import { avg1, compareDuration, durationParts, durationText, filterMenus, idParam, oneOfParam } from "@/lib/reports/common";
import { compareCount, comparePoints, percent, periodWeeks, reportUrl, within } from "@/lib/reports/period";
import { dayLabelShort } from "@/lib/reports/range";
import { bkkDayKey } from "@/lib/tasks/allTasksFilters";
import { getTaskType } from "@/lib/tasks/types";
import Task from "@/models/Task";
import TaskReview from "@/models/TaskReview";
import User from "@/models/User";

export const REVIEW_BASE = "/reports/review";
export const REVIEW_KINDS = [
  { key: "present", label: "Content" },
  { key: "video", label: "Video" },
  { key: "design", label: "Design" },
];
const KIND_LABEL = Object.fromEntries(REVIEW_KINDS.map((k) => [k.key, k.label]));
// Section key → report kind: Clip "present" and Graphic "content" are both Content.
const kindOf = (key) => (key === "content" ? "present" : key);
const REVIEW_TYPES = ["clip", "graphic"];
const idOf = (v) => (v ? String(v) : "");
const ms = (d) => (d ? new Date(d).getTime() : null);

export function parseReviewFilters(sp) {
  return { kind: oneOfParam(sp, "kind", REVIEW_KINDS.map((k) => k.key)), reviewer: idParam(sp, "reviewer"), type: oneOfParam(sp, "type", REVIEW_TYPES) };
}

export async function loadReviewReport(p, f) {
  await requireFullReport();
  await connection();
  await dbConnect();
  const now = new Date();

  const touching = await TaskReview.find({ $or: [{ submittedAt: { $gte: p.prevFrom } }, { closedAt: { $gte: p.prevFrom } }, { status: "open" }] })
    .select("task")
    .lean();
  const taskIds = [...new Set(touching.map((c) => idOf(c.task)))];
  const [allCycles, taskDocs, reviewers] = await Promise.all([
    taskIds.length ? TaskReview.find({ task: { $in: taskIds } }).select("task cycleNo status submittedBy submittedAt closedAt sections").sort({ task: 1, cycleNo: 1 }).lean() : [],
    taskIds.length ? Task.find({ _id: { $in: taskIds } }).select("title type assignee folderId").lean() : [],
    User.find({ isActive: true }).select("name").sort({ name: 1 }).lean(),
  ]);
  const taskById = new Map(taskDocs.map((t) => [idOf(t._id), t]));

  // Sections that count under the filters; a cycle is in scope when it has one.
  const counted = (c) => (c.sections ?? []).filter((s) => (!f.kind || kindOf(s.key) === f.kind) && (!f.reviewer || idOf(s.reviewerId) === f.reviewer));
  const cycles = allCycles
    .map((c) => ({ ...c, taskId: idOf(c.task), type: taskById.get(idOf(c.task))?.type, secs: counted(c) }))
    .filter((c) => c.type && (!f.type || c.type === f.type) && c.secs.length);
  const byTask = new Map();
  for (const c of cycles) byTask.set(c.taskId, [...(byTask.get(c.taskId) ?? []), c]);

  /** pass | fail | null for a cycle, from its counted sections. */
  const verdictOf = (c) => {
    if (c.status === "withdrawn") return null;
    if (c.secs.some((s) => s.verdict === "fail")) return "fail";
    if (c.secs.every((s) => s.verdict === "pass")) return "pass";
    return null;
  };
  const revisions = (list) => list.filter((c) => c.status === "revision").length;

  const range = (from, to) => {
    const submitted = cycles.filter((c) => within(c.submittedAt, from, to));
    // First-pass: each task's first cycle submitted in the range.
    const firsts = new Map();
    for (const c of submitted) if (!firsts.has(c.taskId) || c.cycleNo < firsts.get(c.taskId).cycleNo) firsts.set(c.taskId, c);
    const decided = [...firsts.values()].map(verdictOf).filter(Boolean);
    // Closed reviews: tasks with a passed cycle closed in the range.
    const closedTasks = [...byTask].filter(([, list]) => list.some((c) => c.status === "passed" && within(c.closedAt, from, to)));
    const rounds = closedTasks.map(([, list]) => revisions(list));
    // Verdicts decided in the range (not carried over).
    const verdicts = [];
    for (const c of cycles)
      for (const s of c.secs)
        if (!s.carriedOver && s.verdict !== "pending" && within(s.decidedAt, from, to)) {
          const startMs = Math.max(ms(c.submittedAt), ms(s.assignedAt) ?? 0);
          verdicts.push({ c, s, waitH: Math.max(0, (ms(s.decidedAt) - startMs) / 3600000) });
        }
    return { submitted, firsts, decided, closedTasks, rounds, verdicts };
  };
  const P = range(p.from, p.to);
  const Q = range(p.prevFrom, p.prevTo);
  const firstPass = (r) => percent(r.decided.filter((v) => v === "pass").length, r.decided.length);
  const avgRounds = (r) => avg1(r.rounds);
  // Whole minutes, averaged from the unrounded waits (the CSV keeps decimal hours).
  const waitMinutes = (list) => (list.length ? Math.round((list.reduce((n, v) => n + v.waitH, 0) / list.length) * 60) : null);
  const avgWait = (r) => waitMinutes(r.verdicts);
  const fpP = firstPass(P);
  const fpQ = firstPass(Q);
  const rdP = avgRounds(P);
  const rdQ = avgRounds(Q);
  const wtP = avgWait(P);
  const wtQ = avgWait(Q);
  const tenths = (a, b, goodWhen) => {
    if (a == null || b == null) return { tone: "flat", text: "ช่วงก่อนไม่มีข้อมูลเทียบ" };
    const d = Math.round((a - b) * 10) / 10;
    if (!d) return { tone: "flat", text: "เท่ากับช่วงก่อน" };
    return { tone: (d > 0) === (goodWhen === "up") ? "good" : "bad", text: `${d > 0 ? "▲" : "▼"} ${Math.abs(d)} เทียบช่วงก่อน` };
  };

  const kpis = [
    { key: "submitted", label: "ส่งตรวจ", value: P.submitted.length, unit: "ครั้ง", compare: compareCount(P.submitted.length, Q.submitted.length, "up") },
    { key: "firstpass", label: "ผ่านรอบแรก", value: fpP == null ? "–" : `${fpP}%`, unit: "", compare: comparePoints(fpP, fpQ, "up"), hint: "งานที่การส่งตรวจครั้งแรกในช่วงนี้ผ่านทุกส่วน (ไม่นับที่ยังรอผลหรือถูกยกเลิกการส่งตรวจ)" },
    { key: "rounds", label: "รอบแก้เฉลี่ย", value: rdP == null ? "–" : rdP, unit: "รอบ/งาน", compare: tenths(rdP, rdQ, "down"), hint: "เฉพาะงานที่รีวิวผ่านแล้วในช่วงนี้" },
    { key: "wait", label: "รอตรวจเฉลี่ย", value: "–", unit: "", parts: wtP == null ? null : durationParts(wtP), compare: compareDuration(wtP, wtQ, "down"), hint: "จากเวลาส่งตรวจ (หรือเวลาที่มอบหมายผู้ตรวจ) ถึงเวลาที่ให้ผล" },
  ];

  // ── weekly verdicts ──
  const weeks = periodWeeks(p.start, p.end).map((w) => {
    const list = P.verdicts.filter((v) => {
      const k = bkkDayKey(v.s.decidedAt);
      return k >= w.start && k <= w.end;
    });
    return { label: `ส.${w.index}`, range: `${dayLabelShort(w.start)} – ${dayLabelShort(w.end)}`, pass: list.filter((v) => v.s.verdict === "pass").length, fail: list.filter((v) => v.s.verdict === "fail").length };
  });

  // ── rounds distribution ──
  const roundBuckets = [0, 1, 2, 3].map((n) => ({
    key: String(n),
    label: n === 3 ? "3+ รอบ" : `${n} รอบ`,
    value: P.rounds.filter((r) => (n === 3 ? r >= 3 : r === n)).length,
    color: n === 0 ? "var(--color-fg)" : n === 1 ? "var(--color-fg-muted)" : n === 2 ? "#ff6b00" : "#c2410c",
  }));

  // ── people ──
  const reviewerIds = new Set();
  for (const c of cycles) for (const s of c.secs) if (s.reviewerId) reviewerIds.add(idOf(s.reviewerId));
  const submitterIds = new Set(P.submitted.map((c) => idOf(c.submittedBy)));
  const assigneeIds = new Set(taskDocs.map((t) => idOf(t.assignee)).filter(Boolean));
  const users = await loadUsers([...reviewerIds, ...submitterIds, ...assigneeIds], { withRoles: true });
  const person = (id) => {
    const u = users.get(id);
    return u ? { name: u.name, avatarUrl: u.avatarUrl, role: u.roleName } : { name: "Unknown account", avatarUrl: null, role: "" };
  };

  const reviewerRows = [...reviewerIds]
    .map((id) => {
      const mine = P.verdicts.filter((v) => idOf(v.s.reviewerId) === id);
      const pending = cycles.filter((c) => c.status === "open").flatMap((c) => c.secs).filter((s) => idOf(s.reviewerId) === id && s.verdict === "pending").length;
      const kinds = [...new Set(cycles.flatMap((c) => c.secs).filter((s) => idOf(s.reviewerId) === id).map((s) => KIND_LABEL[kindOf(s.key)] ?? s.key))];
      return { id, person: person(id), kinds: kinds.join(" · "), checked: mine.length, pending, wait: avg1(mine.map((v) => v.waitH)), waitText: mine.length ? durationText(waitMinutes(mine)) : "–" };
    })
    .filter((r) => r.checked || r.pending)
    .sort((a, b) => b.checked - a.checked || b.pending - a.pending);

  const kindRows = REVIEW_KINDS.map((k) => {
    const list = P.verdicts.filter((v) => kindOf(v.s.key) === k.key);
    const pass = list.filter((v) => v.s.verdict === "pass").length;
    return { key: k.key, label: k.label, total: list.length, pass, fail: list.length - pass, pct: percent(pass, list.length) };
  }).filter((r) => r.total);

  const submitterRows = [...submitterIds]
    .map((id) => {
      const subs = P.submitted.filter((c) => idOf(c.submittedBy) === id);
      const firsts = [...P.firsts.values()].filter((c) => idOf(c.submittedBy) === id).map(verdictOf).filter(Boolean);
      const closed = P.closedTasks.filter(([, list]) => idOf(list.find((c) => c.status === "passed")?.submittedBy) === id).map(([, list]) => revisions(list));
      return { id, person: person(id), submitted: subs.length, firstPass: percent(firsts.filter((v) => v === "pass").length, firsts.length), rounds: avg1(closed) };
    })
    .sort((a, b) => b.submitted - a.submitted);

  const filters = { ...f };
  const mostRevised = [...byTask]
    .filter(([, list]) => list.some((c) => within(c.submittedAt, p.from, p.to)))
    .map(([taskId, list]) => {
      const t = taskById.get(taskId);
      return { id: taskId, title: t?.title ?? "—", folderId: t?.folderId ?? "", type: t?.type, who: t?.assignee ? person(idOf(t.assignee)) : null, rounds: revisions(list), href: reportUrl(REVIEW_BASE, p, filters, { task: taskId }) };
    })
    .filter((r) => r.rounds > 0)
    .sort((a, b) => b.rounds - a.rounds || a.title.localeCompare(b.title))
    .slice(0, 10);

  return {
    filters,
    filterMenus: filterMenus(REVIEW_BASE, p, filters, [
      { key: "kind", label: "ประเภทรีวิว", allLabel: "ทุกประเภทรีวิว", list: REVIEW_KINDS.map((k) => ({ value: k.key, label: k.label })) },
      { key: "reviewer", label: "Reviewer", allLabel: "ทุกคน", list: reviewers.map((u) => ({ value: idOf(u._id), label: u.name })) },
      { key: "type", label: "Task type", allLabel: "ทุกประเภท", list: REVIEW_TYPES.map((t) => ({ value: t, label: getTaskType(t)?.label ?? t })) },
    ]),
    kpis,
    weeks,
    closedTotal: P.rounds.length,
    roundBuckets,
    reviewerRows,
    kindRows,
    submitterRows,
    mostRevised,
    asOf: formatThaiDateTime(now),
    exportData: {
      file: `review-report_${p.start}_${p.end}`,
      columns: ["reviewer", "role", "review_types", "checked", "pending", "avg_wait_hours"],
      rows: reviewerRows.map((r) => ({ reviewer: r.person.name, role: r.person.role ?? "", review_types: r.kinds, checked: r.checked, pending: r.pending, avg_wait_hours: r.wait ?? "" })),
    },
  };
}
