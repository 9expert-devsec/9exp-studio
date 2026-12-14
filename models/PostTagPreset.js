import mongoose from "mongoose";
import { RELATED_KINDS } from "../lib/tasks/related.js";

const { ObjectId } = mongoose.Schema.Types;

// Post "Tag Preset" (round 62, YouTube wording template): a named set of tags,
// optionally tied to courses / programs / skills (the MSDB mirror, same shape as
// a task's details.related). A Post's "เลือก Preset" lists the presets whose
// related items include the Post's Related first ("แนะนำ"); picking one MERGES
// its tags into the Post's tags (lib/tasks/postWording.js). Admin: Task Options →
// Tag Presets. Not referenced by tasks (the tags are copied), so deleting is free.
const RelatedItemSchema = new mongoose.Schema(
  {
    kind: { type: String, enum: RELATED_KINDS, required: true },
    refId: { type: String, required: true },
    snapshot: {
      code: { type: String, default: "" },
      name: { type: String, default: "" },
      iconUrl: { type: String, default: null },
      isInhouse: { type: Boolean, default: false },
    },
  },
  { _id: false }
);

const PostTagPresetSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 80 },
    nameKey: { type: String, required: true },
    tags: { type: [String], default: [] },
    related: { type: [RelatedItemSchema], default: [] },
    active: { type: Boolean, default: true },
    order: { type: Number, default: 0 },
    createdBy: { type: ObjectId, ref: "User", required: true },
  },
  { timestamps: true, collection: "post_tag_presets" }
);

PostTagPresetSchema.index({ nameKey: 1 }, { unique: true });
PostTagPresetSchema.index({ order: 1 });

const PostTagPreset = mongoose.models.PostTagPreset || mongoose.model("PostTagPreset", PostTagPresetSchema);

export default PostTagPreset;
