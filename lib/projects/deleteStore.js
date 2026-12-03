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
import dbConnect from "@/lib/db";
import { cascadeOps } from "@/lib/projects/deleteRules";
import { afterCascade, assetDependents, runCascade } from "@/lib/tasks/deleteStore";
import Content from "@/models/Content";
import Task from "@/models/Task";
import TaskActivity from "@/models/TaskActivity";
import TaskComment from "@/models/TaskComment";
import TaskReview from "@/models/TaskReview";
import TaskWorkEntry from "@/models/TaskWorkEntry";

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

/**
 * Delete the project and everything in it (round 73; round 74: through the shared
 * cascade engine lib/tasks/deleteStore.js — the same per-task steps as deleting one
 * task). @returns {{ ok: true, mode: "transaction" | "ordered", counts }}
 * @param {{ viewer: object, project: object }} a  project as read by findViewableProject
 */
export async function deleteProjectCascade({ viewer, project }) {
  await dbConnect();
  const tasks = await Task.find({ project: project._id }).select("_id details.photos").lean();
  const taskIds = tasks.map((t) => t._id);
  const counts = await projectDeleteSummary(project._id);
  const dependents = await assetDependents(taskIds);
  const mode = await runCascade(cascadeOps({ projectId: project._id, taskIds }), {
    action: "project.delete",
    actor: viewer.id,
    actorName: viewer.user?.name ?? "",
    actorRole: viewer.user?.role ?? "",
    target: { kind: "project", id: String(project._id), name: project.name },
    data: { ...counts, cleanedDependents: dependents.length },
  });
  await afterCascade({ tasks, dependents, goneIds: taskIds });
  return { ok: true, mode, counts };
}
