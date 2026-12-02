// Production "Brief & Reference" tab (round 61) — pure rules (no DB, no React).
// Shared by the loader (lib/tasks/briefRefStore.js), the server actions
// (app/(app)/projects/brief-actions.js), the tab (components/tasks/BriefRef*.jsx)
// and node checks.
//
// Data (stored outside the task, collections task_brief_files /
// task_timecode_notes / task_extra_notes; models/TaskBrief*.js):
//   file       one camera file of a Production ("A001", optional label "Take 2");
//              name unique per task (case-insensitive)
//   timecode   { file, start, end|null (seconds), text } — sorted by start
//   extra note { file|null, html } — ONE task-level list, oldest first
// Brief card: details.shootBrief = { clipTitle, programmes: [BriefProgramme id], savedAt }
// on the task (round 62.2; before: one string `programme`)
// (details.brief is the Production's rich-text Brief already).
//
// Rights:
//   read      anyone who can open the task; a Clip with a Related Production
//             reads THAT Production's data, read-only
//   add       full access to the Production and its project not cancelled
//   edit/del  the author (a file: its creator), or Manager / superadmin
//   brief     the task's own edit right (access.js canEditTask)

import sanitizeHtml from "sanitize-html";
import { cleanExternalName, externalNameKey } from "./production.js";

export const FILE_NAME_MAX = 40;
export const FILE_LABEL_MAX = 80;
export const FILES_MAX = 50;
export const TIMECODE_TEXT_MAX = 300;
export const TIMECODES_MAX = 3000;
export const NOTE_HTML_MAX = 20000;
export const NOTES_MAX = 1000;
export const CLIP_TITLE_MAX = 200;
export const PROGRAMME_MAX = 100;
const TIME_MAX = 99 * 3600 + 59 * 60 + 59;

export const TIMECODE_FORMAT_ERROR = "พิมพ์เวลาเป็น mm:ss หรือ h:mm:ss เช่น 1520 → 15:20";
export const TIMECODE_ORDER_ERROR = "เวลาจบต้องหลังเวลาเริ่ม";

const str = (v) => (typeof v === "string" ? v : "");
const idOf = (v) => (v ? String(v) : "");

// ── Timecodes ─────────────────────────────────────────────────────────────

/**
 * One time → seconds, or null. "mm:ss", "h:mm:ss", or digits: the last two are
 * seconds, the two before minutes, the rest hours ("0012" → 0:12, "1520" → 15:20,
 * "11520" → 1:15:20). Minutes ≥ 60 without hours roll over ("75:00" → 1:15:00);
 * seconds must be < 60.
 */
function parseOne(raw) {
  const s = raw.trim();
  let h = 0;
  let m;
  let sec;
  if (/^\d{1,6}$/.test(s)) {
    const p = s.padStart(4, "0");
    sec = +p.slice(-2);
    m = +p.slice(-4, -2);
    h = p.length > 4 ? +p.slice(0, -4) : 0;
    if (h && m > 59) return null;
  } else if (/^\d{1,3}:\d{2}$/.test(s)) {
    [m, sec] = s.split(":").map(Number);
  } else if (/^\d{1,2}:\d{2}:\d{2}$/.test(s)) {
    [h, m, sec] = s.split(":").map(Number);
    if (m > 59) return null;
  } else {
    return null;
  }
  if (sec > 59) return null;
  const total = h * 3600 + m * 60 + sec;
  return total <= TIME_MAX ? total : null;
}

/**
 * Typed timecode → { start, end, error }. A range uses "-", "–", "→" or "->"
 * ("3300-3420" → 33:00 → 34:20); an end must be after the start.
 */
export function parseTimecode(raw) {
  const s = str(raw).trim();
  if (!s) return { start: null, end: null, error: "ใส่เวลา" };
  const parts = s.split(/\s*(?:->|→|–|-)\s*/);
  if (parts.length > 2 || parts.some((p) => !p)) return { start: null, end: null, error: TIMECODE_FORMAT_ERROR };
  const start = parseOne(parts[0]);
  const end = parts.length === 2 ? parseOne(parts[1]) : null;
  if (start == null || (parts.length === 2 && end == null)) return { start: null, end: null, error: TIMECODE_FORMAT_ERROR };
  if (end != null && end <= start) return { start: null, end: null, error: TIMECODE_ORDER_ERROR };
  return { start, end, error: null };
}

const pad = (n) => String(n).padStart(2, "0");

/** Seconds → "15:20" / "1:15:20". */
export function formatTimecode(sec) {
  if (!Number.isInteger(sec) || sec < 0) return "";
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = sec % 60;
  return h ? `${h}:${pad(m)}:${pad(s)}` : `${pad(m)}:${pad(s)}`;
}

/** "15:17 → 15:40" for a range, else the start. */
export const timecodeLabel = (start, end) => (end != null ? `${formatTimecode(start)} → ${formatTimecode(end)}` : formatTimecode(start));

/** The typed form of a stored row (for editing): "15:17-15:40". */
export const timecodeInput = (start, end) => (end != null ? `${formatTimecode(start)}-${formatTimecode(end)}` : formatTimecode(start));

/** Rows by start, then end (a single time first), then when they were added. */
export function sortTimecodes(rows) {
  return [...rows].sort(
    (a, b) =>
      a.start - b.start ||
      (a.end ?? -1) - (b.end ?? -1) ||
      String(a.createdAt ?? "").localeCompare(String(b.createdAt ?? "")) ||
      idOf(a.id).localeCompare(idOf(b.id))
  );
}

/** The last row THIS person added in a file (↑ in an empty time box), or null. */
export function lastOwnRow(rows, { fileId, authorId }) {
  const mine = rows.filter((r) => idOf(r.file) === idOf(fileId) && idOf(r.author) === idOf(authorId));
  return mine.sort((a, b) => String(b.createdAt ?? "").localeCompare(String(a.createdAt ?? "")))[0] ?? null;
}

// ── Files ─────────────────────────────────────────────────────────────────

export const fileNameKey = (name) => str(name).trim().replace(/\s+/g, " ").toLowerCase();

/**
 * Name (required, unique per task) + label (optional).
 * @param {{ id: string, name: string }[]} existing the task's files
 * @param {string} [selfId] the file being renamed (its own name is fine)
 */
export function readFileInput(input, existing, selfId = "") {
  const errors = {};
  const name = str(input?.name).trim().replace(/\s+/g, " ");
  const label = str(input?.label).trim().replace(/\s+/g, " ");
  if (!name) errors.name = "ใส่ชื่อไฟล์";
  else if (name.length > FILE_NAME_MAX) errors.name = `ไม่เกิน ${FILE_NAME_MAX} ตัวอักษร`;
  else if (existing.some((f) => idOf(f.id) !== idOf(selfId) && fileNameKey(f.name) === fileNameKey(name))) errors.name = "มีไฟล์ชื่อนี้แล้ว";
  if (label.length > FILE_LABEL_MAX) errors.label = `ไม่เกิน ${FILE_LABEL_MAX} ตัวอักษร`;
  return { name, label, errors };
}

/** "A002 · Take 2" / "A001". */
export const fileTitle = (f) => (f?.label ? `${f.name} · ${f.label}` : (f?.name ?? ""));

/** Timecode count per file id. */
export function fileCounts(files, rows) {
  const counts = Object.fromEntries(files.map((f) => [idOf(f.id), 0]));
  for (const r of rows) if (idOf(r.file) in counts) counts[idOf(r.file)] += 1;
  return counts;
}

// ── Extra notes ───────────────────────────────────────────────────────────

/** Notes for a filter: "all", or a file id. */
export const filterNotes = (notes, filter) => (filter === "all" || !filter ? notes : notes.filter((n) => idOf(n.file) === idOf(filter)));

/** Filter tabs: { all: N, [fileId]: n } (files without notes count 0). */
export function noteCounts(files, notes) {
  const counts = { all: notes.length, ...Object.fromEntries(files.map((f) => [idOf(f.id), 0])) };
  for (const n of notes) if (n.file && idOf(n.file) in counts) counts[idOf(n.file)] += 1;
  return counts;
}

/** Oldest first (new notes land next to the composer). */
export const sortNotes = (notes) =>
  [...notes].sort((a, b) => String(a.createdAt ?? "").localeCompare(String(b.createdAt ?? "")) || idOf(a.id).localeCompare(idOf(b.id)));

const NOTE_HTML = {
  allowedTags: ["p", "br", "b", "strong", "i", "em", "u", "ul", "ol", "li", "a"],
  allowedAttributes: { a: ["href", "rel", "target"] },
  allowedSchemes: ["http", "https", "mailto"],
  allowProtocolRelative: false,
  transformTags: {
    a: (tagName, attribs) => ({ tagName, attribs: { href: attribs.href ?? "", rel: "noopener", target: "_blank" } }),
  },
};

/** Stored note HTML: only B / I / U / lists / links (rel=noopener, new tab); "" when it has no text. */
export function sanitizeNoteHtml(html) {
  const clean = sanitizeHtml(str(html).slice(0, NOTE_HTML_MAX * 2), NOTE_HTML).trim();
  const text = sanitizeHtml(clean, { allowedTags: [], allowedAttributes: {} }).trim();
  return text ? clean : "";
}

// ── Brief card ────────────────────────────────────────────────────────────

// Round 62.2: รายการ is a LIST of saved names (models/BriefProgramme.js), stored
// as ids in details.shootBrief.programmes. Old data held ONE string in
// shootBrief.programme: it reads as a one-item list of a new name, and the next
// save stores it in the new shape (and saves the name to the shared list).
export const PROGRAMMES_MAX = 10;

/** Stored รายการ → picker entries: [{ id }] (new shape) or [{ name }] (the legacy single string). */
export function programmeEntries(shootBrief) {
  const b = shootBrief ?? {};
  if (Array.isArray(b.programmes)) return b.programmes.filter(Boolean).map((id) => ({ id: idOf(id) }));
  const legacy = cleanExternalName(b.programme);
  return legacy ? [{ name: legacy }] : [];
}

/**
 * Brief card as shown: รายการ names (ids → `names`: id → name), or — when the
 * list is empty — the project name as the fallback.
 */
export function briefCard(details, projectName = "", names = new Map()) {
  const b = details?.shootBrief ?? {};
  const programmes = programmeEntries(b)
    .map((e) => (e.id ? names.get(e.id) : e.name))
    .filter(Boolean);
  return {
    clipTitle: str(b.clipTitle),
    programmes,
    fallback: str(projectName),
    programmeIsDefault: programmes.length === 0,
  };
}

/** แก้ไข Brief input: { clipTitle, programmes: [{ id } | { name }] } (de-duplicated, order kept). */
export function readBriefInput(input) {
  const errors = {};
  const clipTitle = str(input?.clipTitle).trim();
  if (clipTitle.length > CLIP_TITLE_MAX) errors.clipTitle = `ไม่เกิน ${CLIP_TITLE_MAX} ตัวอักษร`;
  const programmes = [];
  const seen = new Set();
  for (const e of Array.isArray(input?.programmes) ? input.programmes : []) {
    if (e && typeof e === "object" && e.id) {
      const id = str(String(e.id));
      if (!/^[a-f0-9]{24}$/i.test(id)) {
        errors.programmes = "เลือกรายการจากรายชื่อ";
        continue;
      }
      if (seen.has(`id:${id}`)) continue;
      seen.add(`id:${id}`);
      programmes.push({ id });
    } else {
      const name = cleanExternalName(e && typeof e === "object" ? e.name : e);
      if (!name) continue;
      if (name.length > PROGRAMME_MAX) {
        errors.programmes = `ชื่อรายการไม่เกิน ${PROGRAMME_MAX} ตัวอักษร`;
        continue;
      }
      if (seen.has(`name:${externalNameKey(name)}`)) continue;
      seen.add(`name:${externalNameKey(name)}`);
      programmes.push({ name });
    }
  }
  if (programmes.length > PROGRAMMES_MAX) errors.programmes = `ไม่เกิน ${PROGRAMMES_MAX} รายการ`;
  return { clipTitle, programmes, errors };
}

// ── Rights ────────────────────────────────────────────────────────────────

/**
 * Tab rights.
 * @param {{ linked: boolean, fullAccess: boolean, projectOpen: boolean, canEditTask: boolean }} f
 *   linked = viewed from a Clip (always read-only); fullAccess = taskReadAccess "full"
 *   on the Production
 */
export function briefRights({ linked, fullAccess, projectOpen, canEditTask }) {
  const canAdd = !linked && fullAccess && projectOpen;
  return { canAdd, canEditBrief: canAdd && !!canEditTask };
}

/** Edit / delete one item (timecode, note, file): the author, or Manager / superadmin. */
export const canModifyItem = (rights, viewer, authorId) => !!rights?.canAdd && !!viewer && (idOf(authorId) === idOf(viewer.idStr ?? viewer.id) || !!viewer.isAdmin);
