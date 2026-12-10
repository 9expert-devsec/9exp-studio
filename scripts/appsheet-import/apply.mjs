// Round 98A — the AppSheet import WRITE (`--apply`), raw driver only (no Mongoose
// hooks / timestamps, so nothing else fires: no notifications, no work plans, no
// live markers). Idempotent: every document is upserted by its legacy key
// (legacy.source, legacy.sheet, legacy.id) — or a natural key for users (email),
// options (list + label), folders (folderId), counters (key) and archive projects
// (archive kind + year) — and only fields the plan owns are $set, so a second run
// with the same input reports every document "unchanged".
//
// Safety:
//   - refuses the production database name (PRODUCTION_DB) — round 98B adds an
//     explicit --i-mean-production flag; until then it can never write production
//   - prints host + database before the first write
//   - refuses to run without the unique legacy_key indexes unless --build-indexes
//   - ordered batches; the first error stops the run and names the row

import { randomBytes } from "node:crypto";
import { createRequire } from "node:module";
import { statusInfo } from "../../lib/tasks/types.js";
import { DEFAULT_PROJECT_ICON, PROJECT_TYPE } from "../../lib/projects/rules.js";
import { fold, text } from "./transform.mjs";

const require = createRequire(import.meta.url);
const mongoose = require("mongoose");
const bcrypt = require("bcryptjs");

export const PRODUCTION_DB = "9exp_studio_db";
export const PRODUCTION_HOST = "cluster0.qylk3eo.mongodb.net";

/** The host written in a Mongo URI (the SRV name, not the shard the driver lands on). */
export const uriHostOf = (uri) => {
  try {
    return new URL(String(uri).replace(/^mongodb(\+srv)?:/, "http:")).hostname.toLowerCase();
  } catch {
    return "";
  }
};
const BATCH = 500;
const LEGACY_KEY = { "legacy.source": 1, "legacy.sheet": 1, "legacy.id": 1 };
const LEGACY_INDEX = { name: "legacy_key", unique: true, partialFilterExpression: { "legacy.id": { $exists: true } } };
const oid = (v) => (v ? new mongoose.Types.ObjectId(String(v)) : null);

/**
 * The hard guard. Production ("9exp_studio_db") is written ONLY with
 * --i-mean-production AND when the URI host is the production cluster; the flag
 * is refused for any other database (it must never be a habit).
 */
export function assertWritableTarget(dbName, { iMeanProduction = false, uriHost = "" } = {}) {
  if (!dbName) throw new Error("--apply needs a target database (--db).");
  if (dbName === PRODUCTION_DB) {
    if (!iMeanProduction) throw new Error(`Refusing to --apply to the production database "${PRODUCTION_DB}" without --i-mean-production.`);
    if (uriHost !== PRODUCTION_HOST) throw new Error(`Refusing: --i-mean-production needs the production host ${PRODUCTION_HOST} (the URI points at "${uriHost || "?"}").`);
    return "production";
  }
  if (iMeanProduction) throw new Error(`--i-mean-production is only for "${PRODUCTION_DB}", not "${dbName}".`);
  return "non-production";
}

/** AppSheet role → a Studio role key for the INACTIVE accounts (D1). Never superadmin. */
export function roleForAppsheet(role) {
  const r = fold(role);
  if (/manager|admin/.test(r)) return "manager";
  if (/planner/.test(r)) return "publisher";
  if (/creator/.test(r)) return "editor";
  return "writer";
}

/** Plain text (post wording) → the editor's HTML (escaped, one <p> per line). */
export function textToHtml(s) {
  const esc = (x) => x.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  const lines = text(s).split(/\r?\n/);
  return lines.length === 1 && !lines[0] ? "" : lines.map((l) => `<p>${esc(l)}</p>`).join("");
}

/** Project / Content status from task statuses (lib/projects/status.js rules; cancelled tasks don't count). */
export function rollupStatus(tasks) {
  const live = tasks.filter((t) => statusInfo(t.type, t.status).group !== "cancelled");
  if (!live.length) return "open";
  const g = live.map((t) => statusInfo(t.type, t.status).group);
  if (g.every((x) => x === "completed")) return "completed";
  return g.some((x) => x === "completed" || x === "in_progress") ? "in_progress" : "open";
}

/** Ordered bulkWrite in batches; returns { inserted, updated, unchanged, upsertedIds }. Throws naming the row. */
// ── check mode: what a write WOULD do, without writing ─────────────────────
const getPath = (o, p) => p.split(".").reduce((x, k) => (x == null ? undefined : x[k]), o);
const canon = (v) =>
  JSON.stringify(v ?? null, (_, x) => (x && typeof x === "object" && x._bsontype === "ObjectId" ? `oid:${x.toHexString()}` : x instanceof Date ? `date:${x.toISOString()}` : x));
const sameValue = (a, b) => canon(a) === canon(b);
const matches = (doc, filter) => Object.entries(filter).every(([k, v]) => sameValue(getPath(doc, k), v));

/** Compare a batch of upsert / $max ops with the stored documents → a bulkWrite-shaped result. */
async function checkChunk(col, chunk) {
  const filters = chunk.map((op) => op.updateOne.filter);
  const docs = await col.find({ $or: filters }).toArray();
  const r = { upsertedCount: 0, modifiedCount: 0, matchedCount: 0, upsertedIds: {} };
  for (const op of chunk) {
    const { filter, update } = op.updateOne;
    const doc = docs.find((d) => matches(d, filter));
    if (!doc) {
      r.upsertedCount++;
      continue;
    }
    r.matchedCount++;
    const setDiffers = Object.entries(update.$set ?? {}).some(([k, v]) => !sameValue(getPath(doc, k), v));
    const maxRaises = Object.entries(update.$max ?? {}).some(([k, v]) => !(getPath(doc, k) >= v));
    if (setDiffers || maxRaises) r.modifiedCount++;
  }
  return r;
}

async function bulk(col, ops, label, rowOf, check = false) {
  const out = { inserted: 0, updated: 0, unchanged: 0, upsertedIds: new Map() };
  for (let i = 0; i < ops.length; i += BATCH) {
    const chunk = ops.slice(i, i + BATCH);
    let r;
    try {
      r = check ? await checkChunk(col, chunk) : await col.bulkWrite(chunk, { ordered: true });
    } catch (err) {
      const at = i + (err?.writeErrors?.[0]?.index ?? err?.result?.writeErrors?.[0]?.index ?? 0);
      throw new Error(`${label}: write failed at item ${at + 1}/${ops.length} (${rowOf ? rowOf(at) : "?"}): ${err.message}`);
    }
    out.inserted += r.upsertedCount;
    out.updated += r.modifiedCount;
    out.unchanged += r.matchedCount - r.modifiedCount;
    for (const [k, v] of Object.entries(r.upsertedIds ?? {})) out.upsertedIds.set(i + Number(k), v);
    process.stdout.write(`  ${label}: ${Math.min(i + BATCH, ops.length)}/${ops.length}\r`);
  }
  if (ops.length) process.stdout.write("\n");
  return out;
}

/** Upsert: `set` = the fields the plan owns (re-applied, unchanged on a re-run); `insertOnly` = first write only. */
const upsert = (filter, set, insertOnly = {}) => ({
  updateOne: { filter, update: { ...(Object.keys(set).length ? { $set: set } : {}), $setOnInsert: insertOnly }, upsert: true },
});

/**
 * Write the plan. @param {ReturnType<import("./plan.mjs").buildPlan>} plan
 * @param {{ uri: string, dbName: string, buildIndexes?: boolean, usersSheet?: object[], log?: Function }} opt
 */
export async function applyPlan(plan, { uri, dbName, buildIndexes = false, usersSheet = [], log = console.log, iMeanProduction = false, check = false }) {
  // check = compare only (no write of any kind) — allowed on any database.
  if (!check) assertWritableTarget(dbName, { iMeanProduction, uriHost: uriHostOf(uri) });
  const t0 = Date.now();
  const conn = await mongoose.createConnection(uri, { dbName, autoIndex: false, autoCreate: false }).asPromise();
  const host = conn.host ?? new URL(String(uri).replace(/^mongodb(\+srv)?:/, "http:")).hostname;
  log(`${check ? "CHECK (no writes)" : "APPLY"} → host ${uriHostOf(uri) || host} · database ${dbName}`);
  const db = conn.db;
  const C = (n) => db.collection(n);
  const now = new Date();
  const results = {};
  // Every write goes through here: check mode compares instead of writing.
  const run = (col, ops, label, rowOf) => bulk(col, ops, label, rowOf, check);
  try {
    // ── indexes ───────────────────────────────────────────────────────────
    for (const name of ["tasks", "contents"]) {
      const has = (await C(name).indexes()).some((i) => i.name === "legacy_key");
      if (!has && check) {
        log(`  ${name}: legacy_key index missing (check mode: not built)`);
        continue;
      }
      if (!has && !buildIndexes) throw new Error(`${name}: the unique legacy_key index is missing — build it deliberately or pass --build-indexes.`);
      if (!has) {
        await C(name).createIndex(LEGACY_KEY, LEGACY_INDEX);
        log(`  built ${name}.legacy_key`);
      }
    }

    // ── owner / creator: the first active superadmin ─────────────────────
    const owner = await C("users").find({ role: "superadmin", isActive: { $ne: false } }).sort({ createdAt: 1 }).limit(1).next();
    if (!owner) throw new Error("No active superadmin to own the archive projects.");
    log(`  archive owner / creator: ${owner.email}`);

    // ── D1: inactive accounts ─────────────────────────────────────────────
    const sheetRole = new Map(usersSheet.map((u) => [String(u.Email ?? "").trim().toLowerCase(), u.Role]));
    results.users = await run(
      C("users"),
      plan.accountsToCreate.map((a) =>
        upsert(
          { email: a.email },
          {},
          {
            email: a.email,
            name: a.name,
            role: roleForAppsheet(sheetRole.get(a.email)),
            isActive: false,
            passwordHash: bcrypt.hashSync(randomBytes(32).toString("hex"), 10),
            mustChangePassword: false,
            failedLoginCount: 0,
            legacy: a.legacy,
            createdAt: now,
            updatedAt: now,
          }
        )
      ),
      "users",
      (i) => plan.accountsToCreate[i]?.email
    );
    const userByEmail = new Map((await C("users").find({}, { projection: { email: 1 } }).toArray()).map((u) => [u.email, u._id]));
    const person = (p) => (p?.email ? (userByEmail.get(p.email) ?? null) : null);

    // ── options: reuse (case-insensitive) or create INACTIVE (hidden from pickers) ──
    const existing = await C("task_options").find({}).toArray();
    const optKey = (list, label) => `${list}|${fold(label)}`;
    const optId = new Map(existing.map((o) => [optKey(o.list, o.label), o._id]));
    const toCreate = plan.options.filter((o) => !optId.has(optKey(o.list, o.label)));
    results.options = await run(
      C("task_options"),
      toCreate.map((o, i) =>
        upsert(
          { list: o.list, label: o.label },
          {},
          {
            list: o.list,
            label: o.label,
            icon: o.list === "platform" ? "other" : null,
            ...(o.list === "post_type" ? { template: "general" } : {}),
            order: 1000 + i,
            active: false,
            createdBy: owner._id,
            createdAt: now,
            updatedAt: now,
          }
        )
      ),
      "options",
      (i) => `${toCreate[i]?.list}: ${toCreate[i]?.label}`
    );
    for (const o of await C("task_options").find({}).toArray()) optId.set(optKey(o.list, o.label), o._id);
    const opt = (list, label) => (label ? (optId.get(optKey(list, label)) ?? null) : null);

    // ── projects ──────────────────────────────────────────────────────────
    const all = [...plan.records, ...plan.archivePosts];
    const byProject = new Map();
    for (const r of all) {
      if (!byProject.has(r.archiveProject)) byProject.set(r.archiveProject, []);
      byProject.get(r.archiveProject).push(r);
    }
    const projOps = plan.archiveProjects.map((p) =>
      upsert(
        { archive: true, "legacy.source": "appsheet", "legacy.archive.kind": p.kind, "legacy.archive.year": p.year },
        {
          name: p.name,
          icon: DEFAULT_PROJECT_ICON,
          type: PROJECT_TYPE,
          owner: owner._id,
          members: [],
          status: rollupStatus(byProject.get(p.name) ?? []),
          createdBy: owner._id,
          contentSeq: p.contents,
          archive: true,
          legacy: p.legacy,
        },
        { startDate: null, endDate: null, description: "ข้อมูล Archive จาก AppSheet (นำเข้า 10 Dec 2026)", briefLink: "", cancelledAt: null, cancelledBy: null, createdAt: now, updatedAt: now }
      )
    );
    results.projects = await run(C("projects"), projOps, "projects", (i) => plan.archiveProjects[i]?.name);
    const projectId = new Map(
      (await C("projects").find({ archive: true, "legacy.source": "appsheet" }, { projection: { name: 1 } }).toArray()).map((p) => [p.name, p._id])
    );

    // ── contents: stock = one per item, posts = one per month (D3) ─────────
    const contentKeyOf = (r) => (r.type === "post" ? { sheet: "PublishingPlan", id: `posts-${r.contentKey.slice("post-month:".length)}` } : { sheet: r.legacy.sheet, id: r.legacy.id });
    const contents = new Map(); // contentKey → { project, name, key, tasks: [] }
    for (const r of all) {
      const c = contents.get(r.contentKey) ?? { project: r.archiveProject, name: r.contentName, key: contentKeyOf(r), tasks: [] };
      c.tasks.push(r);
      contents.set(r.contentKey, c);
    }
    const contentList = [];
    for (const [pname] of byProject) {
      const mine = [...contents.values()].filter((c) => c.project === pname).sort((a, b) => a.key.id.localeCompare(b.key.id));
      mine.forEach((c, i) => contentList.push({ ...c, number: i + 1 }));
    }
    results.contents = await run(
      C("contents"),
      contentList.map((c) =>
        upsert(
          { "legacy.source": "appsheet", "legacy.sheet": c.key.sheet, "legacy.id": c.key.id },
          {
            project: projectId.get(c.project),
            number: c.number,
            name: c.name,
            status: rollupStatus(c.tasks),
            createdBy: owner._id,
            taskSeq: c.tasks.length,
            archive: true,
            legacy: { source: "appsheet", sheet: c.key.sheet, id: c.key.id },
          },
          { description: "", briefLink: "", dueDate: null, createdAt: now, updatedAt: now }
        )
      ),
      "contents",
      (i) => `${contentList[i]?.key.sheet} ${contentList[i]?.key.id}`
    );
    const contentId = new Map(
      (await C("contents").find({ "legacy.source": "appsheet" }, { projection: { legacy: 1 } }).toArray()).map((c) => [`${c.legacy.sheet}|${c.legacy.id}`, c._id])
    );
    const contentOf = (r) => {
      const k = contentKeyOf(r);
      return contentId.get(`${k.sheet}|${k.id}`);
    };
    // Task number inside its content: stock = 1; month posts by Due, then AppSheet ID.
    const numberOf = new Map();
    for (const c of contentList) {
      [...c.tasks].sort((a, b) => (a.dueAt?.getTime() ?? 0) - (b.dueAt?.getTime() ?? 0) || a.legacy.id.localeCompare(b.legacy.id)).forEach((t, i) => numberOf.set(t, i + 1));
    }

    // ── stock tasks ───────────────────────────────────────────────────────
    const stockDoc = (r) => {
      const d = { related: r.details.related ?? null };
      const o = r.options;
      if (r.type === "clip") {
        d.videoType = opt("video_type", o.video_type);
        d.platforms = (o.platforms ?? []).map((p) => opt("platform", p)).filter(Boolean);
        d.fileLocation = r.details.fileLocation || "";
        d.workLevel = r.details.workLevel ?? null;
        d.relatedProductionId = null;
      } else if (r.type === "graphic") {
        d.platform = opt("platform", o.platform);
        d.workType = opt("work_type", o.work_type);
        d.workLevel = r.details.workLevel ?? null;
      } else if (r.type === "photo") {
        d.photoType = opt("photo_type", o.photo_type);
        d.editor = person(r.editor);
      } else if (r.type === "article") {
        d.articleType = opt("article_type", o.article_type);
        d.relatedAssets = [];
      }
      return {
        project: projectId.get(r.archiveProject),
        content: contentOf(r),
        number: numberOf.get(r),
        title: r.title,
        type: r.type,
        status: r.status,
        statusBeforeHold: null,
        assetStatus: null,
        assignee: person(r.assignee),
        startAt: r.startAt,
        dueAt: r.dueAt,
        description: "",
        details: d,
        ...(r.type === "article" ? {} : { folderId: r.folderId }),
        createdBy: owner._id,
        flow: r.flow ?? {},
        updatedBy: null,
        archive: true,
        legacy: r.legacy,
      };
    };
    const legacyFilter = (r) => ({ "legacy.source": "appsheet", "legacy.sheet": r.legacy.sheet, "legacy.id": r.legacy.id });
    const stamp = (r) => {
      const at = r.startAt ?? r.dueAt ?? now;
      return { createdAt: at, updatedAt: r.dueAt ?? at };
    };
    results.stockTasks = await run(
      C("tasks"),
      plan.records.map((r) => upsert(legacyFilter(r), stockDoc(r), stamp(r))),
      "stock tasks",
      (i) => `${plan.records[i]?.sheet} row ${plan.records[i]?.row} ${plan.records[i]?.folderId}`
    );
    const taskIdByFolder = new Map();
    for (const t of await C("tasks").find({ folderId: { $type: "string" } }, { projection: { folderId: 1, archive: 1 } }).sort({ archive: 1, _id: 1 }).toArray()) {
      if (!taskIdByFolder.has(t.folderId)) taskIdByFolder.set(t.folderId, t._id); // Studio (live) first: D2
    }

    // ── folders (Graphic / Photo) ─────────────────────────────────────────
    const folderRecs = plan.records.filter((r) => r.type === "graphic" || r.type === "photo");
    results.folders = await run(
      C("task_folders"),
      folderRecs.map((r) =>
        upsert({ folderId: r.folderId }, {}, { folderId: r.folderId, suffix: r.folderId.slice(-1), project: projectId.get(r.archiveProject), name: r.title, location: r.fileLocation || "", createdBy: owner._id, legacy: { source: "appsheet" }, createdAt: now, updatedAt: now })
      ),
      "folders",
      (i) => folderRecs[i]?.folderId
    );

    // ── posts (archive in month contents; D12 live → standalone) ──────────
    const postDetails = (r) => ({
      platform: opt("platform", r.options.platform),
      workType: opt("post_type", r.options.post_type),
      brief: textToHtml(r.details.brief),
      related: r.details.related ?? null,
      // imported stock → its task; Studio (D2) → the Studio task (by Folder ID, or the title match from the plan).
      relatedAssets: (r.assetResolution ?? [])
        .map((a) => (a.to === "imported" ? taskIdByFolder.get(a.id) : a.to === "studio" ? (a.taskId ? oid(a.taskId) : taskIdByFolder.get(a.id)) : null))
        .filter(Boolean),
    });
    const postFlow = (r, platformId) =>
      r.publishLink ? { publishLinks: [{ platformId: platformId ? String(platformId) : null, url: r.publishLink, postedAt: r.dueAt }] } : {};
    const archivePostOps = plan.archivePosts.map((r) => {
      const details = postDetails(r);
      return upsert(
        legacyFilter(r),
        {
          project: projectId.get(r.archiveProject),
          content: contentOf(r),
          number: numberOf.get(r),
          title: r.title,
          type: "post",
          status: r.status,
          statusBeforeHold: null,
          assetStatus: null,
          assignee: person(r.assignee),
          startAt: null,
          dueAt: r.dueAt,
          description: r.description,
          details,
          createdBy: owner._id,
          flow: postFlow(r, details.platform),
          updatedBy: null,
          archive: true,
          legacy: r.legacy,
        },
        stamp(r)
      );
    });
    results.archivePosts = await run(C("tasks"), archivePostOps, "archive posts", (i) => `PublishingPlan row ${plan.archivePosts[i]?.row} ${plan.archivePosts[i]?.legacy.id}`);

    // D12 live posts: standalone; a NEW one takes the next standalone number.
    const liveOps = [];
    for (const r of plan.livePosts) {
      const found = await C("tasks").findOne(legacyFilter(r), { projection: { number: 1 } });
      const number =
        found?.number ??
        (check
          ? ((await C("task_counters").findOne({ key: "standalone" }))?.seq ?? 0) + 1
          : (await C("task_counters").findOneAndUpdate({ key: "standalone" }, { $inc: { seq: 1 } }, { upsert: true, returnDocument: "after" })).seq);
      const details = postDetails(r);
      liveOps.push(
        upsert(
          legacyFilter(r),
          { project: null, content: null, number, title: r.title, type: "post", status: r.status, statusBeforeHold: null, assetStatus: null, assignee: person(r.assignee), startAt: null, dueAt: r.dueAt, description: r.description, details, createdBy: owner._id, flow: postFlow(r, details.platform), updatedBy: null, archive: false, legacy: r.legacy },
          stamp(r)
        )
      );
    }
    results.livePosts = await run(C("tasks"), liveOps, "live posts", (i) => `PublishingPlan ${plan.livePosts[i]?.legacy.id}`);

    // ── one "นำเข้าจาก AppSheet" activity per task (keyed — never twice) ──
    const imported = await C("tasks").find({ "legacy.source": "appsheet" }, { projection: { project: 1, legacy: 1, createdAt: 1 } }).toArray();
    results.activity = await run(
      C("task_activities"),
      imported.map((t) =>
        upsert(
          { task: t._id, type: "created", "data.importedFrom": "AppSheet" },
          {},
          { task: t._id, project: t.project ?? null, actor: null, type: "created", data: { importedFrom: "AppSheet", sheet: String(t.legacy.sheet).trim(), legacyId: t.legacy.id }, createdAt: now }
        )
      ),
      "activity",
      (i) => imported[i]?.legacy?.id
    );

    // ── Folder counters: only ever UP (round 96 §7) ────────────────────────
    const counterOps = plan.counters
      .filter((c) => c.appsheetMax > 0)
      .map((c) => ({ updateOne: { filter: { key: c.key }, update: { $max: { seq: c.appsheetMax }, $setOnInsert: { createdAt: now } }, upsert: true } }));
    results.counters = await run(C("folder_counters"), counterOps, "folder counters", (i) => plan.counters.filter((c) => c.appsheetMax > 0)[i]?.key);

    results.seconds = Math.round((Date.now() - t0) / 100) / 10;
    return results;
  } finally {
    await conn.close();
  }
}

/** Counts summary line per result. */
export const resultLine = (k, r) => (typeof r === "object" ? `${k}: inserted ${r.inserted} · updated ${r.updated} · unchanged ${r.unchanged}` : `${k}: ${r}`);
