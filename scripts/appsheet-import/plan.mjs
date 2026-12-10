// Round 96 — the import PLAN: every transformed row resolved against the Studio
// snapshot (users, options, Folder IDs, counters) and the Drive file index.
// Pure apart from its inputs (no DB / fs / network), so the same plan feeds the
// dry-run report now and the --apply writer later.

import {
  POSTS_LABEL,
  STOCK_SHEETS,
  dayKey,
  fold,
  normEmail,
  parseLegacyId,
  text,
  transformPostRow,
  transformStockRow,
} from "./transform.mjs";
import { resolveFile } from "./files.mjs";

/** The AppSheet ID a Studio task title starts with ("2611-007Y Claude …" → "2611-007Y"), or null. */
export function titleLegacyId(title) {
  const m = /^\s*(\d{4})-?(\d{3,})([A-Za-z]{1,2})\b/.exec(String(title ?? ""));
  return m ? `${m[1]}-${m[2]}${m[3].toUpperCase()}` : null;
}

const inc = (m, k, n = 1) => m.set(k, (m.get(k) ?? 0) + n);
const iso = (d) => (d instanceof Date && !Number.isNaN(d.getTime()) ? d.toISOString() : "");
const bkkDay = (d) => (d instanceof Date ? new Date(d.getTime() + 7 * 3600e3).toISOString().slice(0, 10) : "");

/** People cells (emails, short names, Thai full names) → Studio users, via the AppSheet Users sheet. */
export function peopleResolver(usersSheet, studioUsers) {
  const studio = new Map(studioUsers.map((u) => [String(u.email).toLowerCase(), u]));
  const sheet = usersSheet.map((r) => ({ email: normEmail(r.Email), name: text(r.FullName), nick: text(r.Nickname), active: r.Active === true }));
  const byLocal = new Map(sheet.filter((u) => u.email).map((u) => [u.email.split("@")[0], u]));
  const byName = new Map(sheet.flatMap((u) => [[fold(u.name), u], [fold(u.nick), u]]).filter(([k]) => k));
  const seen = new Map(); // cell text → { resolution, count }
  const resolve = (cell) => {
    const raw = text(cell);
    if (!raw) return null;
    let email = normEmail(raw);
    let source = "email";
    if (!email) {
      const viaLocal = byLocal.get(fold(raw));
      const viaName = byName.get(fold(raw).replace(/^อ\.\s*/, "")) ?? byName.get(fold(raw));
      if (viaLocal) [email, source] = [viaLocal.email, "users_sheet_shortname"];
      else if (viaName) [email, source] = [viaName.email, "users_sheet_name"];
      else source = "name_only";
    }
    const u = email ? studio.get(email) : null;
    const res = {
      cell: raw,
      email,
      source,
      name: u?.name ?? sheet.find((s) => s.email === email)?.name ?? raw,
      user: u ? { id: String(u._id), name: u.name, email: u.email, isActive: u.isActive !== false } : null,
    };
    const s = seen.get(raw) ?? { res, count: 0 };
    s.count++;
    seen.set(raw, s);
    return res;
  };
  return { resolve, seen };
}

/** Option labels used by the plan → per list: exists (case-insensitive) or would create. */
function optionPlan(records, studioOptions) {
  const existing = new Map();
  for (const o of studioOptions) existing.set(`${o.list}|${fold(o.label)}`, o);
  const used = new Map(); // list|fold → { list, label, count }
  const add = (list, label) => {
    if (!label) return;
    const k = `${list}|${fold(label)}`;
    const u = used.get(k) ?? { list, label, count: 0 };
    u.count++;
    used.set(k, u);
  };
  for (const r of records) {
    const o = r.options ?? {};
    for (const [list, v] of Object.entries(o)) {
      if (list === "platforms") for (const p of v ?? []) add("platform", p);
      else add(list, v);
    }
  }
  return [...used.entries()]
    .map(([k, u]) => {
      const ex = existing.get(k);
      const newList = u.list === "clip_purpose";
      return { ...u, action: ex ? (ex.active === false ? "exists (inactive)" : "exists") : newList ? "would create (new list)" : "would create", studioLabel: ex?.label ?? "" };
    })
    .sort((a, b) => a.list.localeCompare(b.list) || b.count - a.count);
}

export function buildPlan({ sheets, studio, files, today = new Date() }) {
  const refs = studio.refs.filter((r) => r.active !== false);
  const people = peopleResolver(sheets.Users ?? [], studio.users);
  const todayKey = bkkDay(today);
  const ctx = { refs, people: people.resolve, todayKey };

  const studioIds = new Map(); // folderId → { title, type, project, source }
  for (const t of studio.tasks) if (!studioIds.has(t.folderId)) studioIds.set(t.folderId, { id: String(t._id), title: t.title, type: t.type, project: String(t.project ?? ""), source: "task" });
  for (const f of studio.folders) if (!studioIds.has(f.folderId)) studioIds.set(f.folderId, { title: "", type: "", project: String(f.project ?? ""), source: "folder" });
  // Round 98A: live tasks whose TITLE starts with an AppSheet ID (Studio clips have
  // no Folder ID) — "already in Studio" only for a task of the SAME type (D2).
  const titleIds = new Map(); // id → [{ id, type, title }]
  for (const t of studio.titled ?? []) {
    const id = titleLegacyId(t.title);
    if (!id) continue;
    if (!titleIds.has(id)) titleIds.set(id, []);
    titleIds.get(id).push({ id: String(t._id), type: t.type, title: t.title, project: String(t.project ?? ""), source: "title" });
  }
  const inStudioAs = (id, type) => studioIds.get(id) ?? titleIds.get(id)?.find((x) => x.type === type) ?? null;
  const studioTaskFor = (id) => (studioIds.get(id)?.id ? studioIds.get(id) : titleIds.get(id)?.find((x) => x.type !== "post") ?? null);

  // ── stock sheets ──────────────────────────────────────────────────────────
  const perSheet = {};
  const records = [];
  const skipped = [];
  const idFixes = [];
  const collisions = [];
  const issues = [];
  const firstById = new Map(); // folderId → record
  for (const def of STOCK_SHEETS) {
    const rows = sheets[def.sheet] ?? [];
    const s = { sheet: def.sheet.trim(), label: def.label, type: def.type, rows: rows.length, create: 0, skip: 0, skipReasons: new Map(), status: new Map(), inferred: 0, related: new Map(), people: new Map() };
    perSheet[def.key] = s;
    for (const row of rows) {
      const { record, issues: iss } = transformStockRow(def, row, ctx);
      const skipIt = (reason) => {
        s.skip++;
        inc(s.skipReasons, reason.replace(/".*"/, "…").replace(/of type \w+/, "of the sheet's type"));
        skipped.push({ sheet: s.sheet, row: row.__row, rawId: text(row["Clip ID"]), id: record?.folderId ?? "", title: record?.title ?? text(row[def.title]), reason });
      };
      if (!record) {
        skipIt(iss[0].detail);
        continue;
      }
      for (const i of iss) {
        if (i.kind === "id_fixed") idFixes.push({ sheet: s.sheet, row: row.__row, rawId: text(row["Clip ID"]), id: record.folderId, fix: i.detail });
        else issues.push({ sheet: s.sheet, row: row.__row, id: record.folderId, kind: i.kind, detail: i.detail });
      }
      const dup = firstById.get(record.folderId);
      if (dup) {
        skipIt(`duplicate of ${dup.sheet} row ${dup.row}`);
        continue;
      }
      const inStudio = inStudioAs(record.folderId, record.type);
      if (inStudio) {
        collisions.push({ id: record.folderId, sheet: s.sheet, row: row.__row, appsheetTitle: record.title, studioTitle: inStudio.title, studioType: inStudio.type, sameTitle: fold(inStudio.title) === fold(record.title) });
        skipIt("already in Studio (Studio wins)");
        firstById.set(record.folderId, record);
        continue;
      }
      if (!record.year) {
        skipIt("no year (no valid YYMM and no dates)");
        continue;
      }
      firstById.set(record.folderId, record);
      records.push(record);
      s.create++;
      inc(s.status, record.status ? `${text(row.StatusLabel) || "(blank)"} → ${record.status}${record.statusInferred ? " (inferred)" : ""}` : `${text(row.StatusLabel) || "(blank)"} → UNMAPPED`);
      if (record.statusInferred) s.inferred++;
      inc(s.related, record.relatedStatus);
    }
  }

  // ── posts ─────────────────────────────────────────────────────────────────
  const postRows = sheets.PublishingPlan ?? [];
  const posts = [];
  const postSheet = { sheet: "PublishingPlan", label: POSTS_LABEL, type: "post", rows: postRows.length, create: 0, skip: 0, skipReasons: new Map(), status: new Map(), inferred: 0, related: new Map() };
  const postIds = new Set();
  const importedIds = new Set(records.map((r) => r.folderId));
  const assetStats = { cellsWithValue: 0, cellsNoToken: 0, refs: 0, imported: 0, existing: 0, skippedButKnown: 0, unresolved: 0 };
  const assetUnresolved = new Map(); // value → count
  const assetNoToken = new Map();
  const yt = { links: 0, youtube: 0, parsed: 0, failed: [] };
  for (const row of postRows) {
    const { record, issues: iss } = transformPostRow(row, ctx);
    if (!record) {
      postSheet.skip++;
      inc(postSheet.skipReasons, iss[0].detail);
      skipped.push({ sheet: "PublishingPlan", row: row.__row, rawId: text(row.ID), id: "", title: "", reason: iss[0].detail });
      continue;
    }
    if (postIds.has(record.legacy.id)) {
      postSheet.skip++;
      inc(postSheet.skipReasons, "duplicate ID");
      skipped.push({ sheet: "PublishingPlan", row: row.__row, rawId: record.legacy.id, id: "", title: record.title, reason: "duplicate ID" });
      continue;
    }
    postIds.add(record.legacy.id);
    for (const i of iss) issues.push({ sheet: "PublishingPlan", row: row.__row, id: record.legacy.id, kind: i.kind, detail: i.detail });
    if (!record.year) {
      postSheet.skip++;
      inc(postSheet.skipReasons, "no Start Date");
      skipped.push({ sheet: "PublishingPlan", row: row.__row, rawId: record.legacy.id, id: "", title: record.title, reason: "no Start Date" });
      continue;
    }
    // Related Assets: imported stock ∪ existing Studio tasks.
    if (record.assetCell) {
      assetStats.cellsWithValue++;
      if (!record.assetIds.length) {
        assetStats.cellsNoToken++;
        inc(assetNoToken, record.assetCell);
      }
    }
    record.assetResolution = record.assetIds.map((aid) => {
      assetStats.refs++;
      if (importedIds.has(aid)) {
        assetStats.imported++;
        return { id: aid, to: "imported" };
      }
      const st = studioTaskFor(aid);
      if (st) {
        assetStats.existing++;
        return { id: aid, to: "studio", taskId: st.id ?? null };
      }
      if (firstById.has(aid)) {
        assetStats.skippedButKnown++;
        return { id: aid, to: "skipped_row" };
      }
      assetStats.unresolved++;
      inc(assetUnresolved, aid);
      return { id: aid, to: "unresolved" };
    });
    if (record.publishLink) {
      yt.links++;
      if (record.youtube) {
        yt.youtube++;
        if (record.youtube.id) yt.parsed++;
        else yt.failed.push(record.publishLink);
      }
    }
    posts.push(record);
    postSheet.create++;
    inc(postSheet.status, `${text(row["สถานะ"]) || "(blank)"} → ${record.status ?? "UNMAPPED"}${record.statusInferred ? " (inferred)" : ""}`);
    if (record.statusInferred) postSheet.inferred++;
    inc(postSheet.related, record.relatedStatus);
  }
  perSheet.post = postSheet;

  // ── archive projects ──────────────────────────────────────────────────────
  const archive = new Map();
  const livePosts = posts.filter((p) => !p.archive);
  const archivePosts = posts.filter((p) => p.archive);
  for (const r of [...records, ...archivePosts]) {
    const a = archive.get(r.archiveProject) ?? { name: r.archiveProject, type: r.type, year: r.year, items: 0, contentKeys: new Set(), kind: r.sheetKey };
    a.items++;
    a.contentKeys.add(r.contentKey); // stock: one per item · posts: one per month (D3)
    archive.set(r.archiveProject, a);
  }
  const existingNames = new Set(studio.projects.map((p) => fold(p.name)));
  const archiveProjects = [...archive.values()]
    .map(({ contentKeys, ...a }) => ({
      ...a,
      contents: contentKeys.size,
      nameTaken: existingNames.has(fold(a.name)),
      legacy: { source: "appsheet", archive: { kind: a.kind, year: a.year } },
    }))
    .sort((a, b) => a.name.localeCompare(b.name));

  // ── options ───────────────────────────────────────────────────────────────
  const options = optionPlan([...records, ...posts], studio.options);

  // ── related ───────────────────────────────────────────────────────────────
  const relatedValues = new Map(); // text → { status, count }
  for (const r of [...records, ...posts]) {
    if (!r.relatedText) continue;
    const v = relatedValues.get(r.relatedText) ?? { text: r.relatedText, status: r.relatedStatus, match: r.details.related?.snapshot?.name ?? "", count: 0 };
    v.count++;
    relatedValues.set(r.relatedText, v);
  }

  // ── counters ──────────────────────────────────────────────────────────────
  const thisYYMM = bkkDay(today).slice(2, 7).replace("-", "");
  const keys = new Map(); // "YYMM-S" → { appsheetMax, studioMax, counter }
  const touch = (k) => keys.get(k) ?? keys.set(k, { key: k, appsheetMax: 0, appsheetCount: 0, studioMax: 0, counter: null }).get(k);
  for (const r of records) {
    const p = parseLegacyId(r.folderId);
    if (!p || r.type === "article") continue;
    const e = touch(`${p.yymm}-${p.suffix}`);
    e.appsheetMax = Math.max(e.appsheetMax, p.seq);
    e.appsheetCount++;
  }
  for (const id of studioIds.keys()) {
    const p = parseLegacyId(id);
    if (!p) continue;
    const e = touch(`${p.yymm}-${p.suffix}`);
    e.studioMax = Math.max(e.studioMax, p.seq);
  }
  for (const c of studio.counters) touch(c.key).counter = c.seq;
  const ISSUING = new Set(["G", "P"]); // Studio issues only these today (lib/tasks/folderId.js)
  const counters = [...keys.values()]
    .map((e) => {
      const [yymm, suffix] = e.key.split("-");
      const issued = e.counter ?? e.studioMax;
      const live = ISSUING.has(suffix) && (e.counter != null || yymm >= thisYYMM);
      const collide = live && e.appsheetMax > issued;
      return { ...e, yymm, suffix, nextStudio: issued + 1, live, collide, setCounterTo: Math.max(issued, e.appsheetMax) };
    })
    .sort((a, b) => a.key.localeCompare(b.key));

  // ── images ────────────────────────────────────────────────────────────────
  const images = { provided: files.provided, parts: files.parts, rows: [] };
  for (const r of records) {
    for (const im of r.images) {
      if (im.role === "thumbnail_drive_id") {
        images.rows.push({ sheet: r.sheet, id: r.folderId, role: "thumbnail (Drive id only)", ref: im.driveId, status: r.images.some((x) => x.role === "thumbnail") ? "has path too" : "drive_only", size: 0 });
        continue;
      }
      const f = resolveFile(files, im.path);
      images.rows.push({ sheet: r.sheet, id: r.folderId, role: im.role, ref: im.path, status: f.status, size: f.size ?? 0 });
    }
  }
  for (const u of sheets.Users ?? []) {
    if (!text(u.ProfileImage)) continue;
    const f = resolveFile(files, u.ProfileImage);
    images.rows.push({ sheet: "Users", id: normEmail(u.Email), role: "profile", ref: text(u.ProfileImage), status: f.status, size: f.size ?? 0 });
  }

  // ── users ─────────────────────────────────────────────────────────────────
  const studioEmails = new Set(studio.users.map((u) => String(u.email).toLowerCase()));
  const users = (sheets.Users ?? []).map((u) => {
    const email = normEmail(u.Email);
    return { email, rawEmail: text(u.Email), name: text(u.FullName), nick: text(u.Nickname), role: text(u.Role), active: u.Active === true, inStudio: studioEmails.has(email) };
  });
  const usersInSheet = new Set(users.map((u) => u.email));
  const peopleRows = [...people.seen.values()].map(({ res, count }) => ({ ...res, count, inUsersSheet: usersInSheet.has(res.email) }));
  // D1: every AppSheet person with an email and no Studio account → an INACTIVE
  // account (isActive: false, a random unusable password): the Users sheet rows not
  // in Studio + any email used in the data but missing from the sheet.
  const toCreate = new Map();
  for (const u of users) if (u.email && !u.inStudio) toCreate.set(u.email, { email: u.email, name: u.name || u.nick || u.email, from: "Users sheet", appsheetActive: u.active });
  for (const p of peopleRows) if (p.email && !p.user && !toCreate.has(p.email)) toCreate.set(p.email, { email: p.email, name: p.name || p.email, from: "data only", appsheetActive: false });
  const accountsToCreate = [...toCreate.values()].map((a) => ({ ...a, isActive: false, legacy: { source: "appsheet", sheet: "Users", id: a.email } }));

  // ── ฟลุ๊คArticle vs Article ───────────────────────────────────────────────
  const article = new Map((sheets.Article ?? []).map((r) => [text(r["Clip ID"]).toUpperCase(), r]));
  const flook = sheets["ฟลุ๊คArticle"] ?? [];
  const fl = { rows: flook.length, matched: 0, noArticle: [], withNid: 0, pathDiffers: 0, pathOnlyInFlook: 0, postTime: 0, courseTypeDiffers: 0 };
  for (const r of flook) {
    const a = article.get(text(r["แปลงรหัส"]).toUpperCase());
    if (text(r.NID)) fl.withNid++;
    if (/\d{1,2}:\d{2}/.test(text(r.PostLastedDate))) fl.postTime++;
    if (!a) {
      fl.noArticle.push({ row: r.__row, code: text(r["แปลงรหัส"]), name: text(r.ArticleName) });
      continue;
    }
    fl.matched++;
    if (text(r.Path) && !text(a.Path)) fl.pathOnlyInFlook++;
    else if (text(r.Path) && text(a.Path) && text(r.Path) !== text(a.Path)) fl.pathDiffers++;
    if (fold(r.CourseType) !== fold(a["กลุ่มหลักสูตรที่เกี่ยวข้อง"])) fl.courseTypeDiffers++;
  }
  fl.articleWithoutFlook = [...article.keys()].filter((k) => !flook.some((r) => text(r["แปลงรหัส"]).toUpperCase() === k)).length;

  return {
    perSheet,
    records,
    posts,
    skipped,
    idFixes,
    collisions,
    issues,
    archiveProjects,
    options,
    relatedValues: [...relatedValues.values()].sort((a, b) => b.count - a.count),
    counters,
    thisYYMM,
    images,
    users,
    peopleRows,
    accountsToCreate,
    livePosts,
    archivePosts,
    todayKey,
    postAssets: { ...assetStats, unresolvedValues: [...assetUnresolved].sort((a, b) => b[1] - a[1]), noTokenValues: [...assetNoToken].sort((a, b) => b[1] - a[1]) },
    youtube: yt,
    flook: fl,
    helpers: { iso, bkkDay, dayKey },
  };
}
