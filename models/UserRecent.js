import mongoose from "mongoose";

const { ObjectId } = mongoose.Schema.Types;

// Global Search "เปิดล่าสุด" (round 82): ONE document per user — the items they
// last opened (Task Detail, Project detail, Content detail), newest first, at most
// RECENT_KEEP, de-duplicated. Stored on the server so it follows the person across
// devices. Written by lib/search/recents.js only (after the page / panel responds);
// read by the palette, which skips items the person can no longer open.
export const RECENT_KINDS = ["task", "project", "content"];
export const RECENT_KEEP = 20;

const ItemSchema = new mongoose.Schema(
  {
    kind: { type: String, enum: RECENT_KINDS, required: true },
    id: { type: ObjectId, required: true },
    at: { type: Date, required: true },
  },
  { _id: false }
);

const UserRecentSchema = new mongoose.Schema(
  {
    user: { type: ObjectId, ref: "User", required: true, unique: true },
    items: { type: [ItemSchema], default: [] },
  },
  { collection: "user_recents", minimize: false }
);

const UserRecent = mongoose.models.UserRecent || mongoose.model("UserRecent", UserRecentSchema);

export default UserRecent;
