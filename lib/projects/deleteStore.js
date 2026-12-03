// Delete project — DB side (round 73). Server only. Rules + the ordered cascade:
// lib/projects/deleteRules.js. Callers check canDeleteProject + the typed name first.
//
// Execution: ONE MongoDB transaction (Atlas = replica set) for every delete / clean
// AND the audit record — all or nothing. If the deployment can't run transactions
// (standalone mongod: error code 20 / "Transaction numbers are only allowed…"),
// the same operations run in order, project LAST and the audit right after it, so
// a failure part-way leaves the project in place and the delete can simply be
// retried (each step is idempotent).
// After the commit (best effort, never fails the delete): Cloudinary photos of the
// deleted Graphic tasks, and the รอชิ้นงาน re-check of Articles / Posts outside the
// project whose Related Assets lost a task.

import "server-only";
import mongoose from "mongoose";
import { deleteTaskPhoto } from "@/lib/cloudinary";
import dbConnect from "@/lib/db";
import { cascadeOps, photoIdsOf } from "@/lib/projects/deleteRules";
import { recheckAssetTask } from "@/lib/tasks/assetFlowStore";
import AuditLog from "@/models/AuditLog";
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

const MODELS = { Project, Content, Task, ProjectPin, TaskActivity, TaskBriefFile, TaskComment, TaskExtraNote, TaskFolder, TaskReview, TaskTimecodeNote, TaskWorkEntry, YoutubeVideo };

/** Counts for the confirm dialog and the audit record. */
export async function projectDeleteSummary(projectId) {
  await dbConnect();
  const taskIds = (await Task.find({ project: projectId }).select("_id").lean()).map((t) => t._id);
  const [contents, workEntries, reviews, comments, activity] = await Promise.all([
    Content.countDocuments({ project: projectId }),
    TaskWorkEntry.countDocuments({ task: { $in: taskIds } }),
    TaskReview.countDocuments({ task: { $in: taskIds } }),
    TaskComment.countDocuments({ task: { $in: taskIds } }),
    TaskActivity.countDocuments({ task: { $in: taskIds } }),
  ]);
  return { contents, tasks: taskIds.length, workEntries, reviews, comments, activity };
}

const noTransactions = (err) => err?.code === 20 || /Transaction numbers are only allowed|replica set/i.test(String(err?.message ?? ""));

async function run(op, session) {
  const M = MODELS[op.model];
  const opts = session ? { session } : {};
  if (op.op === "updateMany") return M.updateMany(op.filter, op.update, opts);
  if (op.op === "deleteOne") return M.deleteOne(op.filter, opts);
  return M.deleteMany(op.filter, opts);
}

/**
 * Delete the project and everything in it. @returns {{ ok: true, mode: "transaction" | "ordered", counts }}
 * @param {{ viewer: object, project: object }} a  project as read by findViewableProject
 */
export async function deleteProjectCascade({ viewer, project }) {
  await dbConnect();
  const tasks = await Task.find({ project: project._id }).select("_id details.photos").lean();
  const taskIds = tasks.map((t) => t._id);
  const counts = await projectDeleteSummary(project._id);
  // Articles / Posts OUTSIDE the project that list one of these tasks (re-checked after).
  const dependents = taskIds.length
    ? await Task.find({ _id: { $nin: taskIds }, type: { $in: ["article", "post"] }, "details.relatedAssets": { $in: taskIds } })
        .select("_id project content type status details.relatedAssets")
        .lean()
    : [];
  const ops = cascadeOps({ projectId: project._id, taskIds });
  const audit = {
    action: "project.delete",
    actor: viewer.id,
    actorName: viewer.user?.name ?? "",
    actorRole: viewer.user?.role ?? "",
    target: { kind: "project", id: String(project._id), name: project.name },
    data: { ...counts, cleanedDependents: dependents.length },
  };

  let mode = "transaction";
  const session = await mongoose.startSession();
  try {
    await session.withTransaction(async () => {
      for (const op of ops) await run(op, session);
      await AuditLog.create([audit], { session });
    });
  } catch (err) {
    if (!noTransactions(err)) throw err;
    mode = "ordered";
    for (const op of ops) await run(op, null);
    await AuditLog.create({ ...audit, data: { ...audit.data, mode } });
  } finally {
    await session.endSession();
  }

  // After the commit — best effort.
  await Promise.all(photoIdsOf(tasks).map((pid) => deleteTaskPhoto(pid).catch(() => false)));
  const gone = new Set(taskIds.map(String));
  for (const d of dependents) {
    const relatedAssets = (d.details?.relatedAssets ?? []).filter((x) => !gone.has(String(x)));
    await recheckAssetTask({ ...d, details: { ...d.details, relatedAssets } });
  }
  return { ok: true, mode, counts };
}
