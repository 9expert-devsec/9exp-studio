// Round 96 — AppSheet → Studio importer (one-time snapshot; AppSheet stops 2026-12-10).
//
//   npm run appsheet-import -- --dry-run [--db <name>] [--xlsx <file>] [--files <dir>] [--out <dir>]
//
// --db <name>: the database on the .env.local cluster to read (round 98 targets a
// staging copy first); default MONGODB_DB_NAME.
//
// --dry-run (the default): reads the xlsx + the Drive folder, reads Studio
// READ-ONLY (find / countDocuments), writes summary.md + CSVs to
// D:\workspace\data\appsheet\reports\<timestamp>\. No database writes, no uploads.
// --apply: the same plan, then the writes — NOT enabled yet (throws).

import { existsSync, readdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { readWorkbook, sheetObjects } from "./xlsx.mjs";
import { indexFiles } from "./files.mjs";
import { describeUri, loadStudioSnapshot } from "./studio.mjs";
import { buildPlan } from "./plan.mjs";
import { writeReport } from "./report.mjs";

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
    else if (a === "--xlsx" || a === "--files" || a === "--out" || a === "--db") {
      const v = argv[++i];
      if (!v || v.startsWith("--")) throw new Error(`${a} needs a value`);
      out[a.slice(2)] = v;
    }
    else throw new Error(`Unknown argument ${a}`);
  }
  return out;
}

function defaultXlsx() {
  const named = path.join(DATA, "Social_Plan_and_Stock.xlsx");
  if (existsSync(named)) return named;
  const found = existsSync(DATA) ? readdirSync(DATA).filter((f) => f.toLowerCase().endsWith(".xlsx")) : [];
  if (found.length === 1) return path.join(DATA, found[0]);
  throw new Error(`Pass --xlsx: ${named} not found and ${DATA} holds ${found.length} .xlsx files.`);
}

const bkkStamp = (d) => new Date(d.getTime() + 7 * 3600e3).toISOString().replace(/[-:]/g, "").replace("T", "-").slice(0, 15);

export async function main(argv = process.argv.slice(2)) {
  const opt = args(argv);
  if (opt.mode === "apply") throw new Error("--apply is not enabled yet (rounds 96–97 are dry-run only; the write comes in round 98).");

  const now = new Date();
  const xlsx = opt.xlsx ?? defaultXlsx();
  const filesDir = opt.files ?? path.join(DATA, "files");
  const outDir = path.resolve(opt.out ?? path.join(DATA, "reports", bkkStamp(now)));
  if (outDir.toLowerCase().startsWith(REPO.toLowerCase())) throw new Error(`Refusing to write the report inside the repo (${outDir}).`);
  const dbName = opt.db ?? process.env.MONGODB_DB_NAME;
  if (!process.env.MONGODB_URI || !dbName) throw new Error("MONGODB_URI / MONGODB_DB_NAME not set (run with --env-file=.env.local, or pass --db).");
  if (opt.db && !/^[A-Za-z0-9_-]{1,63}$/.test(opt.db)) throw new Error(`--db: invalid database name "${opt.db}"`);

  const db = describeUri(process.env.MONGODB_URI, dbName);
  console.log(`dry-run · Studio DB ${db.host} / ${db.db} (read-only)`);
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
  return plan;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((err) => {
    console.error(err.message);
    process.exitCode = 1;
  });
}
