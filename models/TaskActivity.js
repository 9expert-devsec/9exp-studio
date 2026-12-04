import mongoose from "mongoose";

const { ObjectId } = mongoose.Schema.Types;

// Task activity log (Task Detail → Activity). Written ONLY by the task/content
// server actions via lib/tasks/activity.js, after the main write (never breaks it).
// Starts recording from round 33; older tasks have no back-filled history.
//   created          { duplicatedFrom? }           — a new task (or a duplicate)
//   status_changed   { from, to, auto? }            — status keys; `auto` (round 45):
//                    { productionId, productionTitle } = a System move (Clip
//                    source-ready, lib/tasks/sourceReady.js), actor null
//   updated          { fields: [label] }            — Edit with changes
//   assignee_changed { from, to }                   — user ids
//   reviewer_changed { role, from, to }             — role label + user ids
//   assets_changed   { added, removed }             — Post/Article related assets
//   people_changed   { role, added: [name], removed: [name] } — Production
//                    Videographers / Presenters (round 38; names stored)
//                    { system: "presenters_split", kept, moved: [name] } — round 78
//                    migration (actor null): extra mains → ผู้ร่วมดำเนินรายการ
// Review cycles (round 46, lib/tasks/reviews.js):
//   review_submitted { cycleNo, link, from, to, resubmit, sections: [label],
//                      reviewers: [{ section, name }] } — Submit / Resubmit
//   review_verdict   { cycleNo, section, verdict: pass|fail, feedback,
//                      reviewerName, onBehalf }     — actor = who decided
//   review_withdrawn { cycleNo, to }               — the status left review
//                      by an escape hatch ("ยกเลิกการส่งตรวจ")
// Work Plan (round 47, lib/tasks/workplan.js):
//   work_plan        { action: plans_added|plan_edited|plan_moved|plan_deleted|
//                      log_added|log_edited|log_deleted|plan_past_due,
//                      personName, count?, minutes?, date?, from?, days?, onBehalf }
// Status flows (round 48, lib/tasks/statusView.js):
//   shoot_set        { from: shoot|null, to: shoot } — นัดถ่าย set / moved
//   status_changed   may carry `action` (the primary button's id), `fileLocation`,
//                    `publishedUrl` / `links` (round 49), `assets: { total }` = the
//                    System move out of รอชิ้นงาน (actor null)
//   post_links       { saved, total } — Post links saved without completing (round 49)
// Brief & Reference (round 61, Production; notes are NOT logged):
//   brief_ref        { action: brief_edited, clipTitle, programmes: [name] } (before round 62.2: programme)
//                    { action: file_added, name, label } · { action: file_deleted, name, label, timecodes }
// Round 63 (Post / Article, Edit's สังกัด card):
//   scope_changed    { from: name, to: name } — moved to another project + content,
//                    attached to one, or detached (name "ไม่สังกัดโปรเจกต์")
// Round 64 (Post Management calendar, drag to another day):
//   post_rescheduled { from, to } — the Due ("วันเวลาโพสต์") ISO instants; same time
//   status_changed   may carry `review: { cycleNo, result }` = the automatic
//                    move after the last verdict (actor null = System)
// Round 84 (Team Management → Folder ID, rename for every task sharing it):
//   folder_changed   { from, to } — "เปลี่ยน Folder ID จาก 2612-003G เป็น 2612-001G"
// Deleted with the task (and with its content).
export const ACTIVITY_TYPES = [
  "created",
  "status_changed",
  "updated",
  "assignee_changed",
  "reviewer_changed",
  "assets_changed",
  "people_changed",
  "review_submitted",
  "review_verdict",
  "review_withdrawn",
  "work_plan",
  "shoot_set",
  "post_links",
  "brief_ref",
  "scope_changed",
  "post_rescheduled",
  "folder_changed",
];

const TaskActivitySchema = new mongoose.Schema(
  {
    task: { type: ObjectId, ref: "Task", required: true },
    // Round 63: null for a standalone Post / Article task (no project).
    project: { type: ObjectId, ref: "Project", default: null },
    // null = System (round 45: automatic moves); a user id otherwise.
    actor: { type: ObjectId, ref: "User", default: null },
    type: { type: String, enum: ACTIVITY_TYPES, required: true },
    data: { type: mongoose.Schema.Types.Mixed, default: {} },
  },
  { timestamps: { createdAt: true, updatedAt: false }, collection: "task_activities", minimize: false }
);

TaskActivitySchema.index({ task: 1, createdAt: -1 });
// Round 75: live-refresh markers (lib/live/version.js) — the latest entry overall / per project.
TaskActivitySchema.index({ createdAt: -1 });
TaskActivitySchema.index({ project: 1, createdAt: -1 });

const TaskActivity = mongoose.models.TaskActivity || mongoose.model("TaskActivity", TaskActivitySchema);

export default TaskActivity;
