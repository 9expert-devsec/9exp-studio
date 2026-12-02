import mongoose from "mongoose";

const { ObjectId } = mongoose.Schema.Types;

// A saved "รายการ" (programme) name for the Production Brief & Reference card
// (round 62.2) — the sibling of models/ExternalPerson.js (saved presenter
// names): typed on a task, saved for reuse on any task in any project. One per
// `nameKey` (trimmed, lower-cased, spaces collapsed; lib/tasks/production.js
// externalNameKey), never duplicated. Created by app/(app)/projects/brief-actions.js
// (lib/tasks/briefProgrammes.js resolveProgrammes). Tasks store the ids in
// details.shootBrief.programmes. No admin page yet (rename / delete later).
const BriefProgrammeSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 100 },
    nameKey: { type: String, required: true, unique: true },
    active: { type: Boolean, default: true },
    createdBy: { type: ObjectId, ref: "User", default: null },
  },
  { timestamps: true, collection: "brief_programmes" }
);

const BriefProgramme = mongoose.models.BriefProgramme || mongoose.model("BriefProgramme", BriefProgrammeSchema);

export default BriefProgramme;
