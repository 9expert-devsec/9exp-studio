import mongoose from "mongoose";

const { ObjectId } = mongoose.Schema.Types;

// Production "Brief & Reference" (round 61): โน้ตเพิ่มเติม — ONE task-level list,
// oldest first; a note may point at a camera file (null = ไม่ระบุ; set to null
// when that file is deleted). `html` is sanitised on the server
// (lib/tasks/briefRef.js sanitizeNoteHtml). Written ONLY by
// app/(app)/projects/brief-actions.js; deleted with the task. No Activity entries.
const TaskExtraNoteSchema = new mongoose.Schema(
  {
    task: { type: ObjectId, ref: "Task", required: true },
    project: { type: ObjectId, ref: "Project", required: true },
    file: { type: ObjectId, ref: "TaskBriefFile", default: null },
    html: { type: String, required: true },
    author: { type: ObjectId, ref: "User", required: true },
    editedAt: { type: Date, default: null },
  },
  { timestamps: true, collection: "task_extra_notes" }
);

TaskExtraNoteSchema.index({ task: 1, createdAt: 1 });

const TaskExtraNote = mongoose.models.TaskExtraNote || mongoose.model("TaskExtraNote", TaskExtraNoteSchema);

export default TaskExtraNote;
