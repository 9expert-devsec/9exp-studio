import mongoose from "mongoose";

// One external connection per provider (round 65: only "youtube" — exactly ONE
// channel, the main 9Expert channel; connecting another replaces it). Written by
// the OAuth callback, the sync (lib/integrations/youtubeSync.js) and Disconnect.
//
// `refreshTokenEnc` is AES-256-GCM ciphertext (lib/integrations/secrets.js) and is
// select:false — read it only with .select("+refreshTokenEnc") on the server; it
// is never sent to the client. Access tokens are never stored.
// status: active · error (lastError says why; invalid_grant → reconnect) ·
// revoked (disconnected: token cleared, synced data kept until another channel
// is connected).
// `lockedAt` = the sync's single-flight lock (stale after 10 minutes).
const IntegrationConnectionSchema = new mongoose.Schema(
  {
    provider: { type: String, enum: ["youtube"], required: true },
    channelId: { type: String, default: null },
    channelTitle: { type: String, default: "" },
    channelHandle: { type: String, default: "" },
    channelThumb: { type: String, default: null },
    channelCreatedAt: { type: Date, default: null },
    refreshTokenEnc: { type: String, default: null, select: false },
    scopes: { type: [String], default: [] },
    connectedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
    connectedAt: { type: Date, default: null },
    status: { type: String, enum: ["active", "error", "revoked"], default: "active" },
    lastSyncAt: { type: Date, default: null },
    lastSyncStatus: { type: String, enum: ["ok", "error", null], default: null },
    lastSyncReason: { type: String, default: null },
    lastSyncDurationMs: { type: Number, default: null },
    lastSyncCounts: { type: mongoose.Schema.Types.Mixed, default: null },
    lastError: { type: String, default: null },
    backfilledAt: { type: Date, default: null }, // first full channel-daily backfill done
    typeBackfilledAt: { type: Date, default: null }, // round 66: day × content-type backfill done
    lockedAt: { type: Date, default: null },
    // Round 67, written by the sync. subscribersComputed = lifetime
    // subscribersGained − subscribersLost (Analytics, channel creation → today): the
    // exact total the Reports page shows. subscriberCount / viewCount = Data API
    // channels.list statistics (subscriberCount is rounded to 3 significant figures:
    // a sanity check only — lib/reports/insights.js subscriberDisplay).
    subscribersComputed: { type: Number, default: null },
    subscribersComputedAt: { type: Date, default: null },
    subscriberCount: { type: Number, default: null },
    viewCount: { type: Number, default: null },
    statsFetchedAt: { type: Date, default: null },
    // Round 71: the last successful access-token refresh (ระบบ & API → การเชื่อมต่อ card).
    lastTokenRefreshAt: { type: Date, default: null },
  },
  { collection: "integration_connections", minimize: false, timestamps: true }
);

IntegrationConnectionSchema.index({ provider: 1 }, { unique: true });

const IntegrationConnection =
  mongoose.models.IntegrationConnection || mongoose.model("IntegrationConnection", IntegrationConnectionSchema);

export default IntegrationConnection;
