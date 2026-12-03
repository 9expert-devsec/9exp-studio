// The YouTube connection document (round 65) — save (OAuth callback), read (the
// settings page; never the token) and disconnect. Server only.
//
// Exactly ONE channel. Connecting a DIFFERENT channel (the "เชื่อมต่อช่องอื่นแทน"
// confirm, or after a Disconnect) clears the old channel's synced data
// (videos, channel daily, snapshots, range cache) so reports never mix channels.
// The replaced channel's grant is NOT revoked automatically: if both channels sit
// under the same Google grant, revoking the old token would also kill the new one.
// Disconnect revokes at Google (best effort) and clears the token locally; the
// synced data stays until another channel is connected.

import "server-only";
import dbConnect from "@/lib/db";
import IntegrationConnection from "@/models/IntegrationConnection";
import YoutubeChannelDaily from "@/models/YoutubeChannelDaily";
import YoutubeRangeCache from "@/models/YoutubeRangeCache";
import YoutubeVideo from "@/models/YoutubeVideo";
import YoutubeVideoSnapshot from "@/models/YoutubeVideoSnapshot";
import { revokeToken } from "./google";
import { decryptSecret, encryptSecret } from "./secrets";
import { PROVIDER } from "./youtubeRules";

/** The connection (token excluded), or null. */
export async function getYoutubeConnection() {
  await dbConnect();
  return IntegrationConnection.findOne({ provider: PROVIDER }).lean();
}

/** Is a channel connected (token held, not revoked)? */
export const isConnected = (conn) => !!conn?.channelId && conn.status !== "revoked";

async function clearChannelData() {
  await Promise.all([YoutubeVideo.deleteMany({}), YoutubeChannelDaily.deleteMany({}), YoutubeVideoSnapshot.deleteMany({}), YoutubeRangeCache.deleteMany({})]);
}

/**
 * Store the channel + encrypted refresh token after the OAuth callback.
 * @param {{ channel: { id, title, handle, thumb, createdAt }, refreshToken: string, scopes: string[], userId: any, replace: boolean }} input
 * @returns {Promise<{ ok: true, changed: boolean } | { ok: false, code: "exists" }>}
 */
export async function saveYoutubeConnection({ channel, refreshToken, scopes, userId, replace }) {
  await dbConnect();
  const existing = await IntegrationConnection.findOne({ provider: PROVIDER }).select("channelId status").lean();
  const changed = !!existing?.channelId && existing.channelId !== channel.id;
  if (changed && isConnected(existing) && !replace) return { ok: false, code: "exists" };
  if (changed) await clearChannelData();

  const now = new Date();
  await IntegrationConnection.updateOne(
    { provider: PROVIDER },
    {
      $set: {
        channelId: channel.id,
        channelTitle: channel.title,
        channelHandle: channel.handle,
        channelThumb: channel.thumb,
        channelCreatedAt: channel.createdAt,
        refreshTokenEnc: encryptSecret(refreshToken),
        scopes,
        connectedBy: userId,
        connectedAt: now,
        status: "active",
        lastError: null,
        lockedAt: null,
        ...(changed || !existing ? { backfilledAt: null, lastSyncAt: null, lastSyncStatus: null, lastSyncCounts: null, lastSyncDurationMs: null } : {}),
      },
      $setOnInsert: { provider: PROVIDER },
    },
    { upsert: true }
  );
  return { ok: true, changed };
}

/** Revoke at Google (best effort) and clear the token. @returns {{ ok: boolean, revokedAtGoogle: boolean }} */
export async function disconnectYoutube() {
  await dbConnect();
  const conn = await IntegrationConnection.findOne({ provider: PROVIDER }).select("+refreshTokenEnc").lean();
  if (!conn) return { ok: true, revokedAtGoogle: false };
  let revokedAtGoogle = false;
  if (conn.refreshTokenEnc) {
    try {
      revokedAtGoogle = await revokeToken(decryptSecret(conn.refreshTokenEnc));
    } catch {
      revokedAtGoogle = false; // unreadable token: nothing to revoke from here
    }
  }
  await IntegrationConnection.updateOne(
    { _id: conn._id },
    { $set: { refreshTokenEnc: null, scopes: [], status: "revoked", lockedAt: null, lastError: null } }
  );
  return { ok: true, revokedAtGoogle };
}

/** Stored data totals for the settings card. */
export async function youtubeDataTotals() {
  await dbConnect();
  const [videos, linked, days, first, last] = await Promise.all([
    YoutubeVideo.countDocuments(),
    YoutubeVideo.countDocuments({ "linkedTaskIds.0": { $exists: true } }),
    YoutubeChannelDaily.countDocuments(),
    YoutubeChannelDaily.findOne().sort({ date: 1 }).select("date").lean(),
    YoutubeChannelDaily.findOne().sort({ date: -1 }).select("date").lean(),
  ]);
  return { videos, linked, days, firstDay: first?.date ?? null, lastDay: last?.date ?? null };
}
