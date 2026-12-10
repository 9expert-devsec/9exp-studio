// Production "Brief & Reference" (round 61) — DB side. Server only. Rules:
// lib/tasks/briefRef.js; writes: app/(app)/projects/brief-actions.js.

import "server-only";
import { isArchived } from "@/lib/archive/scope";
import { canEditTask, taskReadAccess } from "@/lib/projects/access";
import { formatThaiDayTime } from "@/lib/projects/format";
import { allPresenters, personKey } from "@/lib/tasks/production";
import { peopleNames } from "@/lib/tasks/externalPeople";
import { briefCard, briefRights, canModifyItem, fileCounts, noteCounts, programmeEntries, sortNotes, sortTimecodes, NOTES_MAX, TIMECODES_MAX } from "@/lib/tasks/briefRef";
import { programmeOptions, programmesById } from "@/lib/tasks/briefProgrammes";
import Task from "@/models/Task";
import TaskBriefFile from "@/models/TaskBriefFile";
import TaskExtraNote from "@/models/TaskExtraNote";
import TaskTimecodeNote from "@/models/TaskTimecodeNote";
import User from "@/models/User";

const idOf = (v) => (v ? String(v) : "");
const SOURCE_FIELDS = "type project title status createdBy details archive";

const hhmm = new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZone: "Asia/Bangkok" });

/**
 * The Production whose Brief & Reference a viewer sees from `taskId`, with the
 * rights: the Production itself (full access → may write), or — from a Clip —
 * its Related Production in the SAME project (read-only). null = no tab / no access.
 * @returns {Promise<null | { source: object, project: object, linked: boolean, rights: object }>}
 */
export async function briefSource(viewer, taskId) {
  if (!viewer || !/^[a-f0-9]{24}$/i.test(String(taskId ?? ""))) return null;
  const task = await Task.findById(taskId).select(SOURCE_FIELDS).lean();
  if (!task || !["production", "clip"].includes(task.type)) return null;
  const access = await taskReadAccess(viewer, task);
  if (access.mode === "none") return null;
  let source = task;
  const linked = task.type === "clip";
  if (linked) {
    const pid = task.details?.relatedProductionId;
    if (!pid) return null;
    source = await Task.findOne({ _id: pid, project: task.project, type: "production" }).select(SOURCE_FIELDS).lean();
    if (!source) return null;
  }
  const project = access.project;
  const rights = briefRights({
    linked,
    // Round 97: an archive task / project is read-only (no add / edit / delete rows).
    fullAccess: access.mode === "full" && !isArchived(task) && !isArchived(project),
    projectOpen: project.status !== "cancelled",
    canEditTask: !linked && canEditTask(viewer, project, source),
  });
  return { source, project, linked, rights };
}

/** Everything the tab shows, for briefSource()'s result. */
export async function loadBriefData(viewer, { source, project, linked, rights }) {
  const [files, rows, notes] = await Promise.all([
    TaskBriefFile.find({ task: source._id }).sort({ createdAt: 1, _id: 1 }).lean(),
    TaskTimecodeNote.find({ task: source._id }).sort({ start: 1 }).limit(TIMECODES_MAX).lean(),
    TaskExtraNote.find({ task: source._id }).sort({ createdAt: 1, _id: 1 }).limit(NOTES_MAX).lean(),
  ]);
  const d = source.details ?? {};
  const authorIds = [...new Set([...rows.map((r) => idOf(r.author)), ...notes.map((n) => idOf(n.author))])];
  const peopleKeys = [...(d.videographers ?? []).map((id) => `user:${idOf(id)}`), ...allPresenters(d).filter((p) => p?.id).map(personKey)];
  const [users, names] = await Promise.all([
    authorIds.length ? User.find({ _id: { $in: authorIds } }).select("name avatar.url").lean() : [],
    peopleKeys.length ? peopleNames(peopleKeys) : new Map(),
  ]);
  const byId = new Map(users.map((u) => [idOf(u._id), u]));
  const nameOf = (id) => byId.get(idOf(id))?.name ?? "Unknown account";

  // บันทึกอัตโนมัติ HH:mm — the latest save of anything in this tab.
  const stamps = [d.shootBrief?.savedAt, ...files.map((f) => f.updatedAt), ...rows.map((r) => r.updatedAt), ...notes.map((n) => n.updatedAt)]
    .filter(Boolean)
    .map((v) => new Date(v).getTime());
  const savedAt = stamps.length ? Math.max(...stamps) : null;

  const fileList = files.map((f) => ({
    id: idOf(f._id),
    name: f.name,
    label: f.label ?? "",
    canModify: canModifyItem(rights, viewer, f.createdBy),
  }));
  const timecodes = sortTimecodes(
    rows.map((r) => ({
      id: idOf(r._id),
      file: idOf(r.file),
      start: r.start,
      end: r.end ?? null,
      text: r.text,
      author: idOf(r.author),
      authorName: nameOf(r.author),
      createdAt: new Date(r.createdAt).toISOString(),
      canModify: canModifyItem(rights, viewer, r.author),
    }))
  );
  const noteList = sortNotes(
    notes.map((n) => ({
      id: idOf(n._id),
      file: n.file ? idOf(n.file) : null,
      html: n.html,
      author: idOf(n.author),
      authorName: nameOf(n.author),
      avatarUrl: byId.get(idOf(n.author))?.avatar?.url ?? null,
      createdAt: new Date(n.createdAt).toISOString(),
      atLabel: formatThaiDayTime(n.createdAt),
      edited: !!n.editedAt,
      canModify: canModifyItem(rights, viewer, n.author),
    }))
  );
  // รายการ (round 62.2): saved names by id; a legacy single string reads as one new name.
  const entries = programmeEntries(d.shootBrief);
  const storedIds = entries.filter((e) => e.id).map((e) => e.id);
  const [saved, options] = await Promise.all([programmesById(storedIds), rights.canEditBrief ? programmeOptions(storedIds) : null]);
  const card = {
    ...briefCard(d, project.name, new Map([...saved].map(([id, p]) => [id, p.name]))),
    // แก้ไข Brief picker: the stored entries (MultiPersonPicker's external shape) + saved names.
    entries: entries.filter((e) => !e.id || saved.has(e.id)).map((e) => (e.id ? { kind: "external", id: e.id } : { kind: "external", name: e.name })),
    options,
  };
  return {
    sourceId: idOf(source._id),
    linked,
    rights,
    viewerId: viewer.idStr,
    title: source.title,
    brief: card,
    // Shoot Mode sub-line: รายการ · Videographer(s) · ผู้ดำเนินรายการ (หลัก).
    people: {
      videographers: (d.videographers ?? []).map((id) => names.get(`user:${idOf(id)}`)).filter(Boolean),
      presenters: (d.presenters ?? []).filter((p) => p?.id).map((p) => names.get(personKey(p))).filter(Boolean),
    },
    savedLabel: savedAt ? hhmm.format(new Date(savedAt)) : null,
    files: fileList,
    fileCounts: fileCounts(fileList, timecodes),
    timecodes,
    notes: noteList,
    noteCounts: noteCounts(fileList, noteList),
  };
}

/** Delete every file / timecode / note of these tasks (task / content delete); never throws. */
export async function deleteBriefData(taskIds) {
  if (!taskIds.length) return;
  try {
    await Promise.all([
      TaskBriefFile.deleteMany({ task: { $in: taskIds } }),
      TaskTimecodeNote.deleteMany({ task: { $in: taskIds } }),
      TaskExtraNote.deleteMany({ task: { $in: taskIds } }),
    ]);
  } catch (err) {
    console.error(`[brief] delete failed: ${err?.message ?? "unknown error"}`);
  }
}
