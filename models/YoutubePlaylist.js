import mongoose from "mongoose";

// The connected channel's playlists (round 67; written ONLY by the sync,
// lib/integrations/youtubeSync.js — upsert by playlistId, and a playlist YouTube no
// longer returns is deleted). They are the report's categories exactly as they are
// on the channel: no manual mapping in Studio. `items` = every entry of the
// playlist in order: videoId, position, addedAt (playlistItem snippet.publishedAt =
// the date the video was ADDED to the playlist). Each upload's ONE primary playlist
// is stored on YoutubeVideo.primaryPlaylistId (youtubeRules.js primaryPlaylist).
const thumbs = { default: String, medium: String, high: String, maxres: String };

const ItemSchema = new mongoose.Schema(
  {
    videoId: { type: String, required: true },
    position: { type: Number, default: 0 },
    addedAt: { type: Date, default: null },
  },
  { _id: false }
);

const YoutubePlaylistSchema = new mongoose.Schema(
  {
    playlistId: { type: String, required: true },
    title: { type: String, default: "" },
    description: { type: String, default: "" },
    thumbnails: { type: thumbs, default: {} },
    privacyStatus: { type: String, default: null },
    itemCount: { type: Number, default: 0 },
    publishedAt: { type: Date, default: null },
    items: { type: [ItemSchema], default: [] },
    syncedAt: { type: Date, default: null },
  },
  { collection: "youtube_playlists", timestamps: true }
);

YoutubePlaylistSchema.index({ playlistId: 1 }, { unique: true });
YoutubePlaylistSchema.index({ "items.videoId": 1 });

const YoutubePlaylist = mongoose.models.YoutubePlaylist || mongoose.model("YoutubePlaylist", YoutubePlaylistSchema);

export default YoutubePlaylist;
