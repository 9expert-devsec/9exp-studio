// Round 96 — AppSheet → Studio importer (one-time snapshot; AppSheet stops 2026-12-10).
//
//   npm run appsheet-import -- --dry-run [--xlsx <file>] [--files <dir>] [--out <dir>]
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

export const DECISIONS = [
  "D1 — Users not in Studio: create INACTIVE accounts (keeps assignees) vs name-only (assignee empty, name in legacy). See §5.",
  "D2 — Folder ID collisions: the brief says Studio wins; check §7 — where titles differ the AppSheet item is a DIFFERENT work and would be lost. Import it under a suffixed ID (e.g. 2612-001G-A) or skip?",
  "D3 — Posts: one Content per post (3k Contents) vs one Content per month (\"Posts 2025-09\") inside each Archive · Posts project.",
  "D4 — Clip `VDO Type` (Production / Promote Course / Edit Live / …): a new option list \"Clip Purpose\", or keep it in legacy only.",
  "D5 — Required fields Studio enforces on Edit (Graphic Work Type + Platform, Clip platforms, Photo Type): create one \"ไม่ระบุ (AppSheet)\" option per list for blanks, or leave them empty (archive items are read-only anyway).",
  "D6 — Videos (VDO Short `Video`, ~GBs): upload to Cloudinary or keep only the file location? Thumbnails/images: Cloudinary per the brief.",
  "D7 — Repaired IDs (§8): accept the proposed fixes (pad 2-digit sequences, add the sheet's letter, take the sheet's ID from a two-ID cell, drop _V-1)?",
  "D8 — Article legacy code: keep the Clip ID (…A) in legacy.id + an \"AppSheet 1511-006A\" badge (recommended) rather than a title prefix.",
  "D9 — The Drive download is missing zip part -001: re-download it before the upload round.",
];

function args(argv) {
  const out = { mode: "dry-run" };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--apply") out.mode = "apply";
    else if (a === "--dry-run") out.mode = "dry-run";
    else if (a === "--xlsx" || a === "--files" || a === "--out") out[a.slice(2)] = argv[++i];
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
  if (opt.mode === "apply") throw new Error("--apply is not enabled yet (round 96 is dry-run only).");

  const now = new Date();
  const xlsx = opt.xlsx ?? defaultXlsx();
  const filesDir = opt.files ?? path.join(DATA, "files");
  const outDir = path.resolve(opt.out ?? path.join(DATA, "reports", bkkStamp(now)));
  if (outDir.toLowerCase().startsWith(REPO.toLowerCase())) throw new Error(`Refusing to write the report inside the repo (${outDir}).`);
  if (!process.env.MONGODB_URI || !process.env.MONGODB_DB_NAME) throw new Error("MONGODB_URI / MONGODB_DB_NAME not set (run with --env-file=.env.local).");

  const db = describeUri(process.env.MONGODB_URI, process.env.MONGODB_DB_NAME);
  console.log(`dry-run · Studio DB ${db.host} / ${db.db} (read-only)`);
  const wb = readWorkbook(xlsx);
  const sheets = Object.fromEntries(wb.sheets.map((s) => [s.name, sheetObjects(s)]));
  const files = indexFiles(filesDir);
  console.log(`xlsx: ${wb.sheets.length} sheets · files: ${files.provided ? `${files.files.size} files in ${files.parts.length} parts` : "not provided"}`);
  const studio = await loadStudioSnapshot({ uri: process.env.MONGODB_URI, dbName: process.env.MONGODB_DB_NAME });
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
  console.log(`would create ${plan.records.length} stock tasks + ${plan.posts.length} posts in ${plan.archiveProjects.length} archive projects`);
  console.log(`report: ${summary} (+ ${csvs.length} CSVs)`);
  return plan;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((err) => {
    console.error(err.message);
    process.exitCode = 1;
  });
}
