import mongoose from "mongoose";

const { ObjectId } = mongoose.Schema.Types;

// Production "Brief & Reference" (round 61): one timecode row of a camera file.
// start / end = seconds into the file (end null = a single time; else end > start).
// Rules: lib/tasks/briefRef.js; written ONLY by app/(app)/projects/brief-actions.js;
// deleted with its file and with the task. No Activity entries.
const TaskTimecodeNoteSchema = new mongoose.Schema(
  {
    task: { type: ObjectId, ref: "Task", required: true },
    project: { type: ObjectId, ref: "Project", required: true },
    file: { type: ObjectId, ref: "TaskBriefFile", required: true },
    start: { type: Number, required: true, min: 0 },
    end: { type: Number, default: null },
    text: { type: String, required: true, maxlength: 300 },
    author: { type: ObjectId, ref: "User", required: true },
    editedAt: { type: Date, default: null },
  },
  { timestamps: true, collection: "task_timecode_notes" }
);

TaskTimecodeNoteSchema.index({ task: 1, file: 1, start: 1 });

const TaskTimecodeNote = mongoose.models.TaskTimecodeNote || mongoose.model("TaskTimecodeNote", TaskTimecodeNoteSchema);

export default TaskTimecodeNote;
