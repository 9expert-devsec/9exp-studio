import mongoose from "mongoose";

// A video's lifetime views once per day (round 65), for trend lines. `date` is the
// BANGKOK day of the sync; a re-run the same day overwrites that day's row.
const YoutubeVideoSnapshotSchema = new mongoose.Schema(
  {
    videoId: { type: String, required: true },
    date: { type: String, required: true },
    lifetimeViews: { type: Number, default: 0 },
  },
  { collection: "youtube_video_snapshots" }
);

YoutubeVideoSnapshotSchema.index({ videoId: 1, date: 1 }, { unique: true });
YoutubeVideoSnapshotSchema.index({ date: 1 });

const YoutubeVideoSnapshot =
  mongoose.models.YoutubeVideoSnapshot || mongoose.model("YoutubeVideoSnapshot", YoutubeVideoSnapshotSchema);

export default YoutubeVideoSnapshot;
