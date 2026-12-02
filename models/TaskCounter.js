import mongoose from "mongoose";

// Round 63: named task-number counters outside any content. One doc per `key`;
// today only "standalone" (Post / Article tasks with no project,
// lib/projects/sequence.js STANDALONE_TASK_SEQ). `seq` = the last number handed
// out; it has NO default on purpose — ensureSeq() initialises it once from the
// highest existing number, then every number is one atomic $inc.
const TaskCounterSchema = new mongoose.Schema(
  {
    key: { type: String, required: true, unique: true },
    seq: { type: Number, min: 0 },
  },
  { timestamps: true, collection: "task_counters" }
);

const TaskCounter = mongoose.models.TaskCounter || mongoose.model("TaskCounter", TaskCounterSchema);

export default TaskCounter;
