import mongoose from "mongoose";
import {
  DEFAULT_PROJECT_ICON,
  PROJECT_DESCRIPTION_MAX,
  PROJECT_ICON_KEYS,
  PROJECT_NAME_MAX,
  PROJECT_STATUSES,
  PROJECT_TYPE,
  PROJECT_TYPES_STORED,
} from "../lib/projects/rules.js";

const { ObjectId } = mongoose.Schema.Types;

// Accounts are the `User` model (collection "users").
const ProjectSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: PROJECT_NAME_MAX },
    icon: { type: String, enum: PROJECT_ICON_KEYS, default: DEFAULT_PROJECT_ICON },
    // Only "campaign" is written. Legacy "ongoing" docs are read as campaigns and
    // rewritten on their next save (no migration script).
    type: { type: String, enum: PROJECT_TYPES_STORED, default: PROJECT_TYPE },
    // Date-only values, stored as UTC midnight of the picked YYYY-MM-DD. Both
    // optional; when both are set, endDate >= startDate (lib/projects/validate.js).
    startDate: { type: Date, default: null },
    endDate: { type: Date, default: null },
    description: { type: String, trim: true, maxlength: PROJECT_DESCRIPTION_MAX, default: "" },
    briefLink: { type: String, trim: true, default: "" },
    // Always the creator; not editable yet.
    owner: { type: ObjectId, ref: "User", required: true },
    // Excludes the owner (deduped server-side).
    members: { type: [{ type: ObjectId, ref: "User" }], default: [] },
    // Derived from tasks and persisted by recomputeRollups() (lib/projects/progress.js);
    // "cancelled" is manual and never overwritten by a recompute.
    status: { type: String, enum: PROJECT_STATUSES, default: "open" },
    cancelledAt: { type: Date, default: null },
    cancelledBy: { type: ObjectId, ref: "User", default: null },
    createdBy: { type: ObjectId, ref: "User", required: true },
    // Last content number handed out (atomic $inc in content-actions.js). No default
    // on purpose: when missing it is initialised from the project's current max
    // content number first, so numbers are never reused.
    contentSeq: { type: Number },
    // Round 97 — Archive mode (lib/archive/scope.js): an AppSheet archive project
    // ("Archive · Graphic 2023"), read-only and listed only under the Projects
    // "Archive" tab. Missing on older docs = live.
    archive: { type: Boolean, default: false, index: true },
    // { source: "appsheet", archive: { kind, year } } on archive projects.
    legacy: { type: mongoose.Schema.Types.Mixed, default: undefined },
  },
  { timestamps: true, collection: "projects" }
);

ProjectSchema.index({ owner: 1 });
ProjectSchema.index({ members: 1 });
ProjectSchema.index({ updatedAt: -1 });

const Project = mongoose.models.Project || mongoose.model("Project", ProjectSchema);

export default Project;
