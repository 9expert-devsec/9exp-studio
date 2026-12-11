// Round 99 — AppSheet archive images → Cloudinary → the archive tasks' preview.
//
//   node --env-file=.env.local scripts/appsheet-import/index.mjs images [--upload] [--apply]
//        [--db <name>] [--i-mean-production] [--files <dir>] [--out <dir>] [--limit N]
//        [--images-dir <dir>]…   (round 99B: repeatable; the image roots are merged in order)
//
// dry-run (default): reads the archive tasks (read-only), matches each task's legacy
//   image path (legacy.raw.Thumbnail, or an image path in legacy.raw.Video) to a
//   file in the Drive download, and reports matched / missing / MB to upload.
// --upload: uploads the matched IMAGES (png / jpg / jpeg / gif / webp — never video)
//   to Cloudinary with a deterministic public_id studio/legacy/<type>/<FolderID>/<stem>
//   and overwrite:false (a re-run returns the stored asset, never a duplicate), an
//   incoming transformation (long edge ≤ 2048 px, quality auto), concurrency 4, one
//   retry on a network / 5xx error; failures are listed and don't stop the rest.
// --apply: $set details.photos = [{ url, publicId, width, height }] — the shape live
//   Graphic tasks use — ONLY on archive tasks that have none yet (filter
//   { _id, archive: true, "legacy.source": "appsheet", "details.photos.0": absent }).
//   Production needs --i-mean-production + the production host (apply.mjs guard) and
//   waits 10 s. --apply needs --upload in the same run (an already-uploaded file
//   costs one upload call that returns the stored asset — no new storage).
// A JSON map (task id → public_id / url, or why it's missing) goes to the reports folder.

import { createRequire } from "node:module";
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { indexFiles } from "./files.mjs";
import { assertWritableTarget, uriHostOf, PRODUCTION_DB } from "./apply.mjs";

const require = createRequire(import.meta.url);
const mongoose = require("mongoose");

export const IMAGE_EXT = /\.(png|jpe?g|gif|webp)$/i;
const DATA = "D:\\workspace\\data\\appsheet";
const CONCURRENCY = 4;
export const INCOMING = [{ width: 2048, height: 2048, crop: "limit", quality: "auto" }];

/** An AppSheet file reference → a normalised relative path ("Graphic_Images/x.png"), or "" when it isn't a path. */
export function normalizeRef(ref) {
  let s = String(ref ?? "").trim().replace(/\\/g, "/").replace(/^\/+/, "");
  if (!s || s.startsWith("#") || /^https?:/i.test(s) || !s.includes("/")) return "";
  try {
    s = decodeURIComponent(s);
  } catch {
    // keep as is
  }
  return s;
}

/** The task's image references (deduped; images only — a video path is never returned). */
export function imageRefs(raw = {}) {
  const out = [];
  for (const v of [raw.Thumbnail, raw.Video]) {
    const r = normalizeRef(v);
    if (r && IMAGE_EXT.test(r) && !out.some((x) => x.toLowerCase() === r.toLowerCase())) out.push(r);
  }
  return out;
}

/** Case-insensitive lookup: lower-cased relative path → { rel, size, full }. */
export function caseInsensitiveIndex(files) {
  const m = new Map();
  for (const [rel, f] of files) if (!m.has(rel.toLowerCase())) m.set(rel.toLowerCase(), { rel, ...f });
  return m;
}
/** Several Drive download roots (round 99B) → one { parts, files } index; an earlier root wins a path. */
export function mergeIndexes(indexes) {
  const files = new Map();
  const parts = [];
  for (const ix of indexes) {
    parts.push(...ix.parts);
    for (const [rel, f] of ix.files) if (!files.has(rel)) files.set(rel, f);
  }
  return { provided: indexes.some((ix) => ix.provided), parts, files };
}

export const matchFile = (index, ref) => index.get(String(ref).toLowerCase()) ?? null;

/** Deterministic public_id: studio/legacy/<type>/<FolderID or legacy id>/<file stem>. */
export function publicIdFor(task, ref) {
  const stem = path.posix.basename(ref).replace(/\.[^.]+$/, "");
  const folder = String(task.folderId || task.legacy?.id || "unknown").replace(/[^A-Za-z0-9_-]/g, "_");
  return `studio/legacy/${task.type}/${folder}/${stem.replace(/[^A-Za-z0-9._-]/g, "_")}`;
}

/** Retry once when the failure looks like the network or Cloudinary's side (no HTTP code, or 5xx / 429). */
const retryable = (err) => {
  const code = err?.http_code ?? err?.error?.http_code;
  return !code || code >= 500 || code === 429;
};

async function pool(items, n, fn) {
  let i = 0;
  const workers = Array.from({ length: Math.min(n, items.length) }, async () => {
    while (i < items.length) {
      const k = i++;
      await fn(items[k], k);
    }
  });
  await Promise.all(workers);
}

function args(argv) {
  const out = { upload: false, apply: false };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--upload") out.upload = true;
    else if (a === "--apply") out.apply = true;
    else if (a === "--dry-run") continue;
    else if (a === "--i-mean-production") out.iMeanProduction = true;
    else if (a === "--limit") {
      out.limit = Number(argv[++i]);
      if (!Number.isInteger(out.limit) || out.limit < 1) throw new Error("--limit needs a positive whole number");
    } else if (a === "--images-dir") {
      const v = argv[++i];
      if (!v || v.startsWith("--")) throw new Error("--images-dir needs a value");
      (out.imagesDirs ??= []).push(v);
    } else if (a === "--db" || a === "--files" || a === "--out") {
      const v = argv[++i];
      if (!v || v.startsWith("--")) throw new Error(`${a} needs a value`);
      out[a.slice(2)] = v;
    } else throw new Error(`Unknown argument ${a}`);
  }
  if (out.iMeanProduction && !out.apply) throw new Error("--i-mean-production is only valid together with --apply.");
  if (out.apply && !out.upload) throw new Error("--apply needs --upload in the same run (already-uploaded files are returned, not re-uploaded).");
  return out;
}

const stamp = () => new Date(Date.now() + 7 * 3600e3).toISOString().replace(/[-:]/g, "").replace("T", "-").slice(0, 15);
const MB = (n) => Math.round((n / 1048576) * 10) / 10;

export async function imagesMain(argv) {
  const opt = args(argv);
  const dbName = opt.db ?? process.env.MONGODB_DB_NAME;
  const uri = process.env.MONGODB_URI;
  if (!uri || !dbName) throw new Error("MONGODB_URI / MONGODB_DB_NAME not set.");
  // The production guard runs before anything connects.
  const target = opt.apply ? assertWritableTarget(dbName, { iMeanProduction: !!opt.iMeanProduction, uriHost: uriHostOf(uri) }) : null;
  const outDir = path.resolve(opt.out ?? path.join(DATA, "reports", `${stamp()}-images`));
  mkdirSync(outDir, { recursive: true });
  const mode = [opt.upload && "UPLOAD", opt.apply && "APPLY"].filter(Boolean).join(" + ") || "dry-run";
  console.log(`images ${mode} · ${uriHostOf(uri)} / ${dbName}${target === "production" ? " — PRODUCTION" : ""}`);

  const roots = [...(opt.files ? [opt.files] : []), ...(opt.imagesDirs ?? [])];
  const files = mergeIndexes((roots.length ? roots : [path.join(DATA, "files")]).map((r) => indexFiles(r)));
  console.log(`image roots: ${roots.length ? roots.join(" · ") : path.join(DATA, "files")}`);
  console.log(`files: ${files.files.size} in ${files.parts.length} zip parts (${files.parts.map((p) => p.slice(-3)).join(", ")}); part -001 ${files.parts.some((p) => p.endsWith("-001")) ? "present" : "MISSING"}`);
  const index = caseInsensitiveIndex(files.files);

  const conn = await mongoose.createConnection(uri, { dbName, autoIndex: false, autoCreate: false }).asPromise();
  const t0 = Date.now();
  try {
    const col = conn.db.collection("tasks");
    const tasks = await col
      .find({ archive: true, "legacy.source": "appsheet" }, { projection: { type: 1, folderId: 1, "legacy.id": 1, "legacy.sheet": 1, "legacy.raw.Thumbnail": 1, "legacy.raw.Video": 1, "details.photos": 1 } })
      .toArray();
    const liveWithImages = await col.countDocuments({ archive: { $ne: true }, "details.photos.0": { $exists: true } });

    // ── plan ────────────────────────────────────────────────────────────
    const rows = [];
    for (const t of tasks) {
      const sheet = String(t.legacy?.sheet ?? "").trim();
      const base = { taskId: String(t._id), legacyId: t.legacy?.id, sheet, type: t.type, month: String(t.legacy?.id ?? "").slice(0, 4) };
      const refs = imageRefs(t.legacy?.raw);
      const has = (t.details?.photos ?? []).filter((p) => p?.publicId);
      if (!refs.length) {
        rows.push({ ...base, status: "no_ref" });
        continue;
      }
      for (const ref of refs) {
        const publicId = publicIdFor(t, ref);
        const f = matchFile(index, ref);
        if (has.some((p) => p.publicId === publicId)) rows.push({ ...base, ref, publicId, status: "already_set", url: has.find((p) => p.publicId === publicId).url });
        else if (!f) rows.push({ ...base, ref, publicId, status: "missing", reason: "file not in the Drive download" });
        else rows.push({ ...base, ref, publicId, status: "to_upload", file: f.full, size: f.size });
      }
    }
    const count = (s) => rows.filter((r) => r.status === s).length;
    // --limit N: only the first N files (a smoke test; the rest stay to_upload).
    const toUpload = rows.filter((r) => r.status === "to_upload").slice(0, opt.limit ?? Infinity);
    const refsTotal = rows.filter((r) => r.status !== "no_ref").length;
    const onDisk = rows.filter((r) => r.status === "to_upload" || r.status === "already_set");
    const missingRows = rows.filter((r) => r.status === "missing");
    const group = (key) => Object.fromEntries([...missingRows.reduce((m, r) => m.set(r[key], (m.get(r[key]) ?? 0) + 1), new Map())].sort());
    const summary = {
      archiveTasks: tasks.length,
      tasksWithImageAlready: tasks.filter((t) => (t.details?.photos ?? []).length).length,
      liveTasksWithImages: liveWithImages,
      imageRefs: refsTotal,
      onDisk: onDisk.length,
      missing: missingRows.length,
      noRef: count("no_ref"),
      alreadySet: count("already_set"),
      toUpload: toUpload.length,
      mbToUpload: MB(toUpload.reduce((n, r) => n + r.size, 0)),
      missingBySheet: group("sheet"),
      missingByMonth: group("month"),
    };
    console.log(JSON.stringify(summary, null, 1));

    // ── upload ──────────────────────────────────────────────────────────
    const uploaded = [];
    const failed = [];
    if (opt.upload && toUpload.length) {
      const { v2: cloudinary } = require("cloudinary");
      const { CLOUDINARY_CLOUD_NAME: cloud_name, CLOUDINARY_API_KEY: api_key, CLOUDINARY_API_SECRET: api_secret } = process.env;
      if (!cloud_name || !api_key || !api_secret) throw new Error("Cloudinary is not configured (CLOUDINARY_* in .env.local).");
      cloudinary.config({ cloud_name, api_key, api_secret, secure: true });
      let done = 0;
      await pool(toUpload, CONCURRENCY, async (r) => {
        const send = () =>
          cloudinary.uploader.upload(r.file, { public_id: r.publicId, overwrite: false, resource_type: "image", transformation: INCOMING, unique_filename: false, use_filename: false });
        let res;
        try {
          try {
            res = await send();
          } catch (err) {
            if (!retryable(err)) throw err;
            res = await send();
          }
          if (res.resource_type !== "image") throw new Error(`not an image (${res.resource_type})`);
          Object.assign(r, { status: res.existing ? "uploaded_before" : "uploaded", url: res.secure_url, width: res.width, height: res.height, bytes: res.bytes });
          uploaded.push(r);
        } catch (err) {
          Object.assign(r, { status: "upload_failed", reason: err?.message ?? err?.error?.message ?? String(err) });
          failed.push(r);
        }
        done++;
        if (done % 50 === 0 || done === toUpload.length) process.stdout.write(`  uploaded ${done}/${toUpload.length}\r`);
      });
      process.stdout.write("\n");
    }

    // ── apply ───────────────────────────────────────────────────────────
    let applied = { matched: 0, modified: 0 };
    if (opt.apply) {
      const byTask = new Map();
      for (const r of uploaded) {
        if (!byTask.has(r.taskId)) byTask.set(r.taskId, []);
        byTask.get(r.taskId).push({ url: r.url, publicId: r.publicId, width: r.width, height: r.height });
      }
      if (target === "production" && byTask.size) {
        console.log(`PRODUCTION WRITE → ${uriHostOf(uri)} · ${PRODUCTION_DB}: details.photos on ${byTask.size} archive tasks`);
        for (let n = 10; n > 0; n--) {
          console.log(`  writing to PRODUCTION in ${n} s — Ctrl+C aborts`);
          await new Promise((r) => setTimeout(r, 1000));
        }
      }
      const ops = [...byTask].map(([id, photos]) => ({
        updateOne: {
          filter: { _id: new mongoose.Types.ObjectId(id), archive: true, "legacy.source": "appsheet", "details.photos.0": { $exists: false } },
          update: { $set: { "details.photos": photos } },
        },
      }));
      for (let i = 0; i < ops.length; i += 500) {
        const r = await col.bulkWrite(ops.slice(i, i + 500), { ordered: true });
        applied.matched += r.matchedCount;
        applied.modified += r.modifiedCount;
      }
    }

    const seconds = Math.round((Date.now() - t0) / 100) / 10;
    const result = {
      ...summary,
      uploaded: uploaded.filter((r) => r.status === "uploaded").length,
      skippedAlreadyOnCloudinary: uploaded.filter((r) => r.status === "uploaded_before").length,
      failed: failed.length,
      failedList: failed.map((r) => ({ legacyId: r.legacyId, ref: r.ref, reason: r.reason })),
      dbTasksUpdated: applied.modified,
      seconds,
    };
    writeFileSync(
      path.join(outDir, "images-map.json"),
      JSON.stringify(
        Object.fromEntries(rows.map((r) => [r.taskId + (r.ref ? `|${r.ref}` : ""), { legacyId: r.legacyId, sheet: r.sheet, ref: r.ref ?? null, status: r.status, publicId: r.publicId ?? null, url: r.url ?? null, reason: r.reason ?? null }])),
        null,
        1
      )
    );
    writeFileSync(path.join(outDir, "images-result.json"), JSON.stringify(result, null, 1));
    console.log(`uploaded ${result.uploaded} · skipped (already on Cloudinary) ${result.skippedAlreadyOnCloudinary} · failed ${result.failed} · DB tasks updated ${result.dbTasksUpdated} · ${seconds} s`);
    console.log(`map: ${path.join(outDir, "images-map.json")}`);
    return { result, rows };
  } finally {
    await conn.close();
  }
}
