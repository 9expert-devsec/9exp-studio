import mongoose from "mongoose";

// Every upload of the connected channel (round 65; written ONLY by the sync,
// lib/integrations/youtubeSync.js — upsert by videoId). `lifetime` = Data API
// statistics at `lifetimeFetchedAt`. contentType is re-derived for EVERY video on
// every sync (round 66, youtubeRules.js classifyVideo), first hit wins:
// "analytics" (creatorContentType; the raw API value kept in contentTypeRaw) ·
// "live-details" (liveStreamingDetails → live) · "duration" (> 180 s → video) ·
// "none" (unknown). linkedTaskIds = Studio Post tasks whose publish links point at
// this video (refreshed every sync).
const thumbs = { default: String, medium: String, high: String, maxres: String };

const YoutubeVideoSchema = new mongoose.Schema(
  {
    videoId: { type: String, required: true },
    title: { type: String, default: "" },
    publishedAt: { type: Date, default: null },
    durationSec: { type: Number, default: 0 },
    thumbnails: { type: thumbs, default: {} },
    contentType: { type: String, enum: ["short", "video", "live", "unknown"], default: "unknown" },
    contentTypeSource: { type: String, enum: ["analytics", "live-details", "duration", "none"], default: "none" },
    contentTypeRaw: { type: String, default: null }, // Analytics creatorContentType as returned (diagnosis)
    privacyStatus: { type: String, default: null },
    lifetime: {
      views: { type: Number, default: 0 },
      likes: { type: Number, default: 0 },
      comments: { type: Number, default: 0 },
    },
    lifetimeFetchedAt: { type: Date, default: null },
    linkedTaskIds: { type: [mongoose.Schema.Types.ObjectId], ref: "Task", default: [] },
    // Round 67: the ONE playlist this video counts in for the category report
    // (youtubeRules.js primaryPlaylist: added first; null = in no playlist).
    primaryPlaylistId: { type: String, default: null },
  },
  { collection: "youtube_videos", timestamps: true }
);

YoutubeVideoSchema.index({ videoId: 1 }, { unique: true });
YoutubeVideoSchema.index({ publishedAt: -1 });
YoutubeVideoSchema.index({ contentType: 1, publishedAt: -1 });
YoutubeVideoSchema.index({ linkedTaskIds: 1 });
// Round 66: Reports Top 10 "คลิปที่ลงในช่วง" (published in range, by lifetime views).
YoutubeVideoSchema.index({ publishedAt: 1, "lifetime.views": -1 });
// Round 67: Reports "ยอดวิวตามหมวดหมู่" (videos per primary playlist).
YoutubeVideoSchema.index({ primaryPlaylistId: 1 });

const YoutubeVideo = mongoose.models.YoutubeVideo || mongoose.model("YoutubeVideo", YoutubeVideoSchema);

export default YoutubeVideo;
