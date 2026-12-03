// API usage persistence (round 71). Server only. Every meter
// (lib/integrations/quota.js createMeter) is flushed here once its work is done —
// the sync run, a Reports cache miss, the OAuth callback — into ApiUsageDaily per
// quota day with atomic $inc (parallel flushes never lose counts). Never throws:
// usage accounting must not break the work it measures.

import "server-only";
import dbConnect from "@/lib/db";
import { methodKey } from "@/lib/integrations/quota";
import ApiUsageDaily from "@/models/ApiUsageDaily";

/** The $inc document for one quota day's usage under `source`. */
export function usageInc(day, source) {
  const inc = { dataApiUnits: day.dataApiUnits, analyticsRequests: day.analyticsRequests };
  for (const [m, v] of Object.entries(day.unitsByMethod)) {
    inc[`unitsByMethod.${methodKey(m)}.calls`] = v.calls;
    inc[`unitsByMethod.${methodKey(m)}.units`] = v.units;
  }
  inc[`sources.${source}.dataApiUnits`] = day.dataApiUnits;
  inc[`sources.${source}.analyticsRequests`] = day.analyticsRequests;
  return inc;
}

/** Add a meter's usage to ApiUsageDaily. @param {"sync" | "reportPage" | "connect"} source */
export async function flushUsage(meter, source) {
  try {
    const { byDay } = meter.snapshot();
    if (!byDay.size) return;
    await dbConnect();
    await Promise.all(
      [...byDay].map(([quotaDay, day]) =>
        day.dataApiUnits || day.analyticsRequests
          ? ApiUsageDaily.updateOne({ provider: meter.provider, quotaDay }, { $inc: usageInc(day, source) }, { upsert: true })
          : null
      )
    );
  } catch (err) {
    console.error(`[usage] flush failed (${source}): ${err?.message ?? "unknown error"}`);
  }
}

/** A run's usage as SyncRun fields (method keys Mongo-safe). */
export function runUsageFields(meter) {
  const { total } = meter.snapshot();
  return {
    dataApiUnits: total.dataApiUnits,
    analyticsRequests: total.analyticsRequests,
    unitsByMethod: Object.fromEntries(Object.entries(total.unitsByMethod).map(([m, v]) => [methodKey(m), v])),
  };
}
