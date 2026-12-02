import mongoose from "mongoose";

const { ObjectId } = mongoose.Schema.Types;

// Post "Playlist" (round 62, YouTube wording template): one admin-managed
// playlist name. Post tasks store ids (details.playlists), so a rename shows
// everywhere. New names typed on a Post are created when the task is saved
// (lib/tasks/playlists.js resolvePlaylists). Inactive = hidden from the picker,
// still shown on tasks; delete only while unused (Task Options → Playlist).
const PostPlaylistSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 100 },
    nameKey: { type: String, required: true }, // lower-case, spaces collapsed
    active: { type: Boolean, default: true },
    order: { type: Number, default: 0 },
    createdBy: { type: ObjectId, ref: "User", required: true },
  },
  { timestamps: true, collection: "post_playlists" }
);

PostPlaylistSchema.index({ nameKey: 1 }, { unique: true });
PostPlaylistSchema.index({ order: 1 });

const PostPlaylist = mongoose.models.PostPlaylist || mongoose.model("PostPlaylist", PostPlaylistSchema);

export default PostPlaylist;
