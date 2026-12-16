import mongoose from "mongoose";
import { TASK_DESCRIPTION_MAX, TASK_TITLE_MAX } from "../lib/projects/rules.js";
import { TASK_TYPE_KEYS } from "../lib/tasks/types.js";
import { isStandaloneType } from "../lib/tasks/standalone.js";

const { ObjectId } = mongoose.Schema.Types;

/** `required` validator: every type but a standalone-capable one (Post / Article). */
function requiredUnlessStandalone() {
  return !isStandaloneType(this.type);
}

// Round 63: a Post / Article may be STANDALONE — `project` and `content` null
// (lib/tasks/standalone.js); every other type requires both (the actions check
// it too). Standalone tasks are numbered by their own sequence
// (lib/projects/sequence.js STANDALONE_TASK_SEQ; the {content, number} index keeps
// them unique among content: null).
//
// A unit of work inside a content item. Type and status keys come from the catalog
// (lib/tasks/types.js). `status` must be one of the type's statuses; that is
// checked against the catalog by every server action that writes it (create /
// change status), since it depends on `type`.
const TaskSchema = new mongoose.Schema(
  {
    project: { type: ObjectId, ref: "Project", default: null, index: true, required: requiredUnlessStandalone },
    content: { type: ObjectId, ref: "Content", default: null, index: true, required: requiredUnlessStandalone },
    // Per-content sequence ("TASK 01") from the atomic Content.taskSeq counter
    // (lib/projects/sequence.js); standalone tasks: their own counter (round 63).
    // Never reused; the unique index is the backstop.
    number: { type: Number, required: true, min: 1 },
    // Manual display order within its content (drag to reorder; lib/projects/order.js).
    // Absent until the content's first reorder/duplicate → ordered by number.
    sortOrder: { type: Number },
    title: { type: String, required: true, trim: true, maxlength: TASK_TITLE_MAX },
    type: { type: String, enum: TASK_TYPE_KEYS, required: true },
    status: { type: String, required: true },
    // Round 40: the working status the task left when it was paused (hold) or
    // cancelled — Resume / Reopen return to it (lib/tasks/transitions.js
    // nextHoldMemory). null otherwise; missing on old tasks → the initial status.
    statusBeforeHold: { type: String, default: null },
    // Post "Status Asset" (informational, never in progress maths); null otherwise.
    assetStatus: { type: String, default: null },
    // A single person, optional.
    assignee: { type: ObjectId, ref: "User", default: null },
    // Optional datetimes (entered in Asia/Bangkok); dueAt >= startAt when both are
    // set (lib/tasks/details.js). Replaces the unused date-only `dueDate`.
    startAt: { type: Date, default: null },
    dueAt: { type: Date, default: null },
    description: { type: String, trim: true, maxlength: TASK_DESCRIPTION_MAX, default: "" },
    // Type-specific fields, validated per type by lib/tasks/details.js (clip:
    // videoType, platforms, fileLocation, editingRequirements, referenceUrl,
    // related (ONE item, lib/tasks/related.js; legacy tasks may still hold
    // relatedCourse / relatedProgram / relatedSkill until next saved),
    // relatedProductionId (round 45: ONE Production task of the same project, or
    // null — lib/tasks/clipFlow.js), workLevel, contentReviewer, videoReviewer; graphic: platform, workType, items,
    // fileLocation, photos[{ url, publicId, width, height }], brief, referenceUrl,
    // related, workLevel, contentReviewer, designReviewer; photo: photoType,
    // related, editor). Production `shootSessions` (round 57.1, lib/tasks/shootSessions.js):
    // [{ _id, date "YYYY-MM-DD", startTime "HH:mm", endTime "HH:mm"|null, location }];
    // the older single `shoot` { date, time, location } (round 48) is read as one
    // session until converted (Photo's stays stored, unread); Production also keeps
    // fileLocation (set by "ลงการ์ดแล้ว"). Graphic File Location / Photo Folder Name + Location live
    // on the TaskFolder. {} = no details yet.
    details: { type: mongoose.Schema.Types.Mixed, default: {} },
    // Folder ID "YYMM-NNN<suffix>" (lib/tasks/folderId.js) — the link to a shared
    // TaskFolder (graphic → G, photo → P; round 36). Several tasks may share one;
    // Edit may switch it to another folder of the same project + suffix.
    folderId: { type: String, default: undefined },
    createdBy: { type: ObjectId, ref: "User", required: true },
    // Status-flow timestamps (round 48, lib/tasks/statusView.js FLOW_ACTIONS):
    // shotAt, doneAt, startedAt, filedAt, editStartedAt, readyAt — set by the
    // Task Detail primary buttons. Outside `details` so Edit never drops them.
    flow: { type: mongoose.Schema.Types.Mixed, default: {} },
    // LINE-05 shoot notice: { [shoot session _id]: { startAt, claimId, claimedAt } } — the
    // start each session was last notified for (lib/tasks/shootNotice.js). Written only by
    // lib/line/scheduled.js; outside `details` so a save never drops it.
    shootNotices: { type: mongoose.Schema.Types.Mixed, default: undefined },
    // Who made the last write (create / edit / status change / duplicate), from
    // round 33 on; older tasks have none (Task Detail shows only the time).
    updatedBy: { type: ObjectId, ref: "User", default: null },
    // Round 97 — Archive mode (lib/archive/scope.js): a denormalised copy of the
    // project's flag, set by the AppSheet import; archive tasks are read-only and
    // hidden from every work-tracking view. Missing on older docs = live, so
    // queries use { archive: { $ne: true } }.
    archive: { type: Boolean, default: false, index: true },
    // Imported tasks: { source: "appsheet", sheet, id, raw } (raw = the original
    // row). Undefined on everything made in Studio.
    legacy: { type: mongoose.Schema.Types.Mixed, default: undefined },
  },
  { timestamps: true, collection: "tasks", minimize: false }
);

TaskSchema.index({ content: 1, number: 1 }, { unique: true });
TaskSchema.index({ content: 1, updatedAt: -1 });
// Round 75: live-refresh markers (lib/live/version.js) — the latest change overall / per project.
TaskSchema.index({ updatedAt: -1 });
TaskSchema.index({ project: 1, updatedAt: -1 });
// Lookups only (sparse: most types have no Folder ID). NOT unique since round 36
// (shared folders): uniqueness lives on TaskFolder.folderId and the counter. The
// old unique index is replaced by scripts/migrate-task-folders.mjs.
TaskSchema.index({ folderId: 1 }, { sparse: true });
// Round 78 Reports: tasks of a type whose Due falls in a period (Publishing Report).
TaskSchema.index({ type: 1, dueAt: 1 });
// Round 97: the import's idempotency key — re-running it upserts. Partial (only
// imported docs), so Studio-made tasks never take part.
TaskSchema.index(
  { "legacy.source": 1, "legacy.sheet": 1, "legacy.id": 1 },
  { unique: true, partialFilterExpression: { "legacy.id": { $exists: true } }, name: "legacy_key" }
);

const Task = mongoose.models.Task || mongoose.model("Task", TaskSchema);

export default Task;
