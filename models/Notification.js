import mongoose from "mongoose";

const { ObjectId } = mongoose.Schema.Types;

// Notifications (round 83, Figma 553:1051). ONE row per event per recipient; written
// ONLY by lib/notifications/store.js (best effort — a failure never fails the
// user's action). Six types:
//   review_request   ส่งงานให้ตรวจ        (cycle = the submission; payload.section)
//   assigned         มอบหมายงาน
//   assets_ready     ชิ้นงานครบ พร้อมเผยแพร่
//   shoot_tomorrow   นัดถ่ายพรุ่งนี้        (daily job; payload.date / time / sessionId)
//   overdue          เลยกำหนด            (daily job; the day count is computed live)
//   review_result    ผลรีวิว              (payload.verdict pass | fail)
// readAt: opened / "อ่านทั้งหมดแล้ว". doneAt: the underlying action is finished
// (computed where the task changes — lib/notifications/store.js syncTask — never on
// a bell poll). "ต้องทำ" = readAt null OR doneAt null.
// `key` dedupes: one row per (type, task, recipient, event instance). Event types
// keep it for good (one review / verdict / shoot session); state types (assigned,
// assets_ready, overdue) use "…:open" and DROP the key when done, so the same state
// can raise a new row later. Deleted with the task (task / project / content delete).
export const NOTIFICATION_TYPES = ["review_request", "assigned", "assets_ready", "shoot_tomorrow", "overdue", "review_result"];

const NotificationSchema = new mongoose.Schema(
  {
    recipient: { type: ObjectId, ref: "User", required: true },
    type: { type: String, enum: NOTIFICATION_TYPES, required: true },
    task: { type: ObjectId, ref: "Task", required: true },
    project: { type: ObjectId, ref: "Project", default: null },
    actor: { type: ObjectId, ref: "User", default: null }, // null = System (daily job / automatic)
    cycle: { type: ObjectId, ref: "TaskReview", default: null },
    payload: { type: mongoose.Schema.Types.Mixed, default: {} },
    key: { type: String, default: undefined },
    readAt: { type: Date, default: null },
    doneAt: { type: Date, default: null },
  },
  { timestamps: true, collection: "notifications", minimize: false }
);

// The bell: "ต้องทำ" count / list and "ทั้งหมด" history, newest first.
NotificationSchema.index({ recipient: 1, doneAt: 1, readAt: 1, createdAt: -1 });
NotificationSchema.index({ recipient: 1, createdAt: -1 });
// The live marker (latest change for a recipient).
NotificationSchema.index({ recipient: 1, updatedAt: -1 });
// Done-sync per task, and the dedupe key.
NotificationSchema.index({ task: 1, doneAt: 1 });
NotificationSchema.index({ key: 1 }, { unique: true, sparse: true });
// 90-day cleanup (done rows only).
NotificationSchema.index({ doneAt: 1, createdAt: 1 });

const Notification = mongoose.models.Notification || mongoose.model("Notification", NotificationSchema);

export default Notification;
