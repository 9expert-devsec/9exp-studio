"use server";

// Task Detail → Brief & Reference (round 61, Production). Every export is a
// public POST endpoint: export ONLY the actions below. Rules: lib/tasks/briefRef.js.
//
// Each action re-reads the viewer and resolves the Production from the task id
// the panel shows (lib/tasks/briefRefStore.js briefSource): a Clip reads its
// Related Production READ-ONLY, so every write refuses it. Writes need full access
// to the Production (project not cancelled); edit / delete need the author (a
// file: its creator) or Manager / superadmin; the Brief card needs the task's edit
// right. Writes return the fresh tab data. Activity: the Brief card edit and a
// file added / deleted only (notes are not logged).

import mongoose from "mongoose";
import { ARCHIVE_READ_ONLY, archivedMessage } from "@/lib/archive/scope";
import { DENIED, WRITE_FORBIDDEN, WRITE_NOT_FOUND, getProjectViewer } from "@/lib/projects/access";
import { logActivity } from "@/lib/tasks/activity";
import {
  canModifyItem,
  fileNameKey,
  parseTimecode,
  programmeEntries,
  readBriefInput,
  readFileInput,
  sanitizeNoteHtml,
  FILES_MAX,
  NOTE_HTML_MAX,
  NOTES_MAX,
  TIMECODE_TEXT_MAX,
  TIMECODES_MAX,
} from "@/lib/tasks/briefRef";
import { briefSource, loadBriefData } from "@/lib/tasks/briefRefStore";
import { programmesById, resolveProgrammes } from "@/lib/tasks/briefProgrammes";
import Task from "@/models/Task";
import TaskBriefFile from "@/models/TaskBriefFile";
import TaskExtraNote from "@/models/TaskExtraNote";
import TaskTimecodeNote from "@/models/TaskTimecodeNote";

const fail = (error, fieldErrors) => ({ ok: false, error, ...(fieldErrors ? { fieldErrors } : {}) });
const str = (v) => (typeof v === "string" ? v : "");
const obj = (v) => (v && typeof v === "object" && !Array.isArray(v) ? v : {});
const SIGNED_OUT = "Your session has expired. Please sign in again.";
const NOT_FOUND = WRITE_NOT_FOUND; // round 76.2
const READ_ONLY = "ดูได้อย่างเดียว — แก้ไขได้ที่งาน Production";
const GONE = "รายการนี้ถูกลบไปแล้ว";
const NOT_YOURS = "แก้ไขหรือลบได้เฉพาะผู้เขียน หรือ Manager";
const CHECK = "กรุณาแก้ช่องที่ไฮไลต์";

/** Viewer + Production scope; `write` requires the add right. */
async function scopeFor(taskId, { write = true } = {}) {
  const viewer = await getProjectViewer();
  if (!viewer) return { error: SIGNED_OUT };
  const src = await briefSource(viewer, str(taskId));
  if (!src) return { error: NOT_FOUND };
  if (write && archivedMessage(src.source, src.project)) return { error: ARCHIVE_READ_ONLY }; // round 97
  if (write && !src.rights.canAdd) return { error: src.linked ? READ_ONLY : WRITE_FORBIDDEN };
  return { viewer, ...src };
}

const done = async (scope) => ({ ok: true, data: await loadBriefData(scope.viewer, scope) });

/** One row of this Production by id (and the viewer may modify it), or { error }. */
async function ownItem(Model, scope, id, authorField = "author") {
  if (!mongoose.isValidObjectId(str(id))) return { error: GONE };
  const doc = await Model.findOne({ _id: id, task: scope.source._id }).lean();
  if (!doc) return { error: GONE };
  if (!canModifyItem(scope.rights, scope.viewer, doc[authorField])) return { error: NOT_YOURS };
  return { doc };
}

/** A file of this Production by id (any author — for adding rows / linking notes), or null. */
async function fileOf(scope, id) {
  if (!id || !mongoose.isValidObjectId(str(id))) return null;
  return TaskBriefFile.findOne({ _id: id, task: scope.source._id }).select("_id").lean();
}

const log = (scope, data) =>
  logActivity({ task: scope.source._id, project: scope.source.project, actor: scope.viewer.id, type: "brief_ref", data });

// ── Read ──────────────────────────────────────────────────────────────────

/** The tab's data (polled every 30 s, 15 s in Shoot Mode). Reading only. */
export async function loadBriefAction(taskId) {
  const scope = await scopeFor(taskId, { write: false });
  if (scope.error) return fail(scope.error);
  return done(scope);
}

// ── Brief card ────────────────────────────────────────────────────────────

export async function saveBriefCardAction(taskId, input) {
  const scope = await scopeFor(taskId);
  if (scope.error) return fail(scope.error);
  if (!scope.rights.canEditBrief) return fail(DENIED.editTask);
  const b = readBriefInput(obj(input));
  if (Object.keys(b.errors).length) return fail(CHECK, b.errors);
  // รายการ (round 62.2): picked ids must be saved names (active, or already on
  // this Brief); new names are saved to the shared list (reused by nameKey).
  const prev = scope.source.details?.shootBrief ?? {};
  const prevEntries = programmeEntries(prev);
  const keptIds = new Set(prevEntries.filter((e) => e.id).map((e) => e.id));
  const pickedIds = b.programmes.filter((e) => e.id).map((e) => e.id);
  const known = await programmesById(pickedIds);
  if (!pickedIds.every((id) => known.has(id) && (known.get(id).active || keptIds.has(id)))) {
    return fail(CHECK, { programmes: "รายการนี้ใช้ไม่ได้แล้ว ลบออกแล้วลองใหม่" });
  }
  const programmes = await resolveProgrammes(b.programmes, scope.viewer.id);
  const sameList = Array.isArray(prev.programmes) && prev.programmes.map(String).join(",") === programmes.map(String).join(",");
  // A legacy single-string Brief is always rewritten in the new shape.
  const changed = (prev.clipTitle ?? "") !== b.clipTitle || !sameList;
  if (changed) {
    await Task.updateOne(
      { _id: scope.source._id, type: "production" },
      { $set: { "details.shootBrief": { clipTitle: b.clipTitle, programmes, savedAt: new Date() }, updatedBy: scope.viewer.id } }
    );
    const names = await programmesById(programmes);
    await log(scope, {
      action: "brief_edited",
      clipTitle: b.clipTitle,
      programmes: programmes.map((id) => names.get(String(id))?.name).filter(Boolean),
    });
    scope.source = await Task.findById(scope.source._id).select("type project title status createdBy details").lean();
  }
  return done(scope);
}

// ── Files ─────────────────────────────────────────────────────────────────

async function fileRows(scope) {
  const files = await TaskBriefFile.find({ task: scope.source._id }).select("name").lean();
  return files.map((f) => ({ id: String(f._id), name: f.name }));
}

const dupName = (err) => err?.code === 11000;

export async function addFileAction(taskId, input) {
  const scope = await scopeFor(taskId);
  if (scope.error) return fail(scope.error);
  const existing = await fileRows(scope);
  if (existing.length >= FILES_MAX) return fail(`เพิ่มได้ไม่เกิน ${FILES_MAX} ไฟล์`);
  const f = readFileInput(obj(input), existing);
  if (Object.keys(f.errors).length) return fail(CHECK, f.errors);
  try {
    await TaskBriefFile.create({
      task: scope.source._id,
      project: scope.source.project,
      name: f.name,
      nameKey: fileNameKey(f.name),
      label: f.label,
      createdBy: scope.viewer.id,
    });
  } catch (err) {
    if (dupName(err)) return fail(CHECK, { name: "มีไฟล์ชื่อนี้แล้ว" });
    throw err;
  }
  await log(scope, { action: "file_added", name: f.name, label: f.label });
  return done(scope);
}

/** Rename / relabel (no Activity entry). */
export async function updateFileAction(taskId, fileId, input) {
  const scope = await scopeFor(taskId);
  if (scope.error) return fail(scope.error);
  const item = await ownItem(TaskBriefFile, scope, fileId, "createdBy");
  if (item.error) return fail(item.error);
  const f = readFileInput(obj(input), await fileRows(scope), String(item.doc._id));
  if (Object.keys(f.errors).length) return fail(CHECK, f.errors);
  try {
    await TaskBriefFile.updateOne({ _id: item.doc._id }, { $set: { name: f.name, nameKey: fileNameKey(f.name), label: f.label } });
  } catch (err) {
    if (dupName(err)) return fail(CHECK, { name: "มีไฟล์ชื่อนี้แล้ว" });
    throw err;
  }
  return done(scope);
}

/** Delete a file: its timecodes go with it; extra notes linked to it become unlinked. */
export async function deleteFileAction(taskId, fileId) {
  const scope = await scopeFor(taskId);
  if (scope.error) return fail(scope.error);
  const item = await ownItem(TaskBriefFile, scope, fileId, "createdBy");
  if (item.error) return fail(item.error);
  const id = item.doc._id;
  const [, rows] = await Promise.all([
    TaskBriefFile.deleteOne({ _id: id }),
    TaskTimecodeNote.deleteMany({ task: scope.source._id, file: id }),
    TaskExtraNote.updateMany({ task: scope.source._id, file: id }, { $set: { file: null } }),
  ]);
  await log(scope, { action: "file_deleted", name: item.doc.name, label: item.doc.label ?? "", timecodes: rows.deletedCount ?? 0 });
  return done(scope);
}

// ── Timecodes ─────────────────────────────────────────────────────────────

function readTimecode(input) {
  const errors = {};
  const tc = parseTimecode(input.time);
  if (tc.error) errors.time = tc.error;
  const text = str(input.text).replace(/\s+/g, " ").trim();
  if (!text) errors.text = "ใส่รายการ / สิ่งที่เกิดขึ้น";
  else if (text.length > TIMECODE_TEXT_MAX) errors.text = `ไม่เกิน ${TIMECODE_TEXT_MAX} ตัวอักษร`;
  return { start: tc.start, end: tc.end, text, errors };
}

export async function addTimecodeAction(taskId, fileId, input) {
  const scope = await scopeFor(taskId);
  if (scope.error) return fail(scope.error);
  const file = await fileOf(scope, fileId);
  if (!file) return fail("ไฟล์นี้ถูกลบไปแล้ว");
  const t = readTimecode(obj(input));
  if (Object.keys(t.errors).length) return fail(CHECK, t.errors);
  if ((await TaskTimecodeNote.countDocuments({ task: scope.source._id })) >= TIMECODES_MAX) return fail(`จดได้ไม่เกิน ${TIMECODES_MAX} แถว`);
  await TaskTimecodeNote.create({
    task: scope.source._id,
    project: scope.source.project,
    file: file._id,
    start: t.start,
    end: t.end,
    text: t.text,
    author: scope.viewer.id,
  });
  return done(scope);
}

export async function updateTimecodeAction(taskId, id, input) {
  const scope = await scopeFor(taskId);
  if (scope.error) return fail(scope.error);
  const item = await ownItem(TaskTimecodeNote, scope, id);
  if (item.error) return fail(item.error);
  const t = readTimecode(obj(input));
  if (Object.keys(t.errors).length) return fail(CHECK, t.errors);
  const same = item.doc.start === t.start && (item.doc.end ?? null) === t.end && item.doc.text === t.text;
  if (!same) await TaskTimecodeNote.updateOne({ _id: item.doc._id }, { $set: { start: t.start, end: t.end, text: t.text, editedAt: new Date() } });
  return done(scope);
}

export async function deleteTimecodeAction(taskId, id) {
  const scope = await scopeFor(taskId);
  if (scope.error) return fail(scope.error);
  const item = await ownItem(TaskTimecodeNote, scope, id);
  if (item.error) return fail(item.error);
  await TaskTimecodeNote.deleteOne({ _id: item.doc._id });
  return done(scope);
}

// ── Extra notes ───────────────────────────────────────────────────────────

async function readNote(scope, input) {
  const errors = {};
  const raw = str(input.html);
  const html = sanitizeNoteHtml(raw);
  if (!html) errors.html = "เขียนโน้ตก่อนส่ง";
  else if (html.length > NOTE_HTML_MAX) errors.html = "โน้ตยาวเกินไป";
  let file = null;
  if (input.file) {
    file = await fileOf(scope, input.file);
    if (!file) errors.file = "ไฟล์นี้ถูกลบไปแล้ว";
  }
  return { html, file: file?._id ?? null, errors };
}

export async function addNoteAction(taskId, input) {
  const scope = await scopeFor(taskId);
  if (scope.error) return fail(scope.error);
  const n = await readNote(scope, obj(input));
  if (Object.keys(n.errors).length) return fail(Object.values(n.errors)[0], n.errors);
  if ((await TaskExtraNote.countDocuments({ task: scope.source._id })) >= NOTES_MAX) return fail(`โน้ตได้ไม่เกิน ${NOTES_MAX} รายการ`);
  await TaskExtraNote.create({ task: scope.source._id, project: scope.source.project, file: n.file, html: n.html, author: scope.viewer.id });
  return done(scope);
}

export async function updateNoteAction(taskId, id, input) {
  const scope = await scopeFor(taskId);
  if (scope.error) return fail(scope.error);
  const item = await ownItem(TaskExtraNote, scope, id);
  if (item.error) return fail(item.error);
  const n = await readNote(scope, obj(input));
  if (Object.keys(n.errors).length) return fail(Object.values(n.errors)[0], n.errors);
  const same = item.doc.html === n.html && String(item.doc.file ?? "") === String(n.file ?? "");
  if (!same) await TaskExtraNote.updateOne({ _id: item.doc._id }, { $set: { html: n.html, file: n.file, editedAt: new Date() } });
  return done(scope);
}

export async function deleteNoteAction(taskId, id) {
  const scope = await scopeFor(taskId);
  if (scope.error) return fail(scope.error);
  const item = await ownItem(TaskExtraNote, scope, id);
  if (item.error) return fail(item.error);
  await TaskExtraNote.deleteOne({ _id: item.doc._id });
  return done(scope);
}
