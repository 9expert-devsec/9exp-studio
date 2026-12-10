// Folder ID counters — DB side. Server only. Pure format/month rules live in
// lib/tasks/folderId.js.

import "server-only";
import { ARCHIVE_READ_ONLY, isArchived } from "@/lib/archive/scope";
import dbConnect from "@/lib/db";
import { formatTaskDateTime } from "@/lib/projects/format";
import { logActivity } from "@/lib/tasks/activity";
import {
  bangkokYYMM,
  checkFolderIdEdit,
  folderCounterKey,
  folderIdPattern,
  folderSuffixForType,
  formatFolderId,
  isYYMM,
  issuingFolderKinds,
  parseFolderId,
} from "@/lib/tasks/folderId";
import FolderCounter from "@/models/FolderCounter";
import Project from "@/models/Project";
import Task from "@/models/Task";
import TaskFolder from "@/models/TaskFolder";
import User from "@/models/User";

export const NEXT_NUMBER_MAX = 99999;

/**
 * Issue the next Folder ID for a task of `type` created at `now` (Bangkok month),
 * or null when the type issues none. Atomic $inc; if the task insert later fails,
 * that number is simply skipped (never reused).
 * Round 84 — safety: if the number reached is already in use (a live task, or a
 * folder record — after a manual rename or a hand-set "next number"), it moves on
 * to the first free number instead of creating a duplicate.
 */
export async function issueFolderId(type, now = new Date()) {
  const suffix = folderSuffixForType(type);
  if (!suffix) return null;
  await dbConnect();
  const yymm = bangkokYYMM(now);
  for (let tries = 0; tries < 200; tries++) {
    const counter = await FolderCounter.findOneAndUpdate(
      { key: folderCounterKey(yymm, suffix) },
      { $inc: { seq: 1 } },
      { upsert: true, returnDocument: "after", setDefaultsOnInsert: false }
    ).lean();
    const id = formatFolderId(yymm, counter.seq, suffix);
    const [usedByTask, folderExists] = await Promise.all([Task.exists({ folderId: id }), TaskFolder.exists({ folderId: id })]);
    if (!usedByTask && !folderExists) return id;
  }
  throw new Error(`No free Folder ID for ${yymm}-${suffix}`);
}

/**
 * "New Folder" (round 36): issue the next Folder ID for `type` AND create its
 * TaskFolder (project + the shared name/location). Returns the folderId, or null
 * when the type has no folders. The caller links the task; if that insert fails
 * it calls discardFolder() (the number itself is skipped, never reused).
 */
export async function createTaskFolder(type, { project, name = "", location = "", createdBy = null }, now = new Date()) {
  const folderId = await issueFolderId(type, now);
  if (!folderId) return null;
  await TaskFolder.create({ folderId, suffix: parseFolderId(folderId).suffix, project, name, location, createdBy });
  return folderId;
}

/** Remove a folder created for a task that then failed to insert (best effort). */
export async function discardFolder(folderId) {
  if (!folderId) return;
  try {
    await TaskFolder.deleteOne({ folderId });
  } catch {
    /* an empty folder left behind is harmless */
  }
}

// ── Round 84: Team Management → Folder ID ─────────────────────────────────

/** "Folder ID นี้มีงานใช้อยู่แล้ว: <title> (<project>)" for an ID a live task uses, else null. */
async function usedByMessage(folderId) {
  const t = await Task.findOne({ folderId }).select("title project").lean();
  if (!t) return null;
  const p = t.project ? await Project.findById(t.project).select("name").lean() : null;
  return `Folder ID นี้มีงานใช้อยู่แล้ว: ${t.title} (${p?.name ?? "ไม่สังกัดโปรเจกต์"})`;
}

/** Months for the picker: the current Bangkok month and the 23 before it, newest first. */
export function folderMonths(now = new Date()) {
  const cur = bangkokYYMM(now);
  let y = 2000 + Number(cur.slice(0, 2));
  let m = Number(cur.slice(2, 4));
  const out = [];
  for (let i = 0; i < 24; i++) {
    out.push(`${String(y % 100).padStart(2, "0")}${String(m).padStart(2, "0")}`);
    m -= 1;
    if (m === 0) {
      m = 12;
      y -= 1;
    }
  }
  return out;
}

/**
 * One month + suffix for the Folder ID tab: the next-number box and one row per
 * NUMBER from 001 up to max(highest used, next − 1) — gaps included.
 *   status "used" = at least one live task carries it; "free" = none (its task was
 *   deleted, a hand-made gap, or only an empty folder record is left).
 */
export async function loadFolderMonth(yymm, suffix) {
  await dbConnect();
  const re = folderIdPattern(yymm, suffix);
  const [tasks, folders, counter] = await Promise.all([
    Task.find({ folderId: re }).select("title type folderId project archive").lean(),
    TaskFolder.find({ folderId: re }).select("folderId project createdBy createdAt").lean(),
    FolderCounter.findOne({ key: folderCounterKey(yymm, suffix) }).select("seq").lean(),
  ]);
  const seqOf = (id) => Number(re.exec(id)?.[1] ?? 0);
  const projectIds = [...new Set([...tasks, ...folders].map((d) => String(d.project ?? "")).filter(Boolean))];
  const userIds = [...new Set(folders.map((f) => String(f.createdBy ?? "")).filter(Boolean))];
  const [projects, users] = await Promise.all([
    projectIds.length ? Project.find({ _id: { $in: projectIds } }).select("name").lean() : [],
    userIds.length ? User.find({ _id: { $in: userIds } }).select("name").lean() : [],
  ]);
  const projectName = new Map(projects.map((p) => [String(p._id), p.name]));
  const userName = new Map(users.map((u) => [String(u._id), u.name]));
  const last = Math.max(counter?.seq ?? 0, 0);
  const highest = [...tasks, ...folders].reduce((max, d) => Math.max(max, seqOf(d.folderId)), 0);
  const top = Math.max(highest, last);
  const rows = [];
  for (let n = 1; n <= top; n++) {
    const id = formatFolderId(yymm, n, suffix);
    const using = tasks.filter((t) => t.folderId === id);
    const folder = folders.find((f) => f.folderId === id);
    const project = using[0]?.project ?? folder?.project ?? null;
    rows.push({
      id,
      number: n,
      status: using.length ? "used" : "free",
      // Round 97: an archive ID counts as issued (never handed out again) and is read-only.
      archive: using.some(isArchived),
      project: project ? (projectName.get(String(project)) ?? "—") : using.length ? "ไม่สังกัดโปรเจกต์" : null,
      tasks: using.map((t) => ({ id: String(t._id), title: t.title, href: `/all-tasks?task=${t._id}` })),
      issuedBy: folder?.createdBy ? (userName.get(String(folder.createdBy)) ?? null) : null,
      issuedAt: folder?.createdAt ? formatTaskDateTime(folder.createdAt) : null,
    });
  }
  return {
    yymm,
    suffix,
    lastNumber: last,
    lastId: last > 0 ? formatFolderId(yymm, last, suffix) : null,
    highestIssued: highest,
    nextNumber: last + 1,
    nextId: formatFolderId(yymm, last + 1, suffix),
    rows,
  };
}

/**
 * Set the NEXT number for a month + suffix (seq = next − 1). Round 84: blocked only
 * when that ID is in use by a live task (the admin may re-use a freed number).
 * Caller authorizes (Manager / superadmin) first.
 * @returns {Promise<{ ok: true, nextId: string } | { ok: false, error: string }>}
 */
export async function setNextFolderNumber(suffix, next, yymm = bangkokYYMM()) {
  if (!issuingFolderKinds().some((k) => k.suffix === suffix)) return { ok: false, error: "Unknown folder type." };
  if (!isYYMM(yymm)) return { ok: false, error: "เดือนไม่ถูกต้อง" };
  if (!Number.isInteger(next) || next < 1 || next > NEXT_NUMBER_MAX) {
    return { ok: false, error: `ใส่จำนวนเต็มตั้งแต่ 1 ถึง ${NEXT_NUMBER_MAX}` };
  }
  await dbConnect();
  const id = formatFolderId(yymm, next, suffix);
  const used = await usedByMessage(id);
  if (used) return { ok: false, error: used };
  await FolderCounter.updateOne({ key: folderCounterKey(yymm, suffix) }, { $set: { seq: next - 1 } }, { upsert: true });
  return { ok: true, nextId: id };
}

/**
 * Rename a Folder ID for EVERY task that shares it (+ its folder record), with one
 * Activity entry per task ("เปลี่ยน Folder ID จาก A เป็น B"). File Location and the
 * counter are untouched. The new ID must have the same suffix and must not be used
 * by any live task; an EMPTY folder record left under it (no task) is removed first.
 * @returns {Promise<{ ok: true, count: number, from: string, to: string } | { ok: false, error: string }>}
 */
export async function renameFolderId(from, raw, actorId) {
  const check = checkFolderIdEdit(from, raw);
  if (check.error) return { ok: false, error: check.error };
  if (check.same) return { ok: true, count: 0, from, to: from };
  const to = check.value;
  await dbConnect();
  const tasks = await Task.find({ folderId: from }).select("project archive").lean();
  if (!tasks.length) return { ok: false, error: "ไม่มีงานที่ใช้ Folder ID นี้แล้ว — รีเฟรชแล้วลองใหม่" };
  // Round 97: an archive Folder ID is read-only (it stays issued, never renamed).
  if (tasks.some(isArchived)) return { ok: false, error: ARCHIVE_READ_ONLY };
  const used = await usedByMessage(to);
  if (used) return { ok: false, error: used };
  // TaskFolder.folderId is immutable in the schema: rename through the collection.
  await TaskFolder.collection.deleteOne({ folderId: to });
  await TaskFolder.collection.updateOne({ folderId: from }, { $set: { folderId: to, updatedAt: new Date() } });
  await Task.updateMany({ folderId: from }, { $set: { folderId: to, updatedBy: actorId } });
  await logActivity(tasks.map((t) => ({ task: t._id, project: t.project ?? null, actor: actorId, type: "folder_changed", data: { from, to } })));
  return { ok: true, count: tasks.length, from, to };
}
