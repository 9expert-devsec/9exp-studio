import mongoose from "mongoose";

// Automatic sync times per provider (round 71). One document per provider; absent
// = DEFAULT_SCHEDULE (lib/integrations/quota.js: enabled, 03 → 03:10, the old
// daily cron). hours = Bangkok hours 0–23, unique, at most 4; each runs at HH:10
// (Vercel Cron fires every hour at :10 and the cron route asks decideSlot()).
// Changed from the ระบบ & API page (superadmin) — no redeploy needed.
const SyncScheduleSchema = new mongoose.Schema(
  {
    provider: { type: String, enum: ["youtube"], required: true },
    enabled: { type: Boolean, default: true },
    hours: { type: [Number], default: [3] },
    updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
  },
  { collection: "sync_schedules", timestamps: true }
);

SyncScheduleSchema.index({ provider: 1 }, { unique: true });

const SyncSchedule = mongoose.models.SyncSchedule || mongoose.model("SyncSchedule", SyncScheduleSchema);

export default SyncSchedule;
