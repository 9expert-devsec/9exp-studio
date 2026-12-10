// Round 96 — dry-run report: summary.md + CSVs, written OUTSIDE the repo.

import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";

const csvCell = (v) => {
  const s = v == null ? "" : v instanceof Date ? v.toISOString() : typeof v === "object" ? JSON.stringify(v) : String(v);
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};
/** UTF-8 with BOM so Excel shows Thai correctly. */
export function writeCsv(file, rows, columns) {
  const cols = columns ?? Object.keys(rows[0] ?? {});
  const body = [cols.join(","), ...rows.map((r) => cols.map((c) => csvCell(r[c])).join(","))].join("\r\n");
  writeFileSync(file, `﻿${body}\r\n`, "utf8");
}

const MB = (n) => `${(n / 1048576).toFixed(1)} MB`;
const GB = (n) => `${(n / 1073741824).toFixed(2)} GB`;
const table = (head, rows) => [`| ${head.join(" | ")} |`, `|${head.map(() => "---").join("|")}|`, ...rows.map((r) => `| ${r.map((c) => String(c ?? "").replace(/\|/g, "\\|").replace(/\n/g, " ")).join(" | ")} |`)].join("\n");
const mapRows = (m) => [...m].sort((a, b) => b[1] - a[1]);
const day = (d) => (d instanceof Date ? new Date(d.getTime() + 7 * 3600e3).toISOString().slice(0, 10) : "");

// Where archive items must be filtered (round 96 grep of every Task / Project query).
export const ARCHIVE_PLAN = [
  ["Projects list / project pages", "lib/projects/queries.js", "hidden by default; an \"Archive\" filter/tab lists the archive projects (read-only)"],
  ["Dashboard", "lib/dashboard/load.js", "hidden"],
  ["All Tasks", "lib/tasks/allTasks.js", "hidden (optional \"Archive\" filter later)"],
  ["My Workspace", "lib/tasks/myWorkspaceStore.js", "hidden"],
  ["Review Queue", "lib/tasks/reviewQueueStore.js, lib/tasks/reviewStore.js", "hidden (no archive item is in review)"],
  ["Post Management", "lib/tasks/posts.js", "hidden by default; \"Archive\" filter"],
  ["Article Management", "lib/tasks/articles.js", "hidden by default; \"Archive\" filter"],
  ["Notifications + cron", "lib/notifications/store.js, lib/notifications/read.js, app/api/cron/notifications/route.js", "hidden — never notify on archive items"],
  ["Work Plan / Shoot plan", "lib/tasks/workplanStore.js, lib/tasks/shootPlanStore.js, app/(app)/projects/workplan-actions.js", "hidden (archive has no work entries)"],
  ["Reports (overview, publishing, review, task, workload, work plan)", "lib/reports/projectOverview.js, publishing.js, reviewReport.js, taskReport.js, workload.js, workplanReport.js", "hidden by default (they measure live work); an opt-in \"include archive\" for history later"],
  ["Search", "lib/search/server.js, lib/search/recents.js", "shown, with an \"Archive\" badge"],
  ["Content Library", "lib/library/loader.js, app/(app)/library/actions.js, lib/reports/inventory.js", "shown (finished work) — with an Archive badge / year filter"],
  ["Related Assets picker", "lib/tasks/assetRows.js, lib/tasks/assetFlowStore.js", "shown (a new post may reuse an old graphic/clip)"],
  ["YouTube sync + report", "lib/integrations/youtubeSync.js, lib/reports/youtubeReport.js", "shown — archive posts' publish links link YouTube videos"],
  ["Folder ID counter", "lib/tasks/folderCounter.js", "must COUNT archive IDs (never hand out a number an archive item holds)"],
  ["Project roll-ups / live markers", "lib/projects/progress.js, lib/live/version.js", "unchanged (archive projects roll up once at import)"],
  ["Task Options admin (in-use counts)", "app/(app)/team/task-options/actions.js, page.js", "count archive use (an option used by archive tasks can't be deleted)"],
];

export function writeReport(outDir, plan, meta) {
  mkdirSync(outDir, { recursive: true });
  const P = plan;
  const L = [];
  const push = (...x) => L.push(...x);

  push(`# AppSheet → Studio import — DRY RUN`, "");
  push(`- Generated: ${meta.generatedAt} (Asia/Bangkok day ${meta.today})`);
  push(`- Source xlsx: \`${meta.xlsx}\``);
  push(`- Files folder: ${P.images.provided ? `\`${meta.files}\` — zip parts found: ${P.images.parts.join(", ")}` : "not provided"}`);
  push(`- Studio DB (read-only: find / countDocuments only): host \`${meta.db.host}\`, database \`${meta.db.db}\`${meta.db.db === "9exp_studio_db" ? " — **PRODUCTION**" : ""}`);
  push(`- Studio today: ${meta.studioCounts.tasks} tasks · ${meta.studioCounts.projects} projects · ${meta.studioCounts.contents} contents · ${meta.studioCounts.users} users`);
  push(`- Nothing was written to any database and nothing was uploaded.`, "");

  // ── totals ────────────────────────────────────────────────────────────────
  const all = Object.values(P.perSheet);
  push(`## 1. Totals per sheet`, "");
  push(
    table(
      ["Sheet", "Studio type", "Rows read", "Would create", "Would skip", "Status inferred"],
      all.map((s) => [s.sheet, s.type, s.rows, s.create, s.skip, s.inferred])
    )
  );
  const contents = P.archiveProjects.reduce((n, a) => n + a.contents, 0);
  push(
    "",
    `Total would create: **${P.records.length} stock tasks + ${P.posts.length} posts = ${P.records.length + P.posts.length} tasks** in ${P.archiveProjects.length} archive projects with ${contents} contents.`,
    `- Posts (D12, today = ${P.todayKey} Bangkok): **${P.archivePosts.length} archive** (in "Archive · Posts <year>", one Content per month — D3) · **${P.livePosts.length} live** (not published and scheduled ${P.todayKey} or later → normal standalone posts in Post Management, \`archive: false\`).`,
    `- Every archive Project / Content / Task gets \`archive: true\` + \`legacy\`; live posts get \`legacy\` only.`,
    ""
  );
  if (P.livePosts.length) {
    push(`### Live posts (D12)`, "");
    push(table(["AppSheet ID", "Due (Bangkok)", "Status", "Post type", "Title"], P.livePosts.map((x) => [x.legacy.id, day(x.dueAt), x.status, x.postTypeRaw, x.title])));
    push("");
  }

  push(`### Skip reasons`, "");
  for (const s of all) if (s.skip) push(`- **${s.sheet}**: ${mapRows(s.skipReasons).map(([k, n]) => `${k} ×${n}`).join("; ")}`);
  push("", `Every skipped row is in \`skipped.csv\`; every repaired ID in \`id_fixes.csv\` (${P.idFixes.length} rows).`, "");

  push(`### Status mapping (AppSheet → Studio key)`, "");
  for (const s of all) push(`- **${s.sheet}**: ${mapRows(s.status).map(([k, n]) => `${k} ×${n}`).join("; ")}`);
  push("");

  // ── archive projects ──────────────────────────────────────────────────────
  push(`## 2. Archive projects that would be created`, "");
  push(table(["Project", "Type", "Year", "Items", "Contents", "Name already used?"], P.archiveProjects.map((a) => [a.name, a.type, a.year, a.items, a.contents, a.nameTaken ? "YES" : "no"])));
  push("", "Stock items: one Content per item (Content name = item title). Archive posts: one Content per month, \"Posts YYYY-MM\" (D3). Each project: `archive: true`, `legacy: { source: \"appsheet\", archive: { kind, year } }`.", "");

  // ── options ───────────────────────────────────────────────────────────────
  push(`## 3. Task Options`, "");
  push(table(["List", "AppSheet value (as mapped)", "Items", "Action", "Studio label"], P.options.map((o) => [o.list, o.label, o.count, o.action, o.studioLabel])));
  const cnt = (kind) => P.issues.filter((i) => i.kind === kind).length;
  push(
    "",
    `- Clip \`VDO Type\` (Production / Promote Course / Edit Live / …): kept in legacy.raw only (D4) and shown in Task Detail "ข้อมูลเดิมจาก AppSheet".`,
    `- Clip platforms: VDO YouTube / Online Course → YouTube; VDO Short → its TikTok / Reels / Reels A. (→ Facebook) / YouTube / Shopee tick-boxes. Clips with NO platform: **${P.issues.filter((i) => i.kind === "platform_none" && i.sheet !== "Graphic").length}** (Studio requires ≥ 1 on Edit).`,
    `- Graphic: Work Type = \`Graphic Type\` (aliases: ปกคลิป YouTube → Thumbnail, Catalog → Catalog, Print → Printing; "LINE" = "Line"). Graphic Type blank: **${cnt("work_type_none")}**. Platform derived per the brief; graphics with NO platform: **${P.issues.filter((i) => i.kind === "platform_none" && i.sheet === "Graphic").length}** (Studio requires one on Edit).`,
    `- Photo Type aliases (proposed): บรรยากาศอบรม → บรรยากาศ, กิจกรรมภายใน → ภายใน, กิจกรรมนอกสถานที่ → Event. Photo Type blank: **${cnt("photo_type_none")}**.`,
    `- Article Type: Studio's list is a FORMAT (บทความ / บทความวิดีโอ), AppSheet's is a subject (set on only ${P.records.filter((r) => r.type === "article" && r.legacy.raw["Article Type"]).length} rows) → every article gets **บทความ**; the subject goes to Related. (Recommended over creating "Other".)`,
    `- Post types: \`FB VDO\` → FB Video; \`FB Reels A.\` → FB Reels (the "A." page variant stays in legacy.raw); \`Article\` → platform 9Expert Training. Posts with blank ประเภทโพส: **${cnt("post_type_none")}**.`,
    ""
  );

  // ── related ───────────────────────────────────────────────────────────────
  push(`## 4. Related (MSDB program / skill)`, "");
  const relCount = (status) => P.relatedValues.filter((v) => v.status === status).reduce((n, v) => n + v.count, 0);
  push(`Matched **${relCount("matched")}** items · not a course (Other / Community / Live / Career Path / โปรโมทคอร์ส / TNHS) **${relCount("not_course")}** · unmatched **${relCount("unmatched")}**. Unmatched values keep their text in legacy.raw.`, "");
  push(table(["Value", "Items", "Result", "Matched to"], P.relatedValues.filter((v) => v.status !== "matched").slice(0, 40).map((v) => [v.text, v.count, v.status, ""])));
  push("", `Matched values: ${P.relatedValues.filter((v) => v.status === "matched").map((v) => `${v.text} → ${v.match} (${v.count})`).join("; ")}`, "");

  // ── people / users ────────────────────────────────────────────────────────
  push(`## 5. People and users`, "");
  const inStudio = P.users.filter((u) => u.inStudio);
  const notIn = P.users.filter((u) => !u.inStudio);
  push(
    `AppSheet Users: ${P.users.length} — in Studio **${inStudio.length}**, not in Studio **${notIn.length}** (${notIn.filter((u) => u.active).length} active in AppSheet, ${notIn.filter((u) => !u.active).length} inactive).`,
    ""
  );
  push(table(["Email", "Name", "AppSheet active", "In Studio"], P.users.map((u) => [u.email || u.rawEmail, u.name, u.active ? "yes" : "no", u.inStudio ? "yes" : "NO"])));
  const nameOnly = P.peopleRows.filter((p) => !p.email);
  push(
    "",
    `D1 — INACTIVE accounts that would be created: **${P.accountsToCreate.length}** (\`isActive: false\` + a password hash of a random 32-byte secret; \`legacy: { source: "appsheet", sheet: "Users", id: <email> }\`). auth.js refuses inactive accounts before comparing passwords, so they can never sign in.`,
    "",
    table(["Email", "Name", "From", "AppSheet active"], P.accountsToCreate.map((a) => [a.email, a.name, a.from, a.appsheetActive ? "yes" : "no"])),
    "",
    `Names that resolve to no email (no account possible → kept in legacy.unmatchedPeople, shown in "ข้อมูลเดิมจาก AppSheet"): ${nameOnly.map((p) => `${p.cell} ×${p.count}`).join("; ") || "none"}.`,
    `- Non-email names in Article \`Edit1\` / \`Author\`: ${P.peopleRows.filter((p) => p.source !== "email").map((p) => `${p.cell} → ${p.email || "?"} (${p.source}, ×${p.count})`).join("; ")}.`,
    ""
  );

  // ── posts ─────────────────────────────────────────────────────────────────
  const A = P.postAssets;
  push(`## 6. PublishingPlan → Posts`, "");
  push(
    `- Publish links: ${P.youtube.links} URLs; YouTube links **${P.youtube.youtube}**, recognised by Studio's parser (lib/integrations/youtubeRules.js parseYoutubeId) **${P.youtube.parsed}**, not recognised **${P.youtube.youtube - P.youtube.parsed}**${P.youtube.failed.length ? ` (e.g. ${P.youtube.failed.slice(0, 5).map((u) => `\`${u}\``).join(", ")})` : ""}. Links that aren't URLs: ${cnt("link_not_url")} (legacy only).`,
    `- Related Assets (\`รหัสคลิป[ID]\`): ${A.cellsWithValue} cells with a value; ${A.refs} ID references found → imported stock **${A.imported}**, existing Studio task **${A.existing}**, ID known but its row is skipped **${A.skippedButKnown}**, unresolvable **${A.unresolved}**. Cells with no ID-looking token at all: **${A.cellsNoToken}**. Lists: \`post_assets_unresolved.csv\`.`,
    `- Schedule = Start Date + เวลาโพส (Bangkok); time missing on ${P.posts.filter((p) => p.timeMissing).length} posts → 18:00.`,
    `- Wording = \`เนื้อหา 📑🖼️\` → the post's brief/wording; \`หมายเหตุ \` → description; \`Edit\` (the editor) kept in legacy.raw only.`,
    ""
  );

  // ── collisions + counters ─────────────────────────────────────────────────
  push(`## 7. Folder ID collisions and counters`, "");
  push(`IDs that already exist in Studio (Studio wins → AppSheet row not imported; posts referencing them link to the Studio task): **${P.collisions.length}**.`, "");
  if (P.collisions.length) push(table(["ID", "Sheet row", "AppSheet title", "Studio title", "Same title?"], P.collisions.map((c) => [c.id, `${c.sheet} #${c.row}`, c.appsheetTitle, c.studioTitle, c.sameTitle ? "yes" : "NO"])), "");
  const live = P.counters.filter((c) => c.live);
  push(`Counters Studio can still issue from (suffix G / P, this month ${P.thisYYMM} or an existing counter):`, "");
  push(table(["Key", "AppSheet max", "Studio max issued", "Counter seq", "Studio's next", "Collides?", "Set counter to"], live.map((c) => [c.key, c.appsheetMax, c.studioMax, c.counter ?? "—", c.nextStudio, c.collide ? "YES" : "no", c.setCounterTo])));
  push("", `All ${P.counters.length} month+type keys are in \`counters.csv\`. Plan: at --apply, raise each live counter to max(issued, AppSheet max) BEFORE inserting, and only ever raise.`, "");

  // ── ID hygiene + oddities ─────────────────────────────────────────────────
  push(`## 8. Malformed / duplicate IDs and data oddities`, "");
  const trimmedOnly = P.idFixes.filter((f) => f.fix === "trimmed / upper-cased").length;
  push(`IDs only trimmed / upper-cased (stray spaces, lower-case letter): ${trimmedOnly}. Repaired or skipped:`, "");
  push(table(["Sheet", "Row", "Raw ID", "Action"], [...P.idFixes.filter((f) => f.fix !== "trimmed / upper-cased").map((f) => [f.sheet, f.row, f.rawId, `fix → ${f.id} (${f.fix})`]), ...P.skipped.filter((s) => s.sheet !== "PublishingPlan").map((s) => [s.sheet, s.row, s.rawId, `skip — ${s.reason}`])]));
  const oddKinds = ["odd_dates", "status_vs_pct", "status_unmapped", "title_blank"];
  push("", `Oddities (not blocking; \`oddities.csv\`): ${oddKinds.map((k) => `${k} ${cnt(k)}`).join(" · ")}.`, "");
  for (const i of P.issues.filter((x) => x.kind === "status_unmapped")) push(`- unmapped status: ${i.sheet} row ${i.row} ${i.id} — ${i.detail}`);
  push("");

  // ── images ────────────────────────────────────────────────────────────────
  push(`## 9. Images and files (no upload this round)`, "");
  const rows = P.images.rows;
  const by = new Map();
  for (const r of rows) {
    const k = `${r.sheet}|${r.role}`;
    const e = by.get(k) ?? { sheet: r.sheet, role: r.role, total: 0, found: 0, missing: 0, other: 0, bytes: 0 };
    e.total++;
    if (r.status === "found") {
      e.found++;
      e.bytes += r.size;
    } else if (r.status === "missing" || r.status === "not_provided") e.missing++;
    else e.other++;
    by.set(k, e);
  }
  push(table(["Sheet", "Role", "Refs", "Found", "Missing", "Other (Drive id only / not a path)", "Found size"], [...by.values()].map((e) => [e.sheet, e.role, e.total, e.found, e.missing, e.other, MB(e.bytes)])));
  const found = rows.filter((r) => r.status === "found");
  const imgBytes = found.filter((r) => r.role !== "video").reduce((n, r) => n + r.size, 0);
  const vidBytes = found.filter((r) => r.role === "video").reduce((n, r) => n + r.size, 0);
  push(
    "",
    `- Images found: ${found.filter((r) => r.role !== "video").length} files, ${MB(imgBytes)}. Videos found: ${found.filter((r) => r.role === "video").length} files, ${GB(vidBytes)}.`,
    `- Largest: ${found.sort((a, b) => b.size - a.size).slice(0, 8).map((r) => `${r.ref} (${MB(r.size)})`).join("; ")}.`,
    `- Over 10 MB (Cloudinary free-plan image limit; paid plans 20 MB+): ${found.filter((r) => r.role !== "video" && r.size > 10485760).length} images. Videos over 100 MB: ${found.filter((r) => r.role === "video" && r.size > 104857600).length}.`,
    `- Plan: upload to \`studio/legacy/<type>/<FolderID>/\` (thumbnail as the task's photo / cover), skip missing files, keep the AppSheet path in legacy.raw. Videos: recommend NOT uploading (keep the file location) — decision D6.`,
    `- The Drive download has zip parts ${P.images.parts.join(", ")}; part \`-001\` is absent, which likely explains part of the missing files.`,
    ""
  );

  // ── ฟลุ๊คArticle ──────────────────────────────────────────────────────────
  const F = P.flook;
  push(`## 10. Not imported (confirmed)`, "");
  push(
    `Projects, Content_Ideas, Content, Monthly_Goals, Menu, Master_Data, Settings, StatusPlan, RoleType, Dropdown*, *Type lookup tabs, Actors, VDO_Actor_Roles, Content_Type, sub Graphic_Type, Content_Drop-dow, "Media Team Workflow" — lookups used only for option mapping; nothing imported.`,
    "",
    `\`ฟลุ๊คArticle\` (${F.rows} rows) vs \`Article\`: matched by แปลงรหัส = Clip ID **${F.matched}**; in ฟลุ๊ค but not in Article **${F.noArticle.length}**; Article rows with no ฟลุ๊ค row ${F.articleWithoutFlook}. It holds what Article lacks: website **NID** (${F.withNid} rows) and the publish **time** in PostLastedDate (${F.postTime} rows); Path differs on ${F.pathDiffers}, only in ฟลุ๊ค on ${F.pathOnlyInFlook}; CourseType differs from Article's กลุ่มหลักสูตร on ${F.courseTypeDiffers}. Plan: merge NID + publish time into the Article record's legacy (legacy.raw.flook) by แปลงรหัส; no separate import.`,
    ""
  );

  // ── legacy field ──────────────────────────────────────────────────────────
  push(`## 11. Idempotency key`, "");
  push(
    "`legacy: { source: \"appsheet\", sheet, id, raw }` on Task and Content (id = Clip ID for stock sheets, ID for PublishingPlan), on archive Projects `legacy: { source: \"appsheet\", archive: { kind, year } }`, on any created User `legacy: { source: \"appsheet\", sheet: \"Users\", id: <email> }`. No model has a `legacy` field today (grep of models/: none; `normalizeRelated()` returns a `legacy` boolean but never stores it). The schemas are strict, so --apply needs `legacy: { type: Mixed, default: undefined }` added to Task / Content / Project / User plus a sparse index on `legacy.id` (Task) — re-running --apply then upserts by (legacy.source, legacy.sheet, legacy.id).",
    ""
  );

  // ── archive separation ────────────────────────────────────────────────────
  push(`## 12. Keeping Archive apart (plan for next round)`, "");
  push(
    "Recommended marker: `Project.archive = true` AND the same flag denormalised onto every archive Task (`Task.archive = true`), so each loader filters with one indexed condition `{ archive: { $ne: true } }` and no join. No shared visibility helper exists today — each loader below builds its own query.",
    ""
  );
  push(table(["View", "Code path(s)", "Archive items"], ARCHIVE_PLAN));
  push("");

  // ── decisions ─────────────────────────────────────────────────────────────
  push(`## 13. Decisions`, "");
  for (const d of meta.decisions) push(`- ${d}`);

  // ── CSVs ──────────────────────────────────────────────────────────────────
  const rec = (r) => ({
    sheet: r.sheet,
    row: r.row,
    legacy_id: r.legacy.id,
    type: r.type,
    year: r.year,
    archive_project: r.archiveProject,
    title: r.title,
    status: r.status,
    status_inferred: r.statusInferred ? "yes" : "",
    assignee: r.assignee?.user?.email ?? (r.assignee ? `(no account) ${r.assignee.email || r.assignee.cell}` : ""),
    editor: r.editor?.user?.email ?? (r.editor ? `(no account) ${r.editor.email || r.editor.cell}` : ""),
    start: day(r.startAt),
    due: day(r.dueAt),
    options: r.options,
    work_level: r.details?.workLevel ?? "",
    related: r.details?.related?.snapshot?.name ?? "",
    related_text: r.relatedText,
    file_location: r.fileLocation ?? "",
  });
  const files = {
    "records.csv": [P.records.map(rec)],
    "posts.csv": [
      P.posts.map((p) => ({
        ...rec(p),
        publish_link: p.publishLink ?? "",
        youtube_id: p.youtube?.id ?? "",
        asset_cell: p.assetCell,
        assets: p.assetResolution.map((a) => `${a.id}:${a.to}`).join(" "),
        mode: p.archive ? "archive" : "LIVE (D12)",
        content: p.contentName ?? "",
      })),
    ],
    "skipped.csv": [P.skipped],
    "id_fixes.csv": [P.idFixes],
    "collisions.csv": [P.collisions, ["id", "sheet", "row", "appsheetTitle", "studioTitle", "studioType", "sameTitle"]],
    "counters.csv": [P.counters, ["key", "appsheetCount", "appsheetMax", "studioMax", "counter", "nextStudio", "live", "collide", "setCounterTo"]],
    "options.csv": [P.options],
    "related_values.csv": [P.relatedValues],
    "people.csv": [P.peopleRows.map((p) => ({ cell: p.cell, email: p.email, source: p.source, studio_user: p.user?.email ?? "", in_users_sheet: p.inUsersSheet, count: p.count }))],
    "users.csv": [P.users],
    "accounts_to_create.csv": [P.accountsToCreate.map(({ legacy, ...a }) => a)],
    "post_assets_unresolved.csv": [[...A.unresolvedValues.map(([v, n]) => ({ kind: "id not found", value: v, count: n })), ...A.noTokenValues.map(([v, n]) => ({ kind: "no ID in cell", value: v, count: n }))], ["kind", "value", "count"]],
    "images.csv": [P.images.rows],
    "oddities.csv": [P.issues.filter((i) => oddKinds.includes(i.kind) || i.kind === "status_inferred" || i.kind === "person_unmatched" || i.kind === "platform_none")],
    "archive_projects.csv": [P.archiveProjects],
    "flook_article_unmatched.csv": [F.noArticle, ["row", "code", "name"]],
  };
  for (const [name, [rowsOut, cols]] of Object.entries(files)) writeCsv(path.join(outDir, name), rowsOut, cols);
  push("", `CSV files: ${Object.keys(files).join(", ")}.`);
  writeFileSync(path.join(outDir, "summary.md"), `${L.join("\n")}\n`, "utf8");
  return { summary: path.join(outDir, "summary.md"), csvs: Object.keys(files) };
}
