// Round 96 — AppSheet → Studio importer (one-time snapshot; AppSheet stops 2026-12-10).
//
//   npm run appsheet-import -- --dry-run [--db <name>] [--xlsx <file>] [--files <dir>] [--out <dir>]
//   npm run appsheet-import -- images [--upload] [--apply] …   (round 99 — images.mjs)
//
// --db <name>: the database on the .env.local cluster to read (round 98 targets a
// staging copy first); default MONGODB_DB_NAME.
//
// --dry-run (the default): reads the xlsx + the Drive folder, reads Studio
// READ-ONLY (find / countDocuments), writes summary.md + CSVs to
// D:\workspace\data\appsheet\reports\<timestamp>\. No database writes, no uploads.
// --apply (round 98A): the same plan, then the writes (apply.mjs) — NEVER to the
// production database name (hard guard; round 98B adds --i-mean-production).
// --build-indexes: create the unique legacy_key indexes if missing (else refuse).
// --i-mean-production (round 98B; with --apply only): allows "9exp_studio_db" when
//   the URI host is the production cluster; prints the target + planned counts
//   and waits 10 s (Ctrl+C aborts) before the first write.
// --check: run every --apply operation as a COMPARISON (no write of any kind) and
//   report what would be inserted / updated — 0 / 0 after a complete import.

import { existsSync, readdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { readWorkbook, sheetObjects } from "./xlsx.mjs";
import { indexFiles } from "./files.mjs";
import { describeUri, loadStudioSnapshot } from "./studio.mjs";
import { buildPlan } from "./plan.mjs";
import { writeReport } from "./report.mjs";
import { applyPlan, assertWritableTarget, resultLine, uriHostOf } from "./apply.mjs";
import { imagesMain } from "./images.mjs";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const DATA = "D:\\workspace\\data\\appsheet";

// Approved 2026-12-10 — scripts/appsheet-import/DECISIONS.md has the full list.
export const DECISIONS = [
  "All of D1–D12 are approved (DECISIONS.md); the plan above applies them.",
  "Open: none for the import itself. Before round 98: build the new indexes deliberately (round 97 report) and re-download Drive zip part -001 (D9) before round 99.",
];

function args(argv) {
  const out = { mode: "dry-run" };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--apply") out.mode = "apply";
    else if (a === "--dry-run") out.mode = "dry-run";
    else if (a === "--check") out.mode = "check";
    else if (a === "--build-indexes") out.buildIndexes = true;
    else if (a === "--i-mean-production") out.iMeanProduction = true;
    else if (a === "--xlsx" || a === "--files" || a === "--out" || a === "--db") {
      const v = argv[++i];
      if (!v || v.startsWith("--")) throw new Error(`${a} needs a value`);
      out[a.slice(2)] = v;
    }
    else throw new Error(`Unknown argument ${a}`);
  }
  if (out.iMeanProduction && out.mode !== "apply") throw new Error("--i-mean-production is only valid together with --apply.");
  return out;
}

/** What --apply would insert (for a database that holds no import yet), in 98A's terms. */
export function plannedSummary(plan) {
  const withIds = plan.counters.filter((c) => c.appsheetMax > 0);
  return {
    users: plan.accountsToCreate.length,
    options: plan.options.filter((o) => String(o.action).startsWith("would create")).length,
    projects: plan.archiveProjects.length,
    contents: plan.archiveProjects.reduce((n, a) => n + a.contents, 0),
    stockTasks: plan.records.length,
    archivePosts: plan.archivePosts.length,
    livePosts: plan.livePosts.length,
    folders: plan.records.filter((r) => r.type === "graphic" || r.type === "photo").length,
    activities: plan.records.length + plan.posts.length,
    countersNew: withIds.filter((c) => c.counter == null).length,
    countersRaised: withIds.filter((c) => c.counter != null && c.counter < c.appsheetMax).length,
  };
}

const countdown = (sec, log) =>
  new Promise((resolve) => {
    let n = sec;
    const tick = () => {
      if (n === 0) return resolve();
      log(`  writing to PRODUCTION in ${n} s — Ctrl+C aborts`);
      n -= 1;
      setTimeout(tick, 1000);
    };
    tick();
  });

function defaultXlsx() {
  const named = path.join(DATA, "Social_Plan_and_Stock.xlsx");
  if (existsSync(named)) return named;
  const found = existsSync(DATA) ? readdirSync(DATA).filter((f) => f.toLowerCase().endsWith(".xlsx")) : [];
  if (found.length === 1) return path.join(DATA, found[0]);
  throw new Error(`Pass --xlsx: ${named} not found and ${DATA} holds ${found.length} .xlsx files.`);
}

const bkkStamp = (d) => new Date(d.getTime() + 7 * 3600e3).toISOString().replace(/[-:]/g, "").replace("T", "-").slice(0, 15);

export async function main(argv = process.argv.slice(2)) {
  // Round 99: `images` — the archive images to Cloudinary (images.mjs).
  if (argv[0] === "images") return imagesMain(argv.slice(1));
  const opt = args(argv);
  const apply = opt.mode === "apply";
  const check = opt.mode === "check";
  // The hard production guard runs before anything connects (98A; 98B: + flag + host).
  const target = apply ? assertWritableTarget(opt.db ?? process.env.MONGODB_DB_NAME, { iMeanProduction: !!opt.iMeanProduction, uriHost: uriHostOf(process.env.MONGODB_URI) }) : null;

  const now = new Date();
  const xlsx = opt.xlsx ?? defaultXlsx();
  const filesDir = opt.files ?? path.join(DATA, "files");
  const outDir = path.resolve(opt.out ?? path.join(DATA, "reports", bkkStamp(now)));
  if (outDir.toLowerCase().startsWith(REPO.toLowerCase())) throw new Error(`Refusing to write the report inside the repo (${outDir}).`);
  const dbName = opt.db ?? process.env.MONGODB_DB_NAME;
  if (!process.env.MONGODB_URI || !dbName) throw new Error("MONGODB_URI / MONGODB_DB_NAME not set (run with --env-file=.env.local, or pass --db).");
  if (opt.db && !/^[A-Za-z0-9_-]{1,63}$/.test(opt.db)) throw new Error(`--db: invalid database name "${opt.db}"`);

  const db = describeUri(process.env.MONGODB_URI, dbName);
  console.log(apply ? `APPLY · target ${db.host} / ${db.db}${target === "production" ? " — PRODUCTION" : ""}` : `${check ? "check" : "dry-run"} · Studio DB ${db.host} / ${db.db} (read-only)`);
  const wb = readWorkbook(xlsx);
  const sheets = Object.fromEntries(wb.sheets.map((s) => [s.name, sheetObjects(s)]));
  const files = indexFiles(filesDir);
  console.log(`xlsx: ${wb.sheets.length} sheets · files: ${files.provided ? `${files.files.size} files in ${files.parts.length} parts` : "not provided"}`);
  const studio = await loadStudioSnapshot({ uri: process.env.MONGODB_URI, dbName });
  const plan = buildPlan({ sheets, studio, files, today: now });
  const { summary, csvs } = writeReport(outDir, plan, {
    generatedAt: now.toISOString(),
    today: bkkStamp(now).slice(0, 8),
    xlsx,
    files: filesDir,
    db,
    studioCounts: studio.counts,
    decisions: DECISIONS,
  });
  console.log(
    `would create ${plan.records.length} stock tasks + ${plan.posts.length} posts (${plan.archivePosts.length} archive, ${plan.livePosts.length} live) in ${plan.archiveProjects.length} archive projects; ${plan.accountsToCreate.length} inactive accounts`
  );
  console.log(`report: ${summary} (+ ${csvs.length} CSVs)`);
  const planned = plannedSummary(plan);
  console.log(`planned inserts: ${Object.entries(planned).map(([k, v]) => `${k} ${v}`).join(" · ")}`);
  if (!apply && !check) return plan;

  if (target === "production") {
    console.log(`PRODUCTION WRITE → host ${db.host} · database ${db.db}`);
    await countdown(10, console.log);
  }
  const results = await applyPlan(plan, { uri: process.env.MONGODB_URI, dbName, buildIndexes: !!opt.buildIndexes, usersSheet: sheets.Users ?? [], iMeanProduction: !!opt.iMeanProduction, check });
  for (const [k, r] of Object.entries(results)) console.log(resultLine(k, r));
  const file = path.join(outDir, check ? "check-results.json" : "apply-results.json");
  writeFileSync(file, JSON.stringify({ target: db, at: new Date().toISOString(), results: Object.fromEntries(Object.entries(results).map(([k, r]) => [k, typeof r === "object" ? { inserted: r.inserted, updated: r.updated, unchanged: r.unchanged } : r])) }, null, 2));
  console.log(`${check ? "check" : "apply"} results: ${file}`);
  return { plan, results };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((err) => {
    console.error(err.message);
    process.exitCode = 1;
  });
}
