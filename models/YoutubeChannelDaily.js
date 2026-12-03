import mongoose from "mongoose";

// Channel totals per day from YouTube Analytics (dimensions=day; round 65).
// `date` is "YYYY-MM-DD" exactly as the API returns it — a PACIFIC TIME day
// (America/Los_Angeles), not a Bangkok day. Recent days are overwritten on every
// sync (Analytics data settles 48–72 h late).
// Round 66: `byType` = the same day split by creatorContentType (dimensions=
// day,creatorContentType): views + estimatedMinutesWatched per bucket video · short
// (incl. story) · live · other (unspecified). null = not fetched yet for that day
// (the first sync after deploy backfills it once). Subscribers are not split.
const BucketSchema = new mongoose.Schema({ views: { type: Number, default: 0 }, minutes: { type: Number, default: 0 } }, { _id: false });
const ByTypeSchema = new mongoose.Schema(
  { video: BucketSchema, short: BucketSchema, live: BucketSchema, other: BucketSchema },
  { _id: false }
);

const YoutubeChannelDailySchema = new mongoose.Schema(
  {
    date: { type: String, required: true },
    views: { type: Number, default: 0 },
    estimatedMinutesWatched: { type: Number, default: 0 },
    subscribersGained: { type: Number, default: 0 },
    subscribersLost: { type: Number, default: 0 },
    fetchedAt: { type: Date, default: null },
    byType: { type: ByTypeSchema, default: null },
  },
  { collection: "youtube_channel_daily" }
);

YoutubeChannelDailySchema.index({ date: 1 }, { unique: true });

const YoutubeChannelDaily = mongoose.models.YoutubeChannelDaily || mongoose.model("YoutubeChannelDaily", YoutubeChannelDailySchema);

export default YoutubeChannelDaily;
