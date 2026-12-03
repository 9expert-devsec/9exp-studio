import mongoose from "mongoose";

// API usage per provider per QUOTA day (round 71; lib/integrations/usageStore.js,
// atomic $inc only). quotaDay = "YYYY-MM-DD" in America/Los_Angeles — YouTube's
// quota resets at Pacific midnight. What Studio itself spends, counted at each
// request: dataApiUnits + unitsByMethod { "videos_list": { calls, units } },
// analyticsRequests, and per source (sync · reportPage · connect) the same two totals.
const ApiUsageDailySchema = new mongoose.Schema(
  {
    provider: { type: String, enum: ["youtube"], required: true },
    quotaDay: { type: String, required: true },
    dataApiUnits: { type: Number, default: 0 },
    unitsByMethod: { type: mongoose.Schema.Types.Mixed, default: {} },
    analyticsRequests: { type: Number, default: 0 },
    sources: { type: mongoose.Schema.Types.Mixed, default: {} },
  },
  { collection: "api_usage_daily", minimize: false, timestamps: true }
);

ApiUsageDailySchema.index({ provider: 1, quotaDay: 1 }, { unique: true });

const ApiUsageDaily = mongoose.models.ApiUsageDaily || mongoose.model("ApiUsageDaily", ApiUsageDailySchema);

export default ApiUsageDaily;
