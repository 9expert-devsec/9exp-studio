import mongoose from "mongoose";

// One sync attempt (round 71; written by lib/integrations/youtubeSync.js). History
// for the ระบบ & API page. Provider-aware ("youtube" today).
//   trigger    cron · manual (Team Management "Sync ตอนนี้") · header-button (Reports)
//   status     running → success | failed; skipped = refused at the start (another
//              run holds the lock, or not connected) — never ran
//   slot       cron runs: the Bangkok slot "YYYY-MM-DD@HH" (one run per slot)
//   error      a short Thai message, never a token or a secret
//   usage      dataApiUnits + unitsByMethod { "videos_list": { calls, units } } +
//              analyticsRequests (lib/integrations/quota.js; method keys are
//              Mongo-safe: "." → "_")
//   counts     videos, playlists, days written
const SyncRunSchema = new mongoose.Schema(
  {
    provider: { type: String, enum: ["youtube"], required: true },
    trigger: { type: String, enum: ["cron", "manual", "header-button"], required: true },
    triggeredBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
    slot: { type: String, default: null },
    startedAt: { type: Date, required: true },
    finishedAt: { type: Date, default: null },
    durationMs: { type: Number, default: null },
    status: { type: String, enum: ["running", "success", "failed", "skipped"], required: true },
    error: { type: String, default: null },
    dataApiUnits: { type: Number, default: 0 },
    unitsByMethod: { type: mongoose.Schema.Types.Mixed, default: {} },
    analyticsRequests: { type: Number, default: 0 },
    counts: {
      videos: { type: Number, default: 0 },
      playlists: { type: Number, default: 0 },
      days: { type: Number, default: 0 },
    },
  },
  { collection: "sync_runs", minimize: false }
);

SyncRunSchema.index({ provider: 1, startedAt: -1 });
SyncRunSchema.index({ provider: 1, slot: 1 });

const SyncRun = mongoose.models.SyncRun || mongoose.model("SyncRun", SyncRunSchema);

export default SyncRun;
