// Delete a task (round 74) — pure rules, the ONE task-level cascade. The project
// delete (lib/projects/deleteRules.js cascadeOps) is built on taskCascadeOps, so a
// task deleted alone and a task deleted with its project go through the same steps.
// Executed by lib/tasks/deleteStore.js (transaction, or ordered fallback).
//
// Per deleted task:
//   CLEANED  other tasks' Related Assets / Related Production that point at it
//            (their Article / Post รอชิ้นงาน check re-runs after the commit) ·
//            YouTube linkedTaskIds. The Content Library stores nothing.
//   DELETED  activity · comments · review rounds · Work Plan + time logs (incl.
//            shoot-session plans) · Brief & Reference files / timecode notes /
//            extra notes · its task folder when no other task uses it · the task.
//            Cloudinary photos after the commit.
//   KEPT     the task-number / Folder ID counters (numbers are never reused) and
//            the AuditLog record ("task.delete").

const id = (v) => (v == null ? "" : String(v));

/** Per-task collections (all keyed by `task`). */
// Round 83: + Notification (nothing may link to a deleted task).
export const TASK_CHILD_MODELS = ["TaskActivity", "TaskComment", "TaskReview", "TaskWorkEntry", "TaskBriefFile", "TaskTimecodeNote", "TaskExtraNote", "Notification"];

/**
 * Who may delete a task: the task's creator, the project owner (project tasks),
 * Manager / superadmin (viewer.isAdmin) — never in a cancelled project. A
 * standalone Post / Article (no project) is visible to everyone; its creator or
 * Manager / superadmin may delete it. Pure: lib/projects/access.js canDeleteTask.
 * @param {{ id: any, isAdmin?: boolean } | null} viewer
 * @param {{ _id?: any, standalone?: boolean, owner?: any, members?: any[], status?: string }} project  (STANDALONE_PROJECT for none)
 * @param {{ createdBy?: any }} task
 */
export function canDeleteTaskRule(viewer, project, task) {
  if (!viewer || !project || !task) return false;
  const standalone = !!project.standalone || !project._id;
  const owner = !standalone && !!project.owner && id(project.owner) === id(viewer.id);
  const member = !standalone && (project.members ?? []).some((m) => id(m) === id(viewer.id));
  const visible = standalone || !!viewer.isAdmin || owner || member;
  // Round 97: archive tasks / projects are read-only (lib/archive/scope.js).
  if (!visible || project.status === "cancelled" || project.archive === true || task.archive === true) return false;
  return !!viewer.isAdmin || owner || (!!task.createdBy && id(task.createdBy) === id(viewer.id));
}

/**
 * The task-level cascade for a set of task ids: outside references first, then the
 * per-task children. (The tasks themselves are deleted by the caller's list.)
 * @returns {{ model: string, op: "updateMany" | "deleteMany" | "deleteOne", filter: object, update?: object, what: string }[]}
 */
export function taskCascadeOps({ taskIds }) {
  const ids = [...taskIds];
  return [
    {
      model: "Task",
      op: "updateMany",
      filter: { _id: { $nin: ids }, "details.relatedAssets": { $in: ids } },
      update: { $pull: { "details.relatedAssets": { $in: ids } } },
      what: "clean: Related Assets of other tasks",
    },
    {
      model: "Task",
      op: "updateMany",
      filter: { _id: { $nin: ids }, "details.relatedProductionId": { $in: ids } },
      update: { $set: { "details.relatedProductionId": null } },
      what: "clean: Related Production of other tasks",
    },
    { model: "YoutubeVideo", op: "updateMany", filter: { linkedTaskIds: { $in: ids } }, update: { $pull: { linkedTaskIds: { $in: ids } } }, what: "clean: YouTube linkedTaskIds" },
    ...TASK_CHILD_MODELS.map((model) => ({ model, op: "deleteMany", filter: { task: { $in: ids } }, what: `delete: ${model}` })),
  ];
}

/**
 * Deleting ONE task: the shared cascade, its folder record when no other task uses
 * it (`orphanFolderIds`, decided by the store), then the task.
 */
export function taskDeleteOps({ taskId, orphanFolderIds = [] }) {
  return [
    ...taskCascadeOps({ taskIds: [taskId] }),
    ...(orphanFolderIds.length ? [{ model: "TaskFolder", op: "deleteMany", filter: { folderId: { $in: [...orphanFolderIds] } }, what: "delete: unused task folder" }] : []),
    { model: "Task", op: "deleteOne", filter: { _id: taskId }, what: "delete: task" },
  ];
}

/** Cloudinary public ids of the tasks' Graphic photos (deleted after the commit). */
export const photoIdsOf = (tasks) => (tasks ?? []).flatMap((t) => (t.details?.photos ?? []).map((p) => p?.publicId).filter(Boolean));

/** "3 รายการ Work Plan / บันทึกเวลา · 1 รอบรีวิว · 2 รูป" */
export const taskSummaryLine = (c) => `${c.workEntries} รายการ Work Plan / บันทึกเวลา · ${c.reviews} รอบรีวิว · ${c.photos} รูป`;
