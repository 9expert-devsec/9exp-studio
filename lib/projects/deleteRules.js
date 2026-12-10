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

import { TASK_CHILD_MODELS, photoIdsOf, taskCascadeOps } from "../tasks/deleteRules.js";

const id = (v) => (v == null ? "" : String(v));

/** Owner, Manager or superadmin (full access = viewer.isAdmin). Members never. */
// Round 97: never an archive project.
export const canDeleteProject = (viewer, project) =>
  !!viewer && !!project && project.archive !== true && (!!viewer.isAdmin || (!!project.owner && id(project.owner) === id(viewer.id)));

/** The confirm button unlocks only when the typed text equals the project name exactly. */
export const typedNameMatches = (typed, name) => typeof typed === "string" && !!name && typed === name;

// Round 74: the per-task steps live in lib/tasks/deleteRules.js (one implementation,
// shared with deleting a single task).
export { TASK_CHILD_MODELS, photoIdsOf };

/**
 * The project cascade, in execution order: the shared task-level cascade for every
 * task of the project (outside references first), then pins, folders, tasks,
 * contents, and the project LAST.
 * @param {{ projectId: any, taskIds: any[] }} a
 */
export function cascadeOps({ projectId, taskIds }) {
  return [
    ...taskCascadeOps({ taskIds }),
    { model: "ProjectPin", op: "deleteMany", filter: { project: projectId }, what: "delete: pins" },
    { model: "TaskFolder", op: "deleteMany", filter: { project: projectId }, what: "delete: task folders" },
    { model: "Task", op: "deleteMany", filter: { project: projectId }, what: "delete: tasks" },
    { model: "Content", op: "deleteMany", filter: { project: projectId }, what: "delete: contents" },
    { model: "Project", op: "deleteOne", filter: { _id: projectId }, what: "delete: project" },
  ];
}

/** "3 Content · 12 Task · 40 รายการ Work Plan / บันทึกเวลา · 2 รอบรีวิว" */
export const summaryLine = (c) => `${c.contents} Content · ${c.tasks} Task · ${c.workEntries} รายการ Work Plan / บันทึกเวลา · ${c.reviews} รอบรีวิว`;
