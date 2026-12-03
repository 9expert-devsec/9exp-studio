// Delete project (round 73) — pure rules (no DB): who may delete, the typed-name
// gate, and THE cascade as an ordered list of operations. The store
// (lib/projects/deleteStore.js) runs them in a MongoDB transaction (or in this
// order, project LAST, when transactions are unavailable); node checks run them
// against an in-memory fixture. Supersedes the 2026-11-13 "no hard delete" rule.
//
// What happens to everything that points at the project / its contents / tasks:
//   DELETED  contents · tasks · per-task data: activity, comments, reviews, work plans
//            + time logs (incl. shoot-session plans), Brief & Reference files /
//            timecode notes / extra notes · the project's task folders · pins ·
//            the project. Graphic photos on Cloudinary (publicId) — after commit.
//   CLEANED  (outside the project, never deleted) other tasks' Related Assets and
//            Related Production pointing at a deleted task; YouTube linkedTaskIds.
//            Their Article / Post รอชิ้นงาน check re-runs afterwards.
//   KEPT     Folder ID counters (numbers are never reused) · the deletion audit
//            record (models/AuditLog.js). Content / task number counters live ON
//            the project / content documents and go with them.

const id = (v) => (v == null ? "" : String(v));

/** Owner, Manager or superadmin (full access = viewer.isAdmin). Members never. */
export const canDeleteProject = (viewer, project) => !!viewer && !!project && (!!viewer.isAdmin || (!!project.owner && id(project.owner) === id(viewer.id)));

/** The confirm button unlocks only when the typed text equals the project name exactly. */
export const typedNameMatches = (typed, name) => typeof typed === "string" && !!name && typed === name;

/** Per-task collections (all keyed by `task`). */
export const TASK_CHILD_MODELS = ["TaskActivity", "TaskComment", "TaskReview", "TaskWorkEntry", "TaskBriefFile", "TaskTimecodeNote", "TaskExtraNote"];

/**
 * The cascade, in execution order (outside references first, the project LAST).
 * @param {{ projectId: any, taskIds: any[] }} a
 * @returns {{ model: string, op: "updateMany" | "deleteMany" | "deleteOne", filter: object, update?: object, what: string }[]}
 */
export function cascadeOps({ projectId, taskIds }) {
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
    { model: "ProjectPin", op: "deleteMany", filter: { project: projectId }, what: "delete: pins" },
    ...TASK_CHILD_MODELS.map((model) => ({ model, op: "deleteMany", filter: { task: { $in: ids } }, what: `delete: ${model}` })),
    { model: "TaskFolder", op: "deleteMany", filter: { project: projectId }, what: "delete: task folders" },
    { model: "Task", op: "deleteMany", filter: { project: projectId }, what: "delete: tasks" },
    { model: "Content", op: "deleteMany", filter: { project: projectId }, what: "delete: contents" },
    { model: "Project", op: "deleteOne", filter: { _id: projectId }, what: "delete: project" },
  ];
}

/** "3 Content · 12 Task · 40 รายการ Work Plan / บันทึกเวลา · 2 รอบรีวิว" */
export const summaryLine = (c) => `${c.contents} Content · ${c.tasks} Task · ${c.workEntries} รายการ Work Plan / บันทึกเวลา · ${c.reviews} รอบรีวิว`;

/** Cloudinary public ids of the tasks' Graphic photos (deleted after the commit). */
export const photoIdsOf = (tasks) => (tasks ?? []).flatMap((t) => (t.details?.photos ?? []).map((p) => p?.publicId).filter(Boolean));
