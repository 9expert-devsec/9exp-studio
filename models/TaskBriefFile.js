import mongoose from "mongoose";

const { ObjectId } = mongoose.Schema.Types;

// Production "Brief & Reference" (round 61): one camera file of a task ("A001",
// optional label "Take 2"). Its timecode notes live in task_timecode_notes; extra
// notes may point at it (task_extra_notes.file). Deleting a file deletes its
// timecodes and unlinks its notes. Rules: lib/tasks/briefRef.js; written ONLY by
// app/(app)/projects/brief-actions.js; deleted with the task.
const TaskBriefFileSchema = new mongoose.Schema(
  {
    task: { type: ObjectId, ref: "Task", required: true },
    project: { type: ObjectId, ref: "Project", required: true },
    name: { type: String, required: true, maxlength: 40 },
    nameKey: { type: String, required: true }, // lower-case, spaces collapsed (unique per task)
    label: { type: String, default: "", maxlength: 80 },
    createdBy: { type: ObjectId, ref: "User", required: true },
  },
  { timestamps: true, collection: "task_brief_files" }
);

TaskBriefFileSchema.index({ task: 1, nameKey: 1 }, { unique: true });

const TaskBriefFile = mongoose.models.TaskBriefFile || mongoose.model("TaskBriefFile", TaskBriefFileSchema);

export default TaskBriefFile;
