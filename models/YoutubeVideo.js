import mongoose from "mongoose";

// Every upload of the connected channel (round 65; written ONLY by the sync,
// lib/integrations/youtubeSync.js — upsert by videoId). `lifetime` = Data API
// statistics at `lifetimeFetchedAt`. contentType comes from the Analytics
// `creatorContentType` dimension (contentTypeSource "analytics"); when Analytics
// has no row for a video, from liveStreamingDetails / duration ("duration", ≤ 180 s
// = short) and it is retried on the next sync. linkedTaskIds = Studio Post tasks
// whose publish links point at this video (refreshed every sync).
const thumbs = { default: String, medium: String, high: String, maxres: String };

const YoutubeVideoSchema = new mongoose.Schema(
  {
    videoId: { type: String, required: true },
    title: { type: String, default: "" },
    publishedAt: { type: Date, default: null },
    durationSec: { type: Number, default: 0 },
    thumbnails: { type: thumbs, default: {} },
    contentType: { type: String, enum: ["short", "video", "live", "unknown"], default: "unknown" },
    contentTypeSource: { type: String, enum: ["analytics", "duration"], default: "duration" },
    privacyStatus: { type: String, default: null },
    lifetime: {
      views: { type: Number, default: 0 },
      likes: { type: Number, default: 0 },
      comments: { type: Number, default: 0 },
    },
    lifetimeFetchedAt: { type: Date, default: null },
    linkedTaskIds: { type: [mongoose.Schema.Types.ObjectId], ref: "Task", default: [] },
  },
  { collection: "youtube_videos", timestamps: true }
);

YoutubeVideoSchema.index({ videoId: 1 }, { unique: true });
YoutubeVideoSchema.index({ publishedAt: -1 });
YoutubeVideoSchema.index({ contentType: 1, publishedAt: -1 });
YoutubeVideoSchema.index({ linkedTaskIds: 1 });

const YoutubeVideo = mongoose.models.YoutubeVideo || mongoose.model("YoutubeVideo", YoutubeVideoSchema);

export default YoutubeVideo;
