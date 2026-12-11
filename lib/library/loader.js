// Content Library read model (round 69). Server only.
//
// Visibility: Content Library had no access rule (its nav item was a placeholder),
// so — per the round-69 ruling — every signed-in Studio user sees it, across every
// project and standalone task. It lists FINISHED work only (lib/library/rules.js
// libraryMatch), never Post / Production / cancelled / stopped tasks.
//
// The library is small (finished tasks of 4 types), so ONE query loads every
// library task with its completion time (lib/tasks/allTasks.js completionStages:
// the type's stamp — Photo flow.readyAt · Article flow.publishedAt — else the latest
// Activity INTO a done status, else updatedAt), shapes it, and search / filters /
// counts / sort / paging run in memory over the shaped rows (pure: rules.js).
// Revisit (move filters into the pipeline) if the library grows past a few
// thousand items.
//
// Clip cover: a Graphic with a photo in the SAME content item (rules.js clipCover).

import "server-only";
import dbConnect from "@/lib/db";
import { formatThaiDateTime, formatThaiDay, keyYear } from "@/lib/projects/format";
import { bangkokDayKey } from "@/lib/integrations/youtubeRules";
import { clipCover, libraryMatch, matchesFilters, sortItems, typeCounts, usageSummary, NO_PROJECT, STANDALONE_NAME } from "@/lib/library/rules";
import { completionStages } from "@/lib/tasks/allTasks";
import { normalizeRelated, relatedTypeOf, RELATED_TYPES } from "@/lib/tasks/related";
import { statusInfo } from "@/lib/tasks/types";
import { STANDALONE_LABEL } from "@/lib/tasks/standalone";
import Content from "@/models/Content";
import Project from "@/models/Project";
import Task from "@/models/Task";
import TaskFolder from "@/models/TaskFolder";
import TaskOption from "@/models/TaskOption";
import User from "@/models/User";

const FIELDS = {
  title: 1,
  type: 1,
  status: 1,
  project: 1,
  content: 1,
  folderId: 1,
  number: 1,
  assignee: 1,
  updatedAt: 1,
  _doneAt: 1,
  "details.related": 1,
  "details.relatedCourse": 1,
  "details.relatedProgram": 1,
  "details.relatedSkill": 1,
  "details.platforms": 1,
  "details.platform": 1,
  "details.fileLocation": 1,
  "details.photos": 1,
  "flow.publishedUrl": 1,
  archive: 1,
  legacy: { id: 1, source: 1 },
};
const pad2 = (n) => String(n ?? "").padStart(2, "0");
const byIds = async (Model, ids, select) => {
  const list = [...new Set(ids.filter(Boolean).map(String))];
  if (!list.length) return new Map();
  const rows = await Model.find({ _id: { $in: list } }).select(select).lean();
  return new Map(rows.map((r) => [String(r._id), r]));
};

/** Every library task, shaped for the table / grid / panel. */
async function loadItems() {
  await dbConnect();
  const docs = await Task.aggregate([{ $match: libraryMatch() }, ...completionStages, { $project: FIELDS }]);
  const platformIds = docs.flatMap((t) => [...(t.details?.platforms ?? []), t.details?.platform].filter(Boolean).map(String));
  const clipContents = docs.filter((t) => t.type === "clip" && t.content).map((t) => t.content);
  const [projects, contents, users, options, folders, graphics] = await Promise.all([
    byIds(Project, docs.map((t) => t.project), "name status"),
    byIds(Content, docs.map((t) => t.content), "name number"),
    byIds(User, docs.map((t) => t.assignee), "name"),
    byIds(TaskOption, platformIds, "label"),
    (async () => {
      const ids = [...new Set(docs.map((t) => t.folderId).filter(Boolean))];
      const rows = ids.length ? await TaskFolder.find({ folderId: { $in: ids } }).select("folderId location name").lean() : [];
      return new Map(rows.map((f) => [f.folderId, f]));
    })(),
    clipContents.length
      ? Task.find({ type: "graphic", content: { $in: clipContents }, "details.photos.0": { $exists: true } })
          .select("content status folderId number updatedAt details.photos")
          .lean()
      : [],
  ]);

  return docs.map((t) => {
    const d = t.details ?? {};
    const project = t.project ? projects.get(String(t.project)) : null;
    const content = t.content ? contents.get(String(t.content)) : null;
    const rel = normalizeRelated(d).related;
    const relType = rel ? RELATED_TYPES.find((x) => x.key === relatedTypeOf(rel.kind)) : null;
    const pIds = [...(d.platforms ?? []), d.platform].filter(Boolean).map(String);
    const doneAt = t._doneAt ? new Date(t._doneAt) : null;
    const doneKey = doneAt ? bangkokDayKey(doneAt) : null;
    const folder = t.folderId ? folders.get(t.folderId) : null;
    // Round 99: a task's OWN images (details.photos — Graphic uploads, and the AppSheet
    // archive images of every type) come first; a clip without one borrows its
    // Graphic's cover. Live clips / photos / articles never carry details.photos.
    const own = (d.photos ?? []).filter((x) => x?.url);
    const image = own[0]?.url ?? null;
    const borrowed = !image && t.type === "clip" ? clipCover(t, graphics) : null;
    return {
      id: String(t._id),
      type: t.type,
      status: t.status,
      title: t.title,
      folderId: t.type === "article" ? null : t.folderId || `TASK ${pad2(t.number)}`,
      projectId: t.project ? String(t.project) : "",
      projectName: t.project ? project?.name ?? "—" : STANDALONE_NAME,
      contentName: content?.name ?? null,
      related: rel ? { refId: rel.refId, code: rel.snapshot.code, name: rel.snapshot.name, typeLabel: relType?.label ?? "" } : null,
      platformIds: pIds,
      platformText: pIds.map((id) => options.get(id)?.label).filter(Boolean).join(", "),
      assigneeName: t.assignee ? users.get(String(t.assignee))?.name ?? "—" : "—",
      doneTs: doneAt ? doneAt.getTime() : 0,
      doneLabel: doneKey ? formatThaiDay(doneKey, { weekday: false, year: true }) : "—",
      doneYear: doneKey ? keyYear(doneKey) : null,
      fileLocation: t.type === "clip" ? d.fileLocation || "" : t.type === "article" ? "" : folder?.location || "",
      articleUrl: t.type === "article" ? t.flow?.publishedUrl || null : null,
      cover: image ? { url: image, fromGraphic: null } : borrowed,
      // Round 85: every image the detail panel's lightbox can page through.
      images: own.length ? own.map((x) => ({ url: x.url })) : borrowed ? [{ url: borrowed.url }] : [],
      statusLabel: statusInfo(t.type, t.status)?.label ?? t.status,
      // Round 97: archive items are shown (finished work) with an "Archive" badge;
      // `year` (completion year) filters them like any item.
      archive: t.archive === true,
      legacyCode: t.legacy?.source === "appsheet" ? t.legacy.id ?? null : null,
    };
  });
}

/** Round 80: the same items for the Content Inventory report (lib/reports/inventory.js). */
export const loadLibraryItems = loadItems;

/** Distinct filter options from the whole library. */
function facets(items) {
  const rel = new Map();
  const plat = new Map();
  const proj = new Map();
  const years = new Set();
  for (const i of items) {
    if (i.related) rel.set(i.related.refId, `${i.related.typeLabel} · ${i.related.name || i.related.code}`);
    i.platformIds.forEach((id, k) => {
      const label = i.platformText.split(", ")[k];
      if (label) plat.set(id, label);
    });
    proj.set(i.projectId || NO_PROJECT, i.projectName);
    if (i.doneYear) years.add(i.doneYear);
  }
  const sorted = (m) => [...m].map(([value, label]) => ({ value, label })).sort((a, b) => a.label.localeCompare(b.label, "th"));
  return {
    related: sorted(rel),
    platforms: sorted(plat),
    projects: sorted(proj).sort((a, b) => Number(a.value === NO_PROJECT) - Number(b.value === NO_PROJECT)),
    years: [...years].sort((a, b) => b - a),
  };
}

/**
 * Round 93 — "ใช้ในโพสต์", computed at READ time from the source of truth (ONE
 * query for the whole library; shared with the Content Inventory report): every
 * Post / Article — in any project or none — that lists an asset in its Related
 * Assets and is not cancelled (deleted tasks are gone from the collection). Any
 * other status counts. Related Assets are stored as ObjectIds in a Mixed field
 * (no schema casting), so ids are compared as strings here — the old per-item
 * lookup queried with a STRING id and never matched, so every item read
 * "ยังไม่ถูกใช้".
 * @returns {Promise<Map<string, object[]>>} asset id → users, newest first (Due / publish date)
 */
export async function loadAssetUsage() {
  await dbConnect();
  const rows = await Task.find({ type: { $in: ["post", "article"] }, "details.relatedAssets.0": { $exists: true } })
    .select("title type status project dueAt createdAt details.relatedAssets details.platform details.platforms flow.publishedAt")
    .lean();
  const live = rows.filter((r) => statusInfo(r.type, r.status)?.group !== "cancelled");
  const optionIds = live.flatMap((r) => [...(r.details?.platforms ?? []), r.details?.platform].filter(Boolean).map(String));
  const [projects, options] = await Promise.all([
    byIds(Project, live.map((r) => r.project), "name"),
    byIds(TaskOption, optionIds, "label icon"),
  ]);
  const map = new Map();
  for (const r of live) {
    const info = statusInfo(r.type, r.status);
    const pid = [...(r.details?.platforms ?? []), r.details?.platform].filter(Boolean).map(String)[0];
    const platform = pid ? options.get(pid) : null;
    const when = r.type === "article" && r.flow?.publishedAt ? r.flow.publishedAt : r.dueAt;
    const user = {
      id: String(r._id),
      title: r.title,
      type: r.type,
      status: r.status,
      statusLabel: info?.label ?? r.status,
      group: info?.group ?? "open",
      projectName: r.project ? (projects.get(String(r.project))?.name ?? "—") : STANDALONE_LABEL,
      platform: platform ? { icon: platform.icon ?? null, label: platform.label } : null,
      whenTs: when ? new Date(when).getTime() : new Date(r.createdAt ?? 0).getTime(),
      whenLabel: when ? formatThaiDateTime(when) : "",
    };
    for (const a of new Set((r.details?.relatedAssets ?? []).map(String))) map.set(a, [...(map.get(a) ?? []), user]);
  }
  for (const list of map.values()) list.sort((a, b) => b.whenTs - a.whenTs);
  return map;
}

/**
 * The library for the page.
 * @param {ReturnType<import("./rules.js").parseLibraryParams>} p
 */
export async function loadLibrary(p) {
  const [loaded, usage] = await Promise.all([loadItems(), loadAssetUsage()]);
  // Round 93: every item carries its use count (the "ใช้แล้ว N" chip).
  const items = loaded.map((i) => ({ ...i, usedCount: usage.get(i.id)?.length ?? 0 }));
  const base = items.filter((i) => matchesFilters(i, p));
  const counts = typeCounts(base);
  const list = sortItems(p.type ? base.filter((i) => i.type === p.type) : base, p.sort);
  let selected = null;
  if (p.item) {
    const it = items.find((i) => i.id === p.item);
    if (it) {
      const users = usage.get(it.id) ?? [];
      selected = { ...it, usage: { summary: usageSummary(users), list: users } };
    }
  }
  return { total: list.length, rows: list.slice(0, p.show), counts, facets: facets(items), selected, empty: items.length === 0 };
}

