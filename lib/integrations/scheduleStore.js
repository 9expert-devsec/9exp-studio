// Sync schedule — DB side (round 71). Server only. Rules: lib/integrations/quota.js.

import "server-only";
import dbConnect from "@/lib/db";
import { DEFAULT_SCHEDULE } from "@/lib/integrations/quota";
import SyncRun from "@/models/SyncRun";
import SyncSchedule from "@/models/SyncSchedule";

/** The provider's schedule ({ enabled, hours }); absent → DEFAULT_SCHEDULE (03:10 daily, the old cron). */
export async function getSchedule(provider = "youtube") {
  await dbConnect();
  const doc = await SyncSchedule.findOne({ provider }).select("enabled hours updatedAt updatedBy").lean();
  return doc ? { enabled: !!doc.enabled, hours: [...(doc.hours ?? [])].sort((a, b) => a - b), updatedAt: doc.updatedAt ?? null, stored: true } : { ...DEFAULT_SCHEDULE, updatedAt: null, stored: false };
}

/** Has this cron slot already produced a successful or running run? */
export async function slotTaken(provider, slot) {
  await dbConnect();
  return !!(await SyncRun.exists({ provider, slot, status: { $in: ["success", "running"] } }));
}
