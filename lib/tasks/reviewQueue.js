// Review Queue rules (round 70) — pure (no DB, no React). Shared by the queue
// loader (lib/tasks/reviewQueueStore.js), the page and node checks. Built ON the
// round-46 review cycles (models/TaskReview.js, lib/tasks/reviews.js) — nothing
// here changes the review state machine; verdicts still go through
// app/(app)/projects/review-actions.js recordVerdictAction.
//
// TABS (one item per row of the list):
//   mine      รอฉันตรวจ   OPEN cycles × each section assigned to me that is still
//                         pending → one item per (cycle, section). Managers see
//                         only their own here; "all" covers the rest.
//   sent      ฉันส่งตรวจ  per task, its NEWEST non-withdrawn cycle when I
//                         submitted it: open (รอผลตรวจ), revision (ต้องแก้ไข —
//                         stays until someone resubmits; the new cycle replaces
//                         it), or passed within the last 7 days (ผ่านครบ, then
//                         only under ตรวจแล้ว). A newer cycle submitted by someone
//                         else replaces mine too.
//   reviewed  ตรวจแล้ว    history: cycles where I recorded a verdict (my
//                         own or on someone's behalf; carried-over passes don't
//                         count again) + cycles I submitted that passed. Read-only.
//   all       ทั้งหมด     every OPEN cycle (Manager / superadmin only), one item per cycle.
// Waiting time = since the cycle's submittedAt (no deadlines); red from 24 h.
//
// URL: ?tab=mine|sent|reviewed|all &q= &sort=wait|recent &type=clip|graphic
// &status=open|passed|revision (sent) &item=<cycleId>[.<section>] &task= (Task Detail).

import { reviewSections, sectionLabel } from "./reviews.js";
import { bangkokParts, dayMonth } from "../projects/format.js";

export const TABS = [
  { key: "mine", label: "รอฉันตรวจ" },
  { key: "sent", label: "ฉันส่งตรวจ" },
  { key: "reviewed", label: "ตรวจแล้ว" },
  { key: "all", label: "ทั้งหมด", managerOnly: true },
];
export const QUEUE_SORTS = [
  { key: "wait", label: "รอนานสุดก่อน" },
  { key: "recent", label: "ส่งล่าสุดก่อน" },
];
export const SENT_STATUSES = [
  { key: "open", label: "รอตรวจ" },
  { key: "passed", label: "ผ่าน" },
  { key: "revision", label: "ไม่ผ่าน" },
];
export const REVIEW_TYPES = [
  { key: "clip", label: "Clip" },
  { key: "graphic", label: "Graphic" },
];
export const PASSED_KEEP_MS = 7 * 86_400_000;
export const OVERDUE_MS = 24 * 3_600_000;

const id = (v) => (v ? String(v) : "");
const same = (a, b) => !!a && !!b && id(a) === id(b);
const one = (v) => (Array.isArray(v) ? v[0] : v);
const str = (v) => (typeof one(v) === "string" ? one(v).trim() : "");
const ITEM = /^[a-f0-9]{24}(\.[a-z]+)?$/i;

/** Everything the page reads from its URL (a non-manager asking for "all" gets "mine"). */
export function parseQueueParams(sp, { fullAccess = false } = {}) {
  const tab = TABS.some((t) => t.key === str(sp?.tab) && (!t.managerOnly || fullAccess)) ? str(sp?.tab) : "mine";
  const sort = QUEUE_SORTS.some((s) => s.key === str(sp?.sort)) ? str(sp?.sort) : tab === "reviewed" ? "recent" : "wait";
  return {
    tab,
    q: str(sp?.q).slice(0, 100),
    sort,
    type: REVIEW_TYPES.some((t) => t.key === str(sp?.type)) ? str(sp?.type) : "",
    status: tab === "sent" && SENT_STATUSES.some((s) => s.key === str(sp?.status)) ? str(sp?.status) : "",
    item: ITEM.test(str(sp?.item)) ? str(sp?.item) : "",
  };
}

/** "?…" for `p` with `patch`; defaults left out. Changing tab drops tab-specific params. */
export function queueQuery(p, patch = {}) {
  const tabChange = "tab" in patch && patch.tab !== p.tab;
  const n = tabChange ? { tab: patch.tab, q: p.q } : { ...p, ...patch };
  const qs = new URLSearchParams();
  if (n.tab && n.tab !== "mine") qs.set("tab", n.tab);
  if (n.q) qs.set("q", n.q);
  if (n.sort && n.sort !== (n.tab === "reviewed" ? "recent" : "wait")) qs.set("sort", n.sort);
  if (n.type) qs.set("type", n.type);
  if (n.status) qs.set("status", n.status);
  if (n.item) qs.set("item", n.item);
  const s = qs.toString();
  return s ? `?${s}` : "?";
}

// ─── tab membership ──────────────────────────────────────────────────────────
/** รอฉันตรวจ: [{ itemId, cycle, section }] for open cycles with a pending section assigned to me. */
export function pendingForMe(cycles, me) {
  const out = [];
  for (const c of cycles ?? []) {
    if (c.status !== "open") continue;
    for (const s of c.sections ?? []) {
      if (s.verdict === "pending" && same(s.reviewerId, me)) out.push({ itemId: `${id(c._id)}.${s.key}`, cycle: c, section: s.key });
    }
  }
  return out;
}

/** The newest cycle of every task (by cycleNo). */
function newestPerTask(cycles) {
  const best = new Map();
  for (const c of cycles ?? []) {
    const k = id(c.task);
    if (!best.has(k) || c.cycleNo > best.get(k).cycleNo) best.set(k, c);
  }
  return [...best.values()];
}

/** ฉันส่งตรวจ: per task its newest cycle, when I submitted it and it is open / revision / passed ≤ 7 days ago. */
export function sentByMe(cycles, me, now = new Date()) {
  const t = new Date(now).getTime();
  return newestPerTask((cycles ?? []).filter((c) => c.status !== "withdrawn"))
    .filter((c) => same(c.submittedBy, me))
    .filter((c) => c.status === "open" || c.status === "revision" || (c.status === "passed" && t - new Date(c.closedAt ?? c.submittedAt).getTime() <= PASSED_KEEP_MS))
    .map((c) => ({ itemId: id(c._id), cycle: c, section: null }));
}

/** ตรวจแล้ว: cycles where I recorded a verdict (not a carried-over copy; the cycle may still be open for others), or that I submitted and passed. */
export function reviewedByMe(cycles, me) {
  return (cycles ?? [])
    .filter((c) => (c.sections ?? []).some((s) => !s.carriedOver && same(s.decidedBy, me)) || (c.status === "passed" && same(c.submittedBy, me)))
    .map((c) => ({ itemId: id(c._id), cycle: c, section: null }));
}

/** ทั้งหมด: every open cycle. */
export const allOpen = (cycles) => (cycles ?? []).filter((c) => c.status === "open").map((c) => ({ itemId: id(c._id), cycle: c, section: null }));

/** The items of a tab (before search / filters / sort). */
export function tabItems(tab, cycles, me, now = new Date()) {
  if (tab === "sent") return sentByMe(cycles, me, now);
  if (tab === "reviewed") return reviewedByMe(cycles, me);
  if (tab === "all") return allOpen(cycles);
  return pendingForMe(cycles, me);
}

// ─── display rules ───────────────────────────────────────────────────────────
const HOUR = 3_600_000;
const DAY = 24 * HOUR;
/** "1 วัน 22 ชม." · "5 ชม. 10 นาที" · "12 นาที"; overdue (red) from 24 h. */
export function waitLabel(since, now = new Date()) {
  const ms = Math.max(0, new Date(now).getTime() - new Date(since).getTime());
  const d = Math.floor(ms / DAY);
  const h = Math.floor((ms % DAY) / HOUR);
  const m = Math.floor((ms % HOUR) / 60_000);
  const text = d ? `${d} วัน${h ? ` ${h} ชม.` : ""}` : h ? `${h} ชม.${m ? ` ${m} นาที` : ""}` : `${Math.max(1, m)} นาที`;
  return { text, overdue: ms >= OVERDUE_MS };
}

/** "วันนี้ 09:10" · "25 Nov 16:30" · "25 Nov 2025 16:30" (another year). Bangkok time; English month (round 81). */
export function sentLabel(date, now = new Date()) {
  const a = bangkokParts(date);
  const b = bangkokParts(now);
  const time = `${a.hh}:${a.mm}`;
  if (a.d === b.d && a.m === b.m && a.y === b.y) return `วันนี้ ${time}`;
  return `${dayMonth(a, a.y !== b.y)} ${time}`;
}

/** Per section status for display: pending | pass | fail. */
export const STATUS_TEXT = { pending: "รอตรวจ", pass: "ผ่าน", fail: "ไม่ผ่าน" };

/**
 * The submitter's overall result (ฉันส่งตรวจ bottom area).
 * @returns {{ state: "waiting" | "passed" | "revision", title: string, line: string }}
 */
export function overallResult(cycle, type) {
  const secs = cycle?.sections ?? [];
  const names = (verdict) => secs.filter((s) => s.verdict === verdict).map((s) => sectionLabel(type, s.key)).join(", ");
  if (cycle?.status === "revision") {
    return { state: "revision", title: "ผลรวม: ต้องแก้ไข", line: `${names("fail")} ไม่ผ่าน · Task กลับไปสถานะ “แก้ไข” แล้ว แก้เสร็จส่งตรวจรอบใหม่ได้ที่หน้า Task` };
  }
  if (cycle?.status === "passed") return { state: "passed", title: "ผลรวม: ผ่านครบ", line: "ทุก Reviewer ให้ผ่านแล้ว · Task เสร็จสมบูรณ์" };
  const pending = names("pending");
  const passed = names("pass");
  const failed = names("fail");
  return {
    state: "waiting",
    title: "ผลรวม: รอผลตรวจ",
    line: [pending && `รอ ${pending} ตรวจ`, passed && `${passed} ผ่านแล้ว`, failed && `${failed} ไม่ผ่าน (รอผลส่วนที่เหลือ)`].filter(Boolean).join(" · "),
  };
}

/** The item to select after saving a verdict: the next one in the list, else the previous, else none. */
export function nextItemId(itemIds, currentId) {
  const i = (itemIds ?? []).indexOf(currentId);
  if (i < 0) return itemIds?.[0] ?? null;
  return itemIds[i + 1] ?? itemIds[i - 1] ?? null;
}

const cycleIdOf = (itemId) => String(itemId ?? "").split(".")[0];

/** The next item once THIS round needs nothing more from the viewer: rows of the same cycle are skipped. */
export function nextCycleItemId(itemIds, currentId) {
  return nextItemId((itemIds ?? []).filter((x) => x === currentId || cycleIdOf(x) !== cycleIdOf(currentId)), currentId);
}

/** The row a ?item= selects: itself, else another row of the same cycle (its own section was just decided), else the first. */
export function selectItemId(itemIds, param) {
  const list = itemIds ?? [];
  if (!param) return list[0] ?? null;
  return (list.includes(param) ? param : list.find((x) => cycleIdOf(x) === cycleIdOf(param))) ?? list[0] ?? null;
}

/**
 * รอฉันตรวจ lists only MY sections, so a Manager's row goes away once their own
 * section is decided, even when they can still decide the rest on behalf. That
 * round stays open in the detail pane (not in the list or the counts) while ?item=
 * points at it. Full access only.
 * @returns {{ itemId: string, cycle: object, section: null } | null}
 */
export function heldItem(param, rows, cycles, { fullAccess = false } = {}) {
  const cid = cycleIdOf(param);
  if (!fullAccess || !cid || (rows ?? []).some((r) => id(r.cycle._id) === cid)) return null;
  const cycle = (cycles ?? []).find((c) => id(c._id) === cid && c.status === "open" && (c.sections ?? []).some((s) => s.verdict === "pending"));
  return cycle ? { itemId: param, cycle, section: null } : null;
}

/**
 * After a verdict on `section`: is there another section of this round the viewer can decide?
 * @param {{ key: string, decide: string | null }[]} sections as shown before the save
 * @param {{ section: string, outcome: string | null }} result outcome set = the round is closed
 */
export const staysOnItem = (sections, { section, outcome = null }) => !outcome && (sections ?? []).some((s) => s.key !== section && !!s.decide);

/** The line under the queue's cards: where the next save leads (staysOnItem's rule); "" when nothing is decidable. */
export function nextNote(sections, nextTitle) {
  const first = (sections ?? []).find((s) => s.decide);
  if (!first) return "";
  if (staysOnItem(sections, { section: first.key })) return "ตรวจครบทุกส่วนของคุณแล้วจะเลื่อนไปงานถัดไป";
  return nextTitle ? `บันทึกแล้วเลื่อนไปงานถัดไป (${nextTitle})` : "บันทึกแล้วจะไม่มีงานรอตรวจถัดไป";
}

/** Which sections the mobile verdict form may record now, own first (same rule as reviews.js pendingForViewer, with labels). */
export function verdictOptions(cycle, type, { viewerId, fullAccess = false, namesById = new Map() }) {
  if (cycle?.status !== "open") return [];
  const pending = (cycle.sections ?? []).filter((s) => s.verdict === "pending");
  const own = pending.filter((s) => same(s.reviewerId, viewerId));
  const others = fullAccess ? pending.filter((s) => !same(s.reviewerId, viewerId)) : [];
  return [...own, ...others].map((s) => ({
    section: s.key,
    kind: sectionLabel(type, s.key),
    reviewerName: namesById.get(id(s.reviewerId)) ?? "—",
    own: same(s.reviewerId, viewerId),
  }));
}

/** Kinds the type reviews (for chips). */
export const reviewKinds = (type) => reviewSections(type).map((s) => ({ key: s.key, label: s.label }));
