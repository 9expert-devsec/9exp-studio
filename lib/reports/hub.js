// Reports hub data (round 78) — server only. Full report access only (Manager /
// superadmin; lib/reports/access.js). One read: the integration connection of each
// platform card, so the badges show the REAL state:
//   connected   a channel / account is connected and syncing
//   error       connected, but the last sync failed (reconnect / check settings)
//   off         was connected, now disconnected
//   pending     never connected — the card's own pending note + "เร็วๆ นี้"
// The collection is read raw so a provider added later (TikTok, Facebook) is seen
// without touching this file.

import "server-only";
import dbConnect from "@/lib/db";
import { requireFullReport } from "@/lib/reports/access";
import { PLATFORMS } from "@/lib/reports/platforms";
import IntegrationConnection from "@/models/IntegrationConnection";

const STATE_TEXT = { connected: "เชื่อมต่อแล้ว", error: "เชื่อมต่อมีปัญหา", off: "ยังไม่เชื่อมต่อ", pending: "เร็วๆ นี้" };

/** @returns {Promise<{ userId: string, platforms: Record<string, { state: string, text: string }> }>} */
export async function loadReportsHub() {
  const { me } = await requireFullReport();
  await dbConnect();
  const keys = PLATFORMS.map((p) => p.key);
  const docs = await IntegrationConnection.collection
    .find({ provider: { $in: keys } }, { projection: { provider: 1, status: 1, channelId: 1, accountId: 1 } })
    .toArray();
  const byProvider = new Map(docs.map((d) => [d.provider, d]));
  const platforms = {};
  for (const key of keys) {
    const d = byProvider.get(key);
    const linked = !!(d?.channelId || d?.accountId);
    // A built report (YouTube) with no connection yet reads "ยังไม่เชื่อมต่อ", never "เร็วๆ นี้".
    const built = PLATFORMS.find((x) => x.key === key)?.status === "live";
    const state = !d ? (built ? "off" : "pending") : !linked || d.status === "revoked" ? "off" : d.status === "error" ? "error" : "connected";
    platforms[key] = { state, text: STATE_TEXT[state] };
  }
  return { userId: String(me._id ?? me.id ?? ""), platforms };
}
