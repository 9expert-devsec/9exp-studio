// Content Library rules (round 69) — pure (no DB, no React): shared by the loader
// (lib/library/loader.js), the page, the "ใช้เป็น Related Asset" action and node
// checks.
//
// INCLUSION — finished work only, derived from the CURRENT status (no flag to keep
// in sync): Clip / Graphic at เสร็จสมบูรณ์ (done), Photo at พร้อมใช้งาน (ready,
// legacy "retouched" too), Article at เผยแพร่แล้ว (published). The same "done"
// lists as Related Assets readiness (lib/tasks/types.js ASSET_TASK_TYPES). Post,
// Production and cancelled / stopped tasks never appear; a finished task reopened
// for edits leaves the library until it is finished again.
//
// URL state (the page derives everything from it): ?view=grid (table is the
// default) &type= &rel= (related refId) &platform= (option id) &project= (id or
// "none" = งานเดี่ยว) &year= (ค.ศ. of completion; an old พ.ศ. link still works) &sort= &q= &show= (rows shown,
// load-more in steps of 50) &item= (the open detail panel) — and ?task= (Task
// Detail panel, owned by components/tasks/TaskDetailPanel).

import { ASSET_TASK_TYPES, LEGACY_STATUS_ALIASES, canonicalStatus } from "../tasks/types.js";
import { RELATED_ASSETS_MAX } from "../tasks/assets.js";

export const LIBRARY_TYPES = ["clip", "graphic", "photo", "article"];
export const TYPE_LABEL = { clip: "Clip", graphic: "Graphic", photo: "Photo", article: "Article" };
// Type colours: lib/tasks/typeStyles.js (round 74 — the one source).
export const NO_PROJECT = "none";
export const STANDALONE_NAME = "งานเดี่ยว";
export const PAGE_SIZE = 50;

/** Stored status keys (legacy included) that count as finished, per type. */
export const LIBRARY_DONE = Object.fromEntries(
  LIBRARY_TYPES.map((t) => {
    const done = ASSET_TASK_TYPES[t].done;
    const legacy = Object.entries(LEGACY_STATUS_ALIASES[t] ?? {}).filter(([, to]) => done.includes(to)).map(([from]) => from);
    return [t, [...done, ...legacy]];
  })
);

/** The Mongo clause for library tasks. */
export const libraryMatch = () => ({ $or: LIBRARY_TYPES.map((type) => ({ type, status: { $in: LIBRARY_DONE[type] } })) });

/** Is this task in the library right now? */
export const isLibraryItem = (task) =>
  !!task && LIBRARY_TYPES.includes(task.type) && ASSET_TASK_TYPES[task.type].done.includes(canonicalStatus(task.type, task.status));

// ─── URL ─────────────────────────────────────────────────────────────────────
export const SORTS = [
  { key: "latest", label: "ล่าสุด" },
  { key: "oldest", label: "เก่าสุด" },
  { key: "name", label: "ชื่อ A–Z" },
];
// Column sorts (table headers): key → [asc, desc] values of ?sort=.
export const COLUMN_SORTS = {
  name: ["name", "name-desc"],
  project: ["project", "project-desc"],
  platform: ["platform", "platform-desc"],
  assignee: ["assignee", "assignee-desc"],
  done: ["oldest", "latest"],
};
const ALL_SORTS = new Set([...SORTS.map((s) => s.key), ...Object.values(COLUMN_SORTS).flat()]);
const ID = /^[a-f0-9]{24}$/i;
const one = (v) => (Array.isArray(v) ? v[0] : v);
const str = (v) => (typeof one(v) === "string" ? one(v).trim() : "");

/** Everything the page reads from its URL. */
export function parseLibraryParams(sp) {
  const type = str(sp?.type);
  const project = str(sp?.project);
  const year = Number(str(sp?.year));
  const show = Number(str(sp?.show));
  const sort = str(sp?.sort);
  const item = str(sp?.item);
  return {
    view: str(sp?.view) === "grid" ? "grid" : "table",
    type: LIBRARY_TYPES.includes(type) ? type : "",
    rel: str(sp?.rel).slice(0, 80),
    platform: ID.test(str(sp?.platform)) ? str(sp?.platform) : "",
    project: project === NO_PROJECT || ID.test(project) ? project : "",
    // Round 78: years are ค.ศ.; a pre-78 link carries พ.ศ. (≥ 2500) → − 543.
    year: Number.isInteger(year) && year >= 1900 && year <= 2700 ? (year >= 2500 ? year - 543 : year) : null,
    sort: ALL_SORTS.has(sort) ? sort : "latest",
    q: str(sp?.q).slice(0, 100),
    show: Number.isInteger(show) && show > PAGE_SIZE ? Math.min(show, 2000) : PAGE_SIZE,
    item: ID.test(item) ? item : "",
  };
}

/** "?…" for `p` with `patch` applied; defaults left out ("" when nothing). Filter changes reset `show`. */
export function libraryQuery(p, patch = {}) {
  const n = { ...p, ...patch };
  const resetShow = Object.keys(patch).some((k) => !["show", "item", "view"].includes(k));
  const qs = new URLSearchParams();
  if (n.view === "grid") qs.set("view", "grid");
  if (n.q) qs.set("q", n.q);
  if (n.type) qs.set("type", n.type);
  if (n.rel) qs.set("rel", n.rel);
  if (n.platform) qs.set("platform", n.platform);
  if (n.project) qs.set("project", n.project);
  if (n.year) qs.set("year", String(n.year));
  if (n.sort && n.sort !== "latest") qs.set("sort", n.sort);
  if (!resetShow && n.show > PAGE_SIZE) qs.set("show", String(n.show));
  if (n.item) qs.set("item", n.item);
  const s = qs.toString();
  return s ? `?${s}` : "?";
}

// ─── Clip cover ──────────────────────────────────────────────────────────────
/**
 * A Clip's cover (round 69): the image of a linked Graphic — a Graphic task in the
 * SAME content item as the Clip that has at least one photo. Several → prefer a
 * finished one, then the most recently updated. None → null (fallback cover:
 * type colour + Folder ID + clip name). Clips never borrow across contents.
 * @param {{ content?: unknown }} clip
 * @param {{ _id, content, status, folderId?, number?, updatedAt?, details?: { photos?: { url: string }[] } }[]} graphics
 * @returns {{ url: string, fromGraphic: string } | null}  fromGraphic = the Graphic's Folder ID / task id label
 */
export function clipCover(clip, graphics) {
  if (!clip?.content) return null;
  const same = (graphics ?? []).filter((g) => g.content && String(g.content) === String(clip.content) && g.details?.photos?.[0]?.url);
  if (!same.length) return null;
  same.sort(
    (a, b) =>
      Number(isLibraryItem({ type: "graphic", status: b.status })) - Number(isLibraryItem({ type: "graphic", status: a.status })) ||
      new Date(b.updatedAt ?? 0).getTime() - new Date(a.updatedAt ?? 0).getTime()
  );
  const g = same[0];
  return { url: g.details.photos[0].url, fromGraphic: g.folderId || `TASK ${String(g.number ?? "").padStart(2, "0")}` };
}

/** Cloudinary delivery URL with a fill transform (non-Cloudinary URLs unchanged). */
export const coverUrl = (url, w = 640, h = 360) =>
  typeof url === "string" && url.includes("/image/upload/") ? url.replace("/image/upload/", `/image/upload/c_fill,w_${w},h_${h},f_auto,q_auto/`) : url;

// ─── search / filter / sort (over shaped items) ─────────────────────────────
const norm = (s) => String(s ?? "").toLocaleLowerCase("th");

/** Name, Folder ID, related course / program / skill (code + name), project name. */
export function matchesSearch(item, q) {
  const needle = norm(q).trim();
  if (!needle) return true;
  return [item.title, item.folderId, item.related?.name, item.related?.code, item.projectName].some((v) => norm(v).includes(needle));
}

/** All filters except `type` (the type chips count over the rest). */
export function matchesFilters(item, p) {
  if (!matchesSearch(item, p.q)) return false;
  if (p.rel && item.related?.refId !== p.rel) return false;
  if (p.platform && !item.platformIds.includes(p.platform)) return false;
  if (p.project === NO_PROJECT && item.projectId) return false;
  if (p.project && p.project !== NO_PROJECT && item.projectId !== p.project) return false;
  if (p.year && item.doneYear !== p.year) return false;
  return true;
}

// "en" collation: Latin A–Z first, then Thai in correct Thai order (leading vowels handled).
const cmpText = (a, b) => String(a ?? "").localeCompare(String(b ?? ""), "en");
/** Sort shaped items by ?sort= (ties → latest first). */
export function sortItems(items, sort) {
  const byDone = (a, b) => b.doneTs - a.doneTs;
  const desc = sort.endsWith("-desc");
  const key = sort.replace(/-desc$/, "");
  const field = { name: "title", project: "projectName", platform: "platformText", assignee: "assigneeName" }[key];
  const out = [...items];
  if (sort === "oldest") out.sort((a, b) => a.doneTs - b.doneTs);
  else if (field) out.sort((a, b) => (desc ? -1 : 1) * cmpText(a[field], b[field]) || byDone(a, b));
  else out.sort(byDone);
  return out;
}

/** Counts per type over the items that pass every other filter. */
export function typeCounts(items) {
  const c = Object.fromEntries(LIBRARY_TYPES.map((t) => [t, 0]));
  for (const i of items) c[i.type]++;
  return { all: items.length, ...c };
}

// ─── "ใช้เป็น Related Asset" ─────────────────────────────────────────────────
/**
 * May `asset` be appended to `target`'s Related Assets? (pure; the action also
 * checks the viewer can edit the target with lib/projects/access.js canEditTask.)
 * @returns {{ ok: true } | { ok: false, error: string }}
 */
export function canAppendAsset(target, asset, { canEdit }) {
  if (!target || !["post", "article"].includes(target.type)) return { ok: false, error: "เลือกงาน Post หรือ Article" };
  if (!canEdit) return { ok: false, error: "คุณแก้ไขงานนี้ไม่ได้" };
  if (!asset || !LIBRARY_TYPES.includes(asset.type)) return { ok: false, error: "งานนี้ใช้เป็น Related Asset ไม่ได้" };
  if (String(target._id) === String(asset._id)) return { ok: false, error: "งานใช้ตัวเองเป็น Related Asset ไม่ได้" };
  const ids = (target.details?.relatedAssets ?? []).map(String);
  if (ids.includes(String(asset._id))) return { ok: false, error: "งานนี้มีชิ้นงานนี้อยู่แล้ว" };
  if (ids.length >= RELATED_ASSETS_MAX) return { ok: false, error: `งานนี้มี Related Assets ครบ ${RELATED_ASSETS_MAX} ชิ้นแล้ว` };
  return { ok: true };
}

/** "2 โพสต์ (เผยแพร่แล้ว)" · "3 โพสต์ (เผยแพร่แล้ว 1 · กำลังทำ 2)" · "ยังไม่ถูกใช้". */
export function usageSummary(users) {
  const list = users ?? [];
  if (!list.length) return "ยังไม่ถูกใช้";
  const published = list.filter((u) => u.status === "published").length;
  const other = list.length - published;
  const detail = !other ? "เผยแพร่แล้ว" : !published ? "ยังไม่เผยแพร่" : `เผยแพร่แล้ว ${published} · ยังไม่เผยแพร่ ${other}`;
  return `${list.length} โพสต์ (${detail})`;
}
