// Delete — DB side (round 74). Server only. THE cascade engine shared by deleting
// one task (deleteTaskCascade below) and deleting a project
// (lib/projects/deleteStore.js); the operation lists are pure
// (lib/tasks/deleteRules.js, lib/projects/deleteRules.js).
//
// runCascade: ONE MongoDB transaction for every delete / clean AND the AuditLog
// record (Atlas = replica set). If the deployment can't run transactions (code 20 /
// "Transaction numbers are only allowed…"), the same operations run in order — the
// deleted thing LAST, the audit right after — so a failure part-way can be retried.
// afterCascade (best effort, never fails the delete): Cloudinary photos, and the
// รอชิ้นงาน re-check of Articles / Posts that lost a Related Asset.

import "server-only";
import mongoose from "mongoose";
import { deleteTaskPhoto } from "@/lib/cloudinary";
import dbConnect from "@/lib/db";
import { recomputeRollups } from "@/lib/projects/progress";
import { ensureSeq, taskSeqFor } from "@/lib/projects/sequence";
import { recheckAssetTask } from "@/lib/tasks/assetFlowStore";
import { photoIdsOf, taskDeleteOps } from "@/lib/tasks/deleteRules";
import AuditLog from "@/models/AuditLog";
import Notification from "@/models/Notification";
import Content from "@/models/Content";
import Project from "@/models/Project";
import ProjectPin from "@/models/ProjectPin";
import Task from "@/models/Task";
import TaskActivity from "@/models/TaskActivity";
import TaskBriefFile from "@/models/TaskBriefFile";
import TaskComment from "@/models/TaskComment";
import TaskExtraNote from "@/models/TaskExtraNote";
import TaskFolder from "@/models/TaskFolder";
import TaskReview from "@/models/TaskReview";
import TaskTimecodeNote from "@/models/TaskTimecodeNote";
import TaskWorkEntry from "@/models/TaskWorkEntry";
import YoutubeVideo from "@/models/YoutubeVideo";

const MODELS = { Project, Content, Task, ProjectPin, TaskActivity, TaskBriefFile, TaskComment, TaskExtraNote, TaskFolder, TaskReview, TaskTimecodeNote, TaskWorkEntry, YoutubeVideo, Notification };

const noTransactions = (err) => err?.code === 20 || /Transaction numbers are only allowed|replica set/i.test(String(err?.message ?? ""));

async function runOp(op, session) {
  const M = MODELS[op.model];
  const opts = session ? { session } : {};
  if (op.op === "updateMany") return M.updateMany(op.filter, op.update, opts);
  if (op.op === "deleteOne") return M.deleteOne(op.filter, opts);
  return M.deleteMany(op.filter, opts);
}

/** Run an operation list + write the audit record. @returns {Promise<"transaction" | "ordered">} */
export async function runCascade(ops, audit) {
  await dbConnect();
  const session = await mongoose.startSession();
  try {
    await session.withTransaction(async () => {
      for (const op of ops) await runOp(op, session);
      await AuditLog.create([audit], { session });
    });
    return "transaction";
  } catch (err) {
    if (!noTransactions(err)) throw err;
    for (const op of ops) await runOp(op, null);
    await AuditLog.create({ ...audit, data: { ...audit.data, mode: "ordered" } });
    return "ordered";
  } finally {
    await session.endSession();
  }
}

/** Articles / Posts OUTSIDE `taskIds` whose Related Assets list one of them (to re-check after). */
export async function assetDependents(taskIds) {
  if (!taskIds.length) return [];
  return Task.find({ _id: { $nin: taskIds }, type: { $in: ["article", "post"] }, "details.relatedAssets": { $in: taskIds } })
    .select("_id project content type status details.relatedAssets")
    .lean();
}

/** After the commit: Cloudinary photos + the รอชิ้นงาน re-check of the dependents (best effort). */
export async function afterCascade({ tasks, dependents, goneIds }) {
  await Promise.all(photoIdsOf(tasks).map((pid) => deleteTaskPhoto(pid).catch(() => false)));
  const gone = new Set(goneIds.map(String));
  for (const d of dependents) {
    const relatedAssets = (d.details?.relatedAssets ?? []).filter((x) => !gone.has(String(x)));
    await recheckAssetTask({ ...d, details: { ...d.details, relatedAssets } });
  }
}

// ─── one task ────────────────────────────────────────────────────────────────
/** Other tasks that point at this one (Related Assets / Related Production) — they lose the reference. */
async function referencingTasks(taskId) {
  const rows = await Task.find({ _id: { $ne: taskId }, $or: [{ "details.relatedAssets": taskId }, { "details.relatedProductionId": taskId }] })
    .select("title type project")
    .lean();
  const projects = await Project.find({ _id: { $in: rows.map((r) => r.project).filter(Boolean) } }).select("name").lean();
  const names = new Map(projects.map((p) => [String(p._id), p.name]));
  return rows.map((r) => ({ id: String(r._id), title: r.title, type: r.type, where: r.project ? names.get(String(r.project)) ?? "—" : "งานเดี่ยว" }));
}

/** Counts + references for the confirm dialog (and the audit record). */
export async function taskDeleteSummary(task) {
  await dbConnect();
  const [workEntries, reviews, comments, refs] = await Promise.all([
    TaskWorkEntry.countDocuments({ task: task._id }),
    TaskReview.countDocuments({ task: task._id }),
    TaskComment.countDocuments({ task: task._id }),
    referencingTasks(task._id),
  ]);
  return { workEntries, reviews, comments, photos: photoIdsOf([task]).length, refs };
}

/**
 * Delete one task (project or standalone). The caller checked canDeleteTask.
 * @param {{ viewer: object, task: object, project: object, content: object }} a  as found by the task actions' scope
 */
export async function deleteTaskCascade({ viewer, task, project, content }) {
  await dbConnect();
  // The task number is never handed out again (the counter is recorded first).
  await ensureSeq(...taskSeqFor(content?._id ?? null));
  const summary = await taskDeleteSummary(task);
  const orphanFolderIds = task.folderId && !(await Task.exists({ _id: { $ne: task._id }, folderId: task.folderId })) ? [task.folderId] : [];
  const dependents = await assetDependents([task._id]);
  const ops = taskDeleteOps({ taskId: task._id, orphanFolderIds });
  const mode = await runCascade(ops, {
    action: "task.delete",
    actor: viewer.id,
    actorName: viewer.user?.name ?? "",
    actorRole: viewer.user?.role ?? "",
    target: { kind: "task", id: String(task._id), name: task.title },
    data: {
      type: task.type,
      project: project?._id ? project.name : "งานเดี่ยว",
      content: content?._id ? content.name : null,
      workEntries: summary.workEntries,
      reviews: summary.reviews,
      photos: summary.photos,
      cleanedRefs: summary.refs.length,
    },
  });
  await afterCascade({ tasks: [task], dependents, goneIds: [task._id] });
  // The parent content's / project's progress (a standalone task has none).
  if (project?._id) await recomputeRollups({ projectId: project._id, contentId: content?._id ?? null });
  return { ok: true, mode };
}
