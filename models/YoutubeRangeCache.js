import mongoose from "mongoose";

// Cache of live YouTube Analytics range queries (round 65 creates it; the Reports
// page uses it from round 66). `key` = range + kind, e.g. "2569-01..|top10". A TTL
// index drops a row 6 h after `fetchedAt`; readers should still check freshness
// (Mongo's TTL sweep runs about once a minute).
export const RANGE_CACHE_TTL_SEC = 6 * 60 * 60;

const YoutubeRangeCacheSchema = new mongoose.Schema(
  {
    key: { type: String, required: true },
    payload: { type: mongoose.Schema.Types.Mixed, default: null },
    fetchedAt: { type: Date, required: true },
  },
  { collection: "youtube_range_cache", minimize: false }
);

YoutubeRangeCacheSchema.index({ key: 1 }, { unique: true });
YoutubeRangeCacheSchema.index({ fetchedAt: 1 }, { expireAfterSeconds: RANGE_CACHE_TTL_SEC });

const YoutubeRangeCache = mongoose.models.YoutubeRangeCache || mongoose.model("YoutubeRangeCache", YoutubeRangeCacheSchema);

export default YoutubeRangeCache;
