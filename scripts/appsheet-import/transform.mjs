// Round 96 — AppSheet → Studio: PURE transforms (no DB, no fs, no network), so they
// are unit-tested (transform.test.mjs). One AppSheet row → one Studio-shaped plan
// record + the issues found. Option / user / Related values stay as LABELS here;
// the plan step (plan.mjs) resolves them against the Studio snapshot and the
// later --apply step turns them into ids.
//
// Every record carries its idempotency key in
//   legacy: { source: "appsheet", sheet, id, raw }
// (Task / Content / User get a new `legacy` field — no model has one today).

import { parseYoutubeId } from "../../lib/integrations/youtubeRules.js";

export const SOURCE = "appsheet";

// ── sheets ──────────────────────────────────────────────────────────────────
/** The stock sheets (exact names — " VDO YouTube" has a leading space). */
export const STOCK_SHEETS = [
  { key: "youtube", sheet: " VDO YouTube", type: "clip", suffix: "Y", label: "VDO YouTube", title: "ชื่อคลิป YouTube", videoType: "Long Video" },
  { key: "short", sheet: "VDO Short", type: "clip", suffix: "S", label: "VDO Short", title: "คลิปสั้น", videoType: "Short Video" },
  { key: "online_course", sheet: "VDO Online Course", type: "clip", suffix: "Y", label: "VDO Online Course", title: "ชื่อคลิป", videoType: "Online Course" },
  { key: "graphic", sheet: "Graphic", type: "graphic", suffix: "G", label: "Graphic", title: "ชื่อกราฟฟิก" },
  { key: "photo", sheet: "Photos", type: "photo", suffix: "P", label: "Photo", title: "ชื่อรูปถ่าย" },
  { key: "article", sheet: "Article", type: "article", suffix: "A", label: "Article", title: "ชื่อบทความ" },
];
export const POSTS_LABEL = "Posts";
export const archiveProjectName = (label, year) => `Archive · ${label} ${year}`;

// Studio limits (lib/projects/rules.js) — mirrored to keep this module dependency-light.
export const TASK_TITLE_MAX = 160;
export const CONTENT_NAME_MAX = 160;
export const TASK_DESCRIPTION_MAX = 2000;

// ── small normalisers ───────────────────────────────────────────────────────
export const text = (v) => (v == null ? "" : v instanceof Date ? v.toISOString() : String(v)).trim();
export const fold = (v) => text(v).toLowerCase().replace(/\s+/g, " ");

/** AppSheet email cell → lower-cased, trimmed; the "@9exert." typo fixed. Non-emails → "". */
export function normEmail(v) {
  const e = text(v).toLowerCase().replace(/\s+/g, "").replace(/@9exert\./, "@9expert.");
  return /^[^@\s]+@[^@\s]+\.[a-z]{2,}$/.test(e) ? e : "";
}

/** Work Level "5" / 5 / "5.0" → easy | normal | hard | null (0 / blank / unknown). */
export function workLevel(v) {
  const n = Number(text(v));
  if (!text(v) || !Number.isFinite(n) || n <= 0) return null;
  if (n <= 2) return "easy";
  if (n <= 3) return "normal";
  if (n <= 5) return "hard";
  return null;
}

// ── dates (sheet dates are Bangkok wall-clock values held in UTC fields) ────
const BKK_MS = 7 * 3600 * 1000;
/** A date cell → "YYYY-MM-DD" or null (strings "dd/mm/yyyy[ - HH:mm]" and ISO accepted). */
export function dayKey(v) {
  if (v instanceof Date && !Number.isNaN(v.getTime())) return v.toISOString().slice(0, 10);
  const s = text(v);
  let m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s);
  if (m) return `${m[1]}-${m[2]}-${m[3]}`;
  m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})/.exec(s);
  if (m) return `${m[3]}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}`;
  return null;
}
/** A time cell (Excel time-of-day → 1899-12-30Thh:mm) → "HH:mm" or null. */
export function timeKey(v) {
  if (v instanceof Date && !Number.isNaN(v.getTime())) return v.toISOString().slice(11, 16);
  const m = /^(\d{1,2}):(\d{2})/.exec(text(v));
  return m ? `${m[1].padStart(2, "0")}:${m[2]}` : null;
}
/** "YYYY-MM-DD" + "HH:mm" (Asia/Bangkok) → Date, or null. */
export function bkk(day, time = "00:00") {
  if (!day) return null;
  const [y, mo, d] = day.split("-").map(Number);
  const [h, mi] = time.split(":").map(Number);
  return new Date(Date.UTC(y, mo - 1, d, h, mi) - BKK_MS);
}
const yearOfDay = (day) => (day ? Number(day.slice(0, 4)) : null);

// ── Folder IDs ──────────────────────────────────────────────────────────────
const ID_RE = /^(\d{2})(\d{2})-(\d{3,})([A-Z]{1,2})$/;
const validMonth = (mm) => Number(mm) >= 1 && Number(mm) <= 12;

/** "2401-013Y" → { yymm, year, month, seq, suffix } (month must be 01–12), or null. */
export function parseLegacyId(id) {
  const m = ID_RE.exec(text(id));
  if (!m || !validMonth(m[2])) return null;
  return { yymm: `${m[1]}${m[2]}`, year: 2000 + Number(m[1]), month: Number(m[2]), seq: Number(m[3]), suffix: m[4] };
}
const fmtId = (yymm, seq, suffix) => `${yymm}-${String(seq).padStart(3, "0")}${suffix}`;

/**
 * A stock sheet's Clip ID cell → { id, fix } (id usable; fix = what was repaired,
 * or null) or { id: null, skip } (no usable ID). Repairs, each reported:
 *   spaces / case trimmed · 2-digit sequence padded ("2408-01P" → "2408-001P") ·
 *   missing type letter added from the sheet ("2502-001" → "2502-001P") ·
 *   4-digit zero-led sequence shortened ("2506-0015G" → "2506-015G") ·
 *   two IDs in one cell → the one with the sheet's letter ·
 *   a version tail dropped ("2604-010G_V-1" → "2604-010G").
 * Skipped: blank, "_test", wrong type letter for the sheet, invalid month.
 */
export function normalizeStockId(raw, suffix) {
  const s = text(raw).toUpperCase();
  if (!s) return { id: null, skip: "blank Clip ID" };
  if (/_TEST\b|TEST$/.test(s)) return { id: null, skip: "test row (_test)" };
  const fixes = [];
  let cand = s;
  const parts = s.split(/\s+/).filter(Boolean);
  if (parts.length > 1) {
    const own = parts.find((p) => p.endsWith(suffix) && /^\d{4}-\d+[A-Z]+$/.test(p));
    if (!own) return { id: null, skip: `several IDs, none of type ${suffix}` };
    cand = own;
    fixes.push(`took ${own} of "${s}"`);
  }
  const ver = /^(\d{4}-\d+[A-Z]*)_.+$/.exec(cand);
  if (ver) {
    fixes.push(`dropped "${cand.slice(ver[1].length)}"`);
    cand = ver[1];
  }
  let m = /^(\d{2})(\d{2})-(\d+)([A-Z]*)$/.exec(cand);
  if (!m) return { id: null, skip: `unrecognised ID "${s}"` };
  let [, yy, mm, seq, suf] = m;
  if (!validMonth(mm)) return { id: null, skip: `invalid month in "${s}"` };
  if (!suf) {
    suf = suffix;
    fixes.push(`added type letter ${suffix}`);
  } else if (suf !== suffix) return { id: null, skip: `type letter ${suf} on the ${suffix} sheet` };
  if (seq.length < 3) fixes.push(`padded sequence ${seq}`);
  if (seq.length > 3 && seq.startsWith("0")) fixes.push(`shortened sequence ${seq}`);
  const id = fmtId(`${yy}${mm}`, Number(seq), suf);
  if (id !== String(raw ?? "") && !fixes.length) fixes.push("trimmed / upper-cased");
  return { id, fix: fixes.length ? fixes.join("; ") : null };
}

/** Every Folder-ID-looking token in a Post's รหัสคลิป[ID] cell (lenient: "2507-018s", "2512049G"). */
export function extractAssetIds(cell) {
  const out = [];
  for (const m of text(cell).toUpperCase().matchAll(/(\d{4})-?(\d{3})([A-Z]{1,2})(?![A-Z])/g)) {
    if (!validMonth(m[1].slice(2))) continue;
    const id = `${m[1]}-${m[2]}${m[3]}`;
    if (!out.includes(id)) out.push(id);
  }
  return out;
}

// ── status maps ─────────────────────────────────────────────────────────────
const STATUS = {
  clip: { เสร็จสมบูรณ์: "done", ยกเลิก: "cancelled", รอตัดต่อ: "waiting_edit", พักไว้ก่อน: "paused" },
  graphic: {
    เสร็จสมบูรณ์: "done",
    รอออกแบบ: "not_started",
    กำลังออกแบบ: "in_progress",
    รอรีวิว: "waiting_review",
    ดำเนินการแก้ไข: "revising",
    พักไว้ก่อน: "paused",
    ยกเลิก: "cancelled",
  },
  photo: { แต่งรูปเสร็จแล้ว: "ready", ถ่ายแล้ว: "shot" },
  article: { publish: "published", กำลังเขียนอยู่: "drafting" },
  post: { สำเร็จ: "published", รอโพสต์: "scheduled", ตั้งเวลา: "scheduled", เลื่อน: "drafting", edit: "drafting", ยกเลิก: "cancelled" },
};

/** D10 (2026-12-10): per-ID status for rows whose AppSheet status is blank. */
export const STATUS_OVERRIDES = { "2606-011G": "done" };

/**
 * AppSheet status → { status, inferred } or { status: null } (report it).
 * Blank Graphic (2023–2024, no Completed Date, no editor) → done (inferred);
 * blank Photo (2024–2025) → ready (inferred); blank Post → drafting.
 */
export function mapStatus(type, raw, ctx = {}) {
  const v = text(raw);
  const key = type === "article" || type === "post" ? v.toLowerCase() : v;
  if (v) {
    const s = STATUS[type]?.[key];
    return s ? { status: s, inferred: false } : { status: null, unknown: v };
  }
  if (type === "post") return { status: "drafting", inferred: true };
  if (ctx.id && STATUS_OVERRIDES[ctx.id]) return { status: STATUS_OVERRIDES[ctx.id], inferred: true };
  if (type === "graphic" && (ctx.year === 2023 || ctx.year === 2024) && !ctx.completed && !ctx.editor) return { status: "done", inferred: true };
  if (type === "photo" && (ctx.year === 2024 || ctx.year === 2025)) return { status: "ready", inferred: true };
  return { status: null, unknown: "(blank)" };
}

// ── option values ───────────────────────────────────────────────────────────
/** Graphic Type → Platform label (the brief's derivation), or null. */
export function graphicPlatform(graphicType) {
  const g = fold(graphicType);
  if (g === "ปกคลิป youtube") return "YouTube";
  if (g === "line") return "LINE";
  if (g === "โปรโมท facebook") return "Facebook";
  if (g === "website" || g === "ปกบทความ") return "9Expert Training";
  if (g === "ภาพโปรโมทแคมเปญ shopee") return "Shopee";
  return null;
}
/** Graphic Type → the Work Type LABEL to use: an obvious existing Studio label, else the AppSheet value ("LINE" = "Line"). */
const GRAPHIC_WORK_ALIAS = { "ปกคลิป youtube": "Thumbnail", catalog: "Catalog", print: "Printing", internal: "Internal" };
export function graphicWorkType(graphicType) {
  const g = fold(graphicType);
  if (!g) return null;
  return GRAPHIC_WORK_ALIAS[g] ?? (g === "line" ? "LINE" : text(graphicType));
}
/** Photo Type → an existing Studio photo type (proposed aliases), else the AppSheet value. */
const PHOTO_ALIAS = { บรรยากาศอบรม: "บรรยากาศ", กิจกรรมภายใน: "ภายใน", กิจกรรมนอกสถานที่: "Event" };
export const photoType = (v) => (text(v) ? PHOTO_ALIAS[text(v)] ?? text(v) : null);

/** VDO Short platform tick-boxes → Platform labels (Reels / Reels A. = Facebook). */
export function shortPlatforms(row) {
  const on = (k) => row[k] === true || fold(row[k]) === "true";
  const out = [];
  if (on("TikTok")) out.push("TikTok");
  if (on("Reels") || on("Reels A.")) out.push("Facebook");
  if (on("YouTube")) out.push("YouTube");
  if (on("Shopee")) out.push("Shopee");
  return out;
}

/** PublishingPlan ประเภทโพส → { platform, postType } labels (Studio spelling where one exists). */
const POST_PLATFORM = { fb: "Facebook", yt: "YouTube", line: "LINE", tiktok: "TikTok", shopee: "Shopee", google: "Google" };
const POST_TYPE_ALIAS = { "fb vdo": "FB Video", "fb reels a.": "FB Reels" };
export function postKind(v) {
  const s = text(v);
  if (!s) return { platform: null, postType: null };
  if (fold(s) === "article") return { platform: "9Expert Training", postType: "Article" };
  const first = fold(s).split(" ")[0];
  return { platform: POST_PLATFORM[first] ?? null, postType: POST_TYPE_ALIAS[fold(s)] ?? s };
}

// ── Related (MSDB program / skill) ──────────────────────────────────────────
/** Values that are categories, not courses → no Related, not "unmatched". */
export const NOT_A_COURSE = new Set(["other", "community", "live", "career path", "โปรโมทคอร์ส", "tnhs"]);
/** Built from the distinct AppSheet values (round 96) → MSDB program / skill NAME. */
export const RELATED_ALIASES = {
  excel: "Microsoft Excel",
  "microsoft excel": "Microsoft Excel",
  ai: "AI",
  "artificial intelligence": "AI",
  chatgpt: "Generative AI",
  copilot: "Microsoft Copilot",
  claude: "Claude AI",
  manus: "Manus AI",
  fabric: "Microsoft Fabric",
  sql: "Microsoft SQL Server",
  "sql server": "Microsoft SQL Server",
  "power automate desktop": "Power Automate",
  "power automate cloud": "Power Automate",
  powerpoint: "Microsoft PowerPoint",
  "microsoft powerpoint / canva": "Microsoft PowerPoint",
  word: "Microsoft Word",
  access: "Microsoft Access",
  "programming c#": ".NET",
  "asp.net": ".NET",
  uipath: "UiPath",
  rpa: "Automation",
  "robotic process automation": "Automation",
  phyton: "Python",
  "web development": "Development",
  "web development / programming": "Development",
  "microsoft office/automation": "Microsoft 365",
};

/**
 * A Related cell (may hold "A, B") → { related, text, status }:
 *   matched (first value that matches a program, then a skill) · not_course · unmatched · empty.
 * `refs` = [{ kind: "program"|"skill", msdbId, code, name, iconUrl }].
 */
export function matchRelated(cell, refs) {
  const values = text(cell).split(",").map((s) => s.trim()).filter(Boolean);
  if (!values.length) return { related: null, text: "", status: "empty" };
  const find = (name) => {
    const f = fold(name);
    return refs.find((r) => r.kind === "program" && fold(r.name) === f) ?? refs.find((r) => r.kind === "skill" && fold(r.name) === f) ?? null;
  };
  for (const v of values) {
    if (NOT_A_COURSE.has(fold(v))) continue;
    const ref = find(v) ?? find(RELATED_ALIASES[fold(v)] ?? "");
    if (ref) {
      return {
        related: { kind: ref.kind, refId: String(ref.msdbId), snapshot: { code: ref.code ?? "", name: ref.name ?? "", iconUrl: ref.iconUrl ?? null, isInhouse: false } },
        text: values.join(", "),
        status: "matched",
      };
    }
  }
  const allCategories = values.every((v) => NOT_A_COURSE.has(fold(v)));
  return { related: null, text: values.join(", "), status: allCategories ? "not_course" : "unmatched" };
}

// ── row → plan record ───────────────────────────────────────────────────────
/** A row with Dates as ISO strings and the bookkeeping `__row` removed (legacy.raw). */
export function rawOf(row) {
  const out = {};
  for (const [k, v] of Object.entries(row)) if (k !== "__row") out[k] = v instanceof Date ? v.toISOString() : v;
  return out;
}
const clipTitle = (s, max) => (s.length > max ? `${s.slice(0, max - 1)}…` : s);

/**
 * One stock row → { key, record | null, issues: [{ kind, detail }] }.
 * `people(cell)` resolves a person cell → { email, name, source } | null (plan.mjs).
 */
export function transformStockRow(def, row, { refs = [], people = () => null } = {}) {
  const issues = [];
  const note = (kind, detail) => issues.push({ kind, detail });
  const idr = normalizeStockId(row["Clip ID"], def.suffix);
  if (!idr.id) return { key: null, record: null, issues: [{ kind: "skip", detail: idr.skip }] };
  if (idr.fix) note("id_fixed", idr.fix);
  const id = idr.id;
  const pid = parseLegacyId(id);

  let title = text(row[def.title]);
  if (!title) {
    note("title_blank", "title blank → the ID is used");
    title = id;
  }
  if (title.length > TASK_TITLE_MAX) note("title_cut", `title cut to ${TASK_TITLE_MAX}`);

  const isClip = def.type === "clip";
  const startDay = dayKey(isClip ? row["วันที่ถ่าย"] : row["Assigned Date"]);
  const endDay = dayKey(isClip ? row["วันที่ Output"] : row["Completed Date"]);
  const year = pid?.year ?? yearOfDay(endDay) ?? yearOfDay(startDay);
  if (!pid) note("year", `no valid YYMM in ${id} → year from dates: ${year ?? "none"}`);

  const editor = def.type === "photo" ? people(row["Edit1"]) : null;
  const assigneeCell = def.type === "photo" ? row["Camera man"] : def.type === "article" ? (text(row.Author) ? row.Author : row["Edit1"]) : row["Edit1"];
  const assignee = people(assigneeCell);
  const unmatchedPeople = [];
  for (const [who, cell] of [[assignee, assigneeCell], [editor, row["Edit1"]]]) {
    if (!who) continue;
    if (!who.email) {
      unmatchedPeople.push(text(cell));
      note("person_unmatched", `"${text(cell)}" (name only — kept in legacy)`);
    } else if (!who.user) note("person_new_account", who.email);
  }

  const st = mapStatus(def.type, row.StatusLabel, { id, year, completed: endDay, editor: text(row["Edit1"]) });
  if (!st.status) note("status_unmapped", `StatusLabel "${st.unknown}"`);
  if (st.inferred) note("status_inferred", `blank status → ${st.status}`);

  const rel = matchRelated(row["กลุ่มหลักสูตรที่เกี่ยวข้อง"], refs);
  const level = workLevel(row["Work Level"]);

  const details = {};
  const options = {}; // list → label (resolved later)
  if (isClip) {
    options.video_type = def.videoType;
    options.platforms = def.key === "short" ? shortPlatforms(row) : ["YouTube"];
    if (!options.platforms.length) note("platform_none", "no platform ticked");
    details.fileLocation = text(row["ที่อยู่ไฟล์VDO"]);
    details.workLevel = level; // D4: VDO Type stays in legacy.raw only (no option list)
  } else if (def.type === "graphic") {
    options.work_type = graphicWorkType(row["Graphic Type"]);
    options.platform = graphicPlatform(row["Graphic Type"]);
    if (!options.platform) note("platform_none", `no platform from Graphic Type "${text(row["Graphic Type"])}"`);
    if (!options.work_type) note("work_type_none", "Graphic Type blank");
    details.workLevel = level;
  } else if (def.type === "photo") {
    options.photo_type = photoType(row["Photo Type"]);
    if (!options.photo_type) note("photo_type_none", "Photo Type blank");
  } else if (def.type === "article") {
    options.article_type = "บทความ";
  }
  details.related = rel.related;

  const fileLocation = def.type === "article" ? text(row["ที่อยู่ไฟล์"]) : def.type === "graphic" || def.type === "photo" ? text(row["ที่อยู่ไฟล์กราฟิก"]) : details.fileLocation;
  const flow = {};
  const doneStatus = { clip: "done", graphic: "done", photo: "ready", article: "published" }[def.type];
  if (st.status === doneStatus && endDay) flow[{ clip: "doneAt", graphic: "doneAt", photo: "readyAt", article: "publishedAt" }[def.type]] = bkk(endDay, "18:00");

  // Oddities (reported, never blocking).
  if (startDay && endDay && endDay < startDay) note("odd_dates", `end ${endDay} before start ${startDay}`);
  if (pid && endDay && Math.abs(yearOfDay(endDay) - pid.year) > 1) note("odd_dates", `ID year ${pid.year} vs end ${endDay}`);
  if (isClip && row["%"] != null && text(row["%"])) {
    const pct = Number(row["%"]);
    if (st.status === "done" && pct < 1) note("status_vs_pct", `เสร็จสมบูรณ์ at ${Math.round(pct * 100)}%`);
    if (st.status && st.status !== "done" && st.status !== "cancelled" && pct >= 1) note("status_vs_pct", `${text(row.StatusLabel)} at 100%`);
  }

  const images = [];
  if (text(row.Thumbnail)) images.push({ role: "thumbnail", path: text(row.Thumbnail) });
  if (text(row.Thumbnail_File_ID)) images.push({ role: "thumbnail_drive_id", driveId: text(row.Thumbnail_File_ID) });
  if (isClip && text(row.Video)) images.push({ role: "video", path: text(row.Video) });

  return {
    key: `${def.key}:${id}`,
    record: {
      sheet: def.sheet.trim(),
      sheetKey: def.key,
      row: row.__row,
      type: def.type,
      folderId: id,
      year,
      archiveProject: year ? archiveProjectName(def.label, year) : null,
      title: clipTitle(title, TASK_TITLE_MAX),
      contentName: clipTitle(title, CONTENT_NAME_MAX),
      status: st.status,
      statusInferred: !!st.inferred,
      assignee,
      editor,
      startAt: bkk(startDay, "09:00"),
      dueAt: bkk(endDay, "18:00"),
      updatedDay: def.type === "article" ? dayKey(row.UpdateLastedDate) : null,
      options,
      details,
      relatedStatus: rel.status,
      relatedText: rel.text,
      fileLocation,
      articleUrl: def.type === "article" ? text(row.Path) : null,
      flow: def.type === "article" && text(row.Path) ? { ...flow, publishedUrl: text(row.Path) } : flow,
      images,
      archive: true,
      // One Content per imported item (Content name = item title).
      contentKey: `${def.key}:${id}`,
      legacy: { source: SOURCE, sheet: def.sheet, id, raw: rawOf(row), ...(unmatchedPeople.length ? { unmatchedPeople } : {}) },
    },
    issues,
  };
}

/**
 * D12: a post is LIVE (normal Post Management, no project) when it is NOT published
 * and scheduled for `todayKey` (Bangkok) or later; every other post is archive.
 */
export const isLivePost = (status, day, todayKey) => status !== "published" && !!day && !!todayKey && day >= todayKey;
/** D3: archive posts → one Content per month inside "Archive · Posts <year>". */
export const postsContentName = (day) => `Posts ${day.slice(0, 7)}`;

/** One PublishingPlan row → { key, record | null, issues }. */
export function transformPostRow(row, { refs = [], people = () => null, todayKey = null } = {}) {
  const issues = [];
  const note = (kind, detail) => issues.push({ kind, detail });
  const id = text(row.ID);
  if (!id) return { key: null, record: null, issues: [{ kind: "skip", detail: "blank ID" }] };
  const day = dayKey(row["Start Date"]);
  const time = timeKey(row["เวลาโพส 🕗"]);
  if (!day) note("year", "no Start Date");
  const year = yearOfDay(day);
  const st = mapStatus("post", row["สถานะ"]);
  if (!st.status) note("status_unmapped", `สถานะ "${st.unknown}"`);
  if (st.inferred) note("status_inferred", "blank สถานะ → drafting");
  const kind = postKind(row["ประเภทโพส"]);
  if (!kind.postType) note("post_type_none", "ประเภทโพส blank");
  const assignee = people(row["ผู้โพสโดย"]);
  const unmatchedPeople = [];
  if (assignee && !assignee.email) {
    unmatchedPeople.push(text(row["ผู้โพสโดย"]));
    note("person_unmatched", `"${text(row["ผู้โพสโดย"])}" (name only — kept in legacy)`);
  } else if (assignee && !assignee.user) note("person_new_account", assignee.email);
  const live = isLivePost(st.status, day, todayKey);
  const rel = matchRelated(row["เกี่ยวกับ"], refs);
  const link = text(row["ลิงก์ยืนยันโพสสำเร็จ✅"]);
  const isUrl = /^https?:\/\//i.test(link);
  if (link && !isUrl) note("link_not_url", `publish link "${link.slice(0, 60)}"`);
  const youtube = isUrl && /youtu/i.test(link) ? { id: parseYoutubeId(link) } : null;
  const assetCell = text(row["รหัสคลิป[ID]"]);
  const assetIds = extractAssetIds(assetCell);
  const wording = text(row["เนื้อหา 📑🖼️"]);
  const remark = text(row["หมายเหตุ "]);
  const title = clipTitle(wording.split("\n")[0].trim() || `${text(row["ประเภทโพส"]) || "Post"} ${day ?? ""}`.trim(), TASK_TITLE_MAX);
  return {
    key: `post:${id}`,
    record: {
      sheet: "PublishingPlan",
      sheetKey: "post",
      row: row.__row,
      type: "post",
      year,
      // D12: live posts are standalone (no project / content); archive ones go to
      // "Archive · Posts <year>" › "Posts YYYY-MM" (D3).
      archive: !live,
      archiveProject: !live && year ? archiveProjectName(POSTS_LABEL, year) : null,
      title,
      contentKey: !live && day ? `post-month:${day.slice(0, 7)}` : null,
      contentName: !live && day ? postsContentName(day) : null,
      status: st.status,
      statusInferred: !!st.inferred,
      assignee,
      dueAt: bkk(day, time ?? "18:00"),
      timeMissing: !time,
      options: { platform: kind.platform, post_type: kind.postType },
      postTypeRaw: text(row["ประเภทโพส"]),
      details: { related: rel.related, brief: wording, relatedAssets: [] },
      description: remark.slice(0, TASK_DESCRIPTION_MAX),
      relatedStatus: rel.status,
      relatedText: rel.text,
      publishLink: isUrl ? link : null,
      youtube,
      assetCell,
      assetIds,
      legacy: { source: SOURCE, sheet: "PublishingPlan", id, raw: rawOf(row), ...(unmatchedPeople.length ? { unmatchedPeople } : {}) },
    },
    issues,
  };
}
