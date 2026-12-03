// YouTube daily sync (rounds 65–66). Server only. Triggers: the cron route
// (/api/cron/youtube-sync, daily ~03:10 Bangkok) and "Sync ตอนนี้" on
// Team Management → การเชื่อมต่อ.
//
// Idempotent, safe to re-run: every write is an upsert by a natural key
// (videoId · date · videoId+date). Single flight via IntegrationConnection.lockedAt.
//
// TWO PHASES so a hard failure writes nothing partial: (1) FETCH everything from
// Google into memory — any error aborts before a single DB write; (2) WRITE.
// (The write phase itself is plain upserts, not a transaction: a DB error there
// can leave some rows written, and the next run simply overwrites them.)
//
// (a) Uploads: channels.list → uploads playlist → playlistItems.list (50/page) →
//     videos.list in batches of 50 (snippet, contentDetails, statistics,
//     liveStreamingDetails, status). Upsert YoutubeVideo + today's (Bangkok)
//     YoutubeVideoSnapshot. Never search.list.
//     Content type (round 66) — re-derived for EVERY video on EVERY sync
//     (youtubeRules.js classifyVideo: analytics → live-details → duration → none).
//     The Analytics answer: reports.query dimensions=video,creatorContentType,
//     filters=video==<50 ids>, startDate = the channel's creation (never before
//     2019-01-01, when the dimension starts) → today; ≤ 50 ids × a few types per
//     query stays well under maxResults=200. A video with no activity since then
//     has no row and falls to the next rule. A 400 (combination rejected) → no
//     Analytics answers this run, the other rules still apply.
// (b) Channel daily totals: Analytics dimensions=day. First run = backfill from the
//     channel's creation (or 3 years back if earlier), one query per calendar year;
//     later runs = the last 7 days, overwritten. `day` is a PACIFIC TIME day (see
//     lib/integrations/youtubeRules.js).
//     Round 66 — the same days split by type (dimensions=day,creatorContentType;
//     views + estimatedMinutesWatched) into YoutubeChannelDaily.byType, backfilled
//     once (typeBackfilledAt) with the same yearly chunks, then the last 7 days.
// (c) Links: YouTube IDs parsed from Post tasks' publish links
//     (flow.publishLinks[].url) → YoutubeVideo.linkedTaskIds.
// (d) Round 67 — playlists: playlists.list (channelId, 50/page) + playlistItems.list
//     per playlist (videoId, position, snippet.publishedAt = date added) → upsert
//     YoutubePlaylist; playlists YouTube no longer returns are deleted. Every
//     upload's ONE primary playlist (youtubeRules.js primaryPlaylist: added first)
//     → YoutubeVideo.primaryPlaylistId. Counts: playlistMulti (in 2+), playlistNone.
//     A playlist deleted between the two calls (404) is skipped, not an error.
// (e) Round 67 — subscribers: one Analytics query with no dimensions, channel
//     creation → today: subscribersGained − subscribersLost → subscribersComputed;
//     plus channels.list statistics (subscriberCount, rounded; viewCount).
//
// Quota (Data API 1 unit per list call, Analytics 1 per query): youtubeRules.js estimateQuota.
// Round 71: every call goes through youtubeGet with this run's meter; each run is a
// SyncRun (trigger · status · usage · counts) and its usage lands in ApiUsageDaily.

import "server-only";
import dbConnect from "@/lib/db";
import IntegrationConnection from "@/models/IntegrationConnection";
import Task from "@/models/Task";
import YoutubeChannelDaily from "@/models/YoutubeChannelDaily";
import YoutubePlaylist from "@/models/YoutubePlaylist";
import YoutubeVideo from "@/models/YoutubeVideo";
import YoutubeVideoSnapshot from "@/models/YoutubeVideoSnapshot";
import { ANALYTICS_API, DATA_API, youtubeGet } from "./google";
import { RUN_LOCK_MS, createMeter } from "./quota";
import { flushUsage, runUsageFields } from "./usageStore";
import SyncRun from "@/models/SyncRun";
import { ReconnectError, getYoutubeAccessToken } from "./youtubeConnection";
import { SUBSCRIBER_TOLERANCE, subscriberDisplay } from "@/lib/reports/insights";
import {
  BATCH,
  DAILY_BUCKETS,
  PROVIDER,
  RECONNECT_MESSAGE,
  assignPrimaryPlaylists,
  backfillChunks,
  bangkokDayKey,
  chunk,
  classifyVideo,
  contentTypeStart,
  dailyTypeBucket,
  extractYoutubeIds,
  isoDurationSec,
  pacificDayKey,
  playlistQuota,
  recentRange,
} from "./youtubeRules";

const MAX_UPLOAD_PAGES = 200; // 10,000 videos — a runaway-pagination guard
const MAX_PLAYLIST_PAGES = 40; // 2,000 playlists
const MAX_PLAYLIST_ITEM_PAGES = 100; // 5,000 entries in one playlist

/** Analytics response → array of objects keyed by column name. */
const analyticsRows = (res) => {
  const names = (res?.columnHeaders ?? []).map((h) => h.name);
  return (res?.rows ?? []).map((r) => Object.fromEntries(names.map((n, i) => [n, r[i]])));
};

const thumbUrls = (t = {}) => Object.fromEntries(["default", "medium", "high", "maxres"].filter((k) => t[k]?.url).map((k) => [k, t[k].url]));

async function fetchUploads(conn, ctx) {
  const ch = await youtubeGet(`${DATA_API}/channels`, { part: "snippet,contentDetails,statistics", id: conn.channelId }, ctx);
  const channel = ch.items?.[0];
  if (!channel) throw new Error("ไม่พบช่องที่เชื่อมต่อไว้ใน YouTube (ช่องถูกลบหรือสิทธิ์เปลี่ยน?)");
  const uploads = channel.contentDetails?.relatedPlaylists?.uploads;

  const ids = [];
  let pageToken = "";
  for (let page = 0; uploads && page < MAX_UPLOAD_PAGES; page++) {
    const res = await youtubeGet(
      `${DATA_API}/playlistItems`,
      { part: "contentDetails", playlistId: uploads, maxResults: BATCH, ...(pageToken ? { pageToken } : {}) },
      ctx
    );
    for (const it of res.items ?? []) if (it.contentDetails?.videoId) ids.push(it.contentDetails.videoId);
    pageToken = res.nextPageToken ?? "";
    if (!pageToken) break;
  }

  const videos = [];
  for (const batch of chunk([...new Set(ids)])) {
    const res = await youtubeGet(
      `${DATA_API}/videos`,
      { part: "snippet,contentDetails,statistics,liveStreamingDetails,status", id: batch.join(","), maxResults: BATCH },
      ctx
    );
    videos.push(...(res.items ?? []));
  }
  return { channel, videos };
}

/** videoId → raw creatorContentType (the type with the most views); `supported: false` when the query shape is rejected. */
async function fetchContentTypes(ids, { startKey, todayKey }, ctx) {
  const raw = new Map();
  for (const batch of chunk(ids)) {
    let res;
    try {
      res = await youtubeGet(
        ANALYTICS_API,
        {
          ids: "channel==MINE",
          startDate: startKey,
          endDate: todayKey,
          metrics: "views",
          dimensions: "video,creatorContentType",
          filters: `video==${batch.join(",")}`,
          sort: "-views",
          maxResults: 200,
        },
        ctx
      );
    } catch (err) {
      if (err?.status === 400) return { raw, supported: false };
      throw err;
    }
    const best = new Map();
    for (const r of analyticsRows(res)) {
      const views = Number(r.views) || 0;
      if (!best.has(r.video) || views > best.get(r.video).views) best.set(r.video, { views, type: r.creatorContentType });
    }
    for (const [id, { type }] of best) raw.set(id, type == null ? null : String(type));
  }
  return { raw, supported: true };
}

/** Every playlist of the channel with its entries (round 67). */
async function fetchPlaylists(channelId, ctx) {
  const lists = [];
  let pageToken = "";
  for (let page = 0; page < MAX_PLAYLIST_PAGES; page++) {
    const res = await youtubeGet(
      `${DATA_API}/playlists`,
      { part: "snippet,contentDetails,status", channelId, maxResults: BATCH, ...(pageToken ? { pageToken } : {}) },
      ctx
    );
    lists.push(...(res.items ?? []));
    pageToken = res.nextPageToken ?? "";
    if (!pageToken) break;
  }

  const out = [];
  for (const pl of lists) {
    const items = [];
    let token = "";
    let gone = false;
    for (let page = 0; page < MAX_PLAYLIST_ITEM_PAGES; page++) {
      let res;
      try {
        res = await youtubeGet(
          `${DATA_API}/playlistItems`,
          { part: "snippet,contentDetails", playlistId: pl.id, maxResults: BATCH, ...(token ? { pageToken: token } : {}) },
          ctx
        );
      } catch (err) {
        if (err?.status === 404) {
          gone = true; // deleted between playlists.list and now
          break;
        }
        throw err;
      }
      for (const it of res.items ?? []) {
        const videoId = it.contentDetails?.videoId ?? it.snippet?.resourceId?.videoId;
        if (!videoId) continue;
        items.push({
          videoId,
          position: Number(it.snippet?.position) || 0,
          addedAt: it.snippet?.publishedAt ? new Date(it.snippet.publishedAt) : null,
        });
      }
      token = res.nextPageToken ?? "";
      if (!token) break;
    }
    if (gone) continue;
    out.push({
      playlistId: pl.id,
      title: pl.snippet?.title ?? "",
      description: pl.snippet?.description ?? "",
      thumbnails: thumbUrls(pl.snippet?.thumbnails),
      privacyStatus: pl.status?.privacyStatus ?? null,
      itemCount: Number(pl.contentDetails?.itemCount) || items.length,
      publishedAt: pl.snippet?.publishedAt ? new Date(pl.snippet.publishedAt) : null,
      items: items.sort((a, b) => a.position - b.position),
    });
  }
  return out;
}

/** Lifetime net subscribers from Analytics (no dimensions); null when the query shape is rejected. */
async function fetchSubscriberTotal({ startKey, endKey }, ctx) {
  try {
    const res = await youtubeGet(
      ANALYTICS_API,
      { ids: "channel==MINE", startDate: startKey, endDate: endKey, metrics: "subscribersGained,subscribersLost" },
      ctx
    );
    const [row] = analyticsRows(res);
    if (!row) return 0;
    return (Number(row.subscribersGained) || 0) - (Number(row.subscribersLost) || 0);
  } catch (err) {
    if (err?.status === 400) return null;
    throw err;
  }
}

const analyticsDaily = (ranges, { metrics, dimensions }, ctx) =>
  ranges.reduce(
    async (acc, { start, end }) => [
      ...(await acc),
      ...analyticsRows(
        await youtubeGet(ANALYTICS_API, { ids: "channel==MINE", startDate: start, endDate: end, metrics, dimensions, sort: "day" }, ctx)
      ),
    ],
    Promise.resolve([])
  );

/**
 * Day × content type rows → Map day → byType. Every day of `ranges` up to the
 * last day YouTube returned gets an entry (missing buckets = 0), so a day that
 * simply had no Shorts views is 0, not "unknown".
 */
function byTypeDays(rows, ranges) {
  const out = new Map();
  const empty = () => Object.fromEntries(DAILY_BUCKETS.map((b) => [b, { views: 0, minutes: 0 }]));
  const lastDay = rows.reduce((m, r) => (r.day > m ? r.day : m), "");
  for (const { start, end } of ranges) {
    for (let d = start; d <= end && d <= lastDay; d = nextDay(d)) out.set(d, empty());
  }
  for (const r of rows) {
    if (!out.has(r.day)) out.set(r.day, empty());
    const b = out.get(r.day)[dailyTypeBucket(r.creatorContentType)];
    b.views += Number(r.views) || 0;
    b.minutes += Number(r.estimatedMinutesWatched) || 0;
  }
  return out;
}
function nextDay(key) {
  const d = new Date(`${key}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + 1);
  return d.toISOString().slice(0, 10);
}

/** videoId → Post task ids, from every Post's publish links. */
async function loadTaskLinks() {
  const posts = await Task.find({ type: "post", "flow.publishLinks.url": { $regex: "youtu", $options: "i" } })
    .select("_id flow.publishLinks")
    .lean();
  const byVideo = new Map();
  for (const t of posts) {
    for (const id of extractYoutubeIds((t.flow?.publishLinks ?? []).map((l) => l?.url))) {
      if (!byVideo.has(id)) byVideo.set(id, []);
      byVideo.get(id).push(t._id);
    }
  }
  return { posts: posts.length, byVideo };
}

/** Everything from Google, nothing written. */
async function fetchAll(conn, ctx, now) {
  const todayPt = pacificDayKey(now);
  const { channel, videos } = await fetchUploads(conn, ctx);
  const createdKey = pacificDayKey(conn.channelCreatedAt ?? channel.snippet?.publishedAt ?? now);

  const { raw, supported } = await fetchContentTypes(
    videos.map((v) => v.id),
    { startKey: contentTypeStart(createdKey), todayKey: todayPt },
    ctx
  );

  const backfill = !conn.backfilledAt;
  const ranges = backfill ? backfillChunks(createdKey, todayPt) : [recentRange(todayPt)];
  const daily = await analyticsDaily(ranges, { metrics: "views,estimatedMinutesWatched,subscribersGained,subscribersLost", dimensions: "day" }, ctx);

  const typeBackfill = !conn.typeBackfilledAt;
  const typedRanges = typeBackfill ? backfillChunks(createdKey, todayPt) : [recentRange(todayPt)];
  let typed = null;
  try {
    typed = byTypeDays(await analyticsDaily(typedRanges, { metrics: "views,estimatedMinutesWatched", dimensions: "day,creatorContentType" }, ctx), typedRanges);
  } catch (err) {
    if (err?.status !== 400) throw err; // 400 = the combination is rejected: keep going without the split
  }

  const playlists = await fetchPlaylists(conn.channelId, ctx);
  const subscribersComputed = await fetchSubscriberTotal({ startKey: createdKey, endKey: todayPt }, ctx);

  return { channel, videos, raw, supported, backfill, ranges, daily, typeBackfill, typedRanges, typed, playlists, subscribersComputed };
}

async function writeAll(f, links, now) {
  const today = bangkokDayKey(now);
  const counts = { short: 0, video: 0, live: 0, unknown: 0 };
  const source = { analytics: 0, "live-details": 0, duration: 0, none: 0 };
  const rawSeen = {};
  const videoOps = [];
  const snapOps = [];
  const { primary, multi, none } = assignPrimaryPlaylists(f.playlists, f.videos.map((v) => v.id));
  for (const v of f.videos) {
    const durationSec = isoDurationSec(v.contentDetails?.duration);
    const analytics = f.raw.get(v.id) ?? null;
    if (analytics != null) rawSeen[analytics] = (rawSeen[analytics] ?? 0) + 1;
    const { type, source: from } = classifyVideo({ analytics, live: !!v.liveStreamingDetails, durationSec });
    counts[type]++;
    source[from]++;
    const views = Number(v.statistics?.viewCount) || 0;
    videoOps.push({
      updateOne: {
        filter: { videoId: v.id },
        update: {
          $set: {
            title: v.snippet?.title ?? "",
            publishedAt: v.snippet?.publishedAt ? new Date(v.snippet.publishedAt) : null,
            durationSec,
            thumbnails: thumbUrls(v.snippet?.thumbnails),
            contentType: type,
            contentTypeSource: from,
            contentTypeRaw: analytics,
            privacyStatus: v.status?.privacyStatus ?? null,
            lifetime: { views, likes: Number(v.statistics?.likeCount) || 0, comments: Number(v.statistics?.commentCount) || 0 },
            lifetimeFetchedAt: now,
            linkedTaskIds: links.byVideo.get(v.id) ?? [],
            primaryPlaylistId: primary.get(v.id) ?? null,
          },
        },
        upsert: true,
      },
    });
    snapOps.push({ updateOne: { filter: { videoId: v.id, date: today }, update: { $set: { lifetimeViews: views } }, upsert: true } });
  }

  // One op per day: totals and / or the type split (their ranges differ on the
  // first sync after round 66: totals = last 7 days, split = 3-year backfill).
  const dayDocs = new Map();
  const doc = (day) => dayDocs.get(day) ?? dayDocs.set(day, {}).get(day);
  for (const r of f.daily) {
    Object.assign(doc(r.day), {
      views: Number(r.views) || 0,
      estimatedMinutesWatched: Number(r.estimatedMinutesWatched) || 0,
      subscribersGained: Number(r.subscribersGained) || 0,
      subscribersLost: Number(r.subscribersLost) || 0,
    });
  }
  for (const [day, byType] of f.typed ?? []) doc(day).byType = byType;
  const dayOps = [...dayDocs].map(([date, set]) => ({
    updateOne: { filter: { date }, update: { $set: { ...set, fetchedAt: now } }, upsert: true },
  }));

  const playlistOps = f.playlists.map((p) => ({
    updateOne: { filter: { playlistId: p.playlistId }, update: { $set: { ...p, syncedAt: now } }, upsert: true },
  }));

  let newVideos = 0;
  if (videoOps.length) newVideos = (await YoutubeVideo.bulkWrite(videoOps, { ordered: false })).upsertedCount ?? 0;
  if (snapOps.length) await YoutubeVideoSnapshot.bulkWrite(snapOps, { ordered: false });
  if (dayOps.length) await YoutubeChannelDaily.bulkWrite(dayOps, { ordered: false });
  if (playlistOps.length) await YoutubePlaylist.bulkWrite(playlistOps, { ordered: false });
  // Playlists removed on YouTube go here too (the fetch phase completed, so the list is whole).
  const removedPlaylists = (await YoutubePlaylist.deleteMany({ playlistId: { $nin: f.playlists.map((p) => p.playlistId) } })).deletedCount ?? 0;

  // Videos no longer in the uploads list (deleted / made private elsewhere) keep their
  // row; their links are refreshed too.
  const fetched = new Set(f.videos.map((v) => v.id));
  const staleLinked = [...links.byVideo.keys()].filter((id) => !fetched.has(id));
  if (staleLinked.length) {
    await YoutubeVideo.bulkWrite(
      staleLinked.map((id) => ({ updateOne: { filter: { videoId: id }, update: { $set: { linkedTaskIds: links.byVideo.get(id) } } } })),
      { ordered: false }
    );
  }
  await YoutubeVideo.updateMany({ videoId: { $nin: [...fetched, ...staleLinked] }, "linkedTaskIds.0": { $exists: true } }, { $set: { linkedTaskIds: [] } });

  const linkedIds = [...links.byVideo.keys()];
  const known = new Set((await YoutubeVideo.find({ videoId: { $in: linkedIds } }).select("videoId").lean()).map((v) => v.videoId));
  const matched = linkedIds.filter((id) => known.has(id));
  const days = f.daily.map((r) => r.day).sort();
  return {
    videos: f.videos.length,
    newVideos,
    snapshots: snapOps.length,
    days: f.daily.length,
    dayRange: days.length ? { from: days[0], to: days.at(-1) } : null,
    backfill: f.backfill,
    ranges: f.ranges.length,
    types: counts,
    typeSource: source,
    typeRawValues: rawSeen,
    typeMethod: f.supported ? "creatorContentType" : "fallback only (Analytics rejected video,creatorContentType)",
    byTypeDays: f.typed ? f.typed.size : 0,
    byTypeSupported: !!f.typed,
    typeBackfill: f.typeBackfill && !!f.typed,
    playlists: f.playlists.length,
    playlistItems: f.playlists.reduce((s, p) => s + p.items.length, 0),
    playlistCalls: playlistQuota(f.playlists.map((p) => p.items.length)),
    removedPlaylists,
    playlistMulti: multi,
    playlistNone: none,
    subscribersComputed: f.subscribersComputed,
    linkPosts: links.posts,
    linkIds: linkedIds.length,
    linkedVideos: matched.length,
    linkedTasks: new Set(matched.flatMap((id) => links.byVideo.get(id).map(String))).size,
    unmatchedIds: linkedIds.length - matched.length,
  };
}

/**
 * Run the sync.
 * @param {{ reason?: string }} [opts]
 * @returns {Promise<{ skipped: true } | { ok: true, counts: object } | { ok: false, error: string, notConnected?: boolean }>}
 */
export async function syncYoutube({ reason = "manual", trigger = "manual", triggeredBy = null, slot = null } = {}) {
  await dbConnect();
  const now = new Date();
  const runBase = { provider: PROVIDER, trigger, triggeredBy, slot, startedAt: now };
  const skip = async (error) => {
    await SyncRun.create({ ...runBase, finishedAt: new Date(), durationMs: 0, status: "skipped", error });
  };
  const conn = await IntegrationConnection.findOne({ provider: PROVIDER }).select("+refreshTokenEnc").lean();
  if (!conn?.refreshTokenEnc || conn.status === "revoked") {
    await skip("ยังไม่ได้เชื่อมต่อช่อง YouTube");
    return { ok: false, notConnected: true, error: "ยังไม่ได้เชื่อมต่อช่อง YouTube" };
  }

  // Round 71: the run lock shared by cron and manual runs (stale after 15 min).
  const locked = await IntegrationConnection.findOneAndUpdate(
    { _id: conn._id, $or: [{ lockedAt: null }, { lockedAt: { $lt: new Date(now.getTime() - RUN_LOCK_MS) } }] },
    { $set: { lockedAt: now } },
    { returnDocument: "after" }
  );
  if (!locked) {
    await skip("กำลัง Sync อยู่");
    return { skipped: true };
  }
  // A run left "running" by a crashed / timed-out invocation can't be finished any more.
  await SyncRun.updateMany(
    { provider: PROVIDER, status: "running", startedAt: { $lt: new Date(now.getTime() - RUN_LOCK_MS) } },
    { $set: { status: "failed", error: "หยุดกลางคัน (หมดเวลา)", finishedAt: now } }
  );
  const t0 = Date.now();
  const run = await SyncRun.create({ ...runBase, status: "running" });
  const meter = createMeter(PROVIDER);
  const finishRun = async (set) => {
    await SyncRun.updateOne({ _id: run._id }, { $set: { finishedAt: new Date(), durationMs: Date.now() - t0, ...runUsageFields(meter), ...set } });
    await flushUsage(meter, "sync");
  };

  try {
    const ctx = { accessToken: await getYoutubeAccessToken(conn), meter };
    const fetched = await fetchAll(conn, ctx, now);
    const links = await loadTaskLinks();
    const usage = runUsageFields(meter);
    const counts = { ...(await writeAll(fetched, links, now)), apiCalls: usage.dataApiUnits + usage.analyticsRequests };
    const snippet = fetched.channel.snippet ?? {};
    const stats = fetched.channel.statistics ?? {};
    const rounded = stats.hiddenSubscriberCount ? null : Number(stats.subscriberCount ?? NaN);
    const subs = subscriberDisplay({ computed: fetched.subscribersComputed, rounded: Number.isFinite(rounded) ? rounded : null });
    if (subs.warn) {
      console.warn(`[youtube-sync] subscribers: computed ${fetched.subscribersComputed} vs channels.list ${rounded} (> ${SUBSCRIBER_TOLERANCE * 100}% apart) — the report shows ≈ the rounded value`);
    }
    await IntegrationConnection.updateOne(
      { _id: conn._id },
      {
        $set: {
          status: "active",
          lastSyncAt: new Date(),
          lastSyncStatus: "ok",
          lastSyncReason: String(reason).slice(0, 40),
          lastSyncDurationMs: Date.now() - t0,
          lastSyncCounts: counts,
          lastError: null,
          lockedAt: null,
          // A rejected lifetime query keeps the last good total.
          ...(fetched.subscribersComputed == null ? {} : { subscribersComputed: fetched.subscribersComputed, subscribersComputedAt: new Date() }),
          subscriberCount: Number.isFinite(rounded) ? rounded : null,
          viewCount: stats.viewCount != null ? Number(stats.viewCount) || 0 : null,
          statsFetchedAt: new Date(),
          ...(fetched.backfill ? { backfilledAt: new Date() } : {}),
          ...(fetched.typeBackfill && fetched.typed ? { typeBackfilledAt: new Date() } : {}),
          ...(snippet.title ? { channelTitle: snippet.title } : {}),
          ...(snippet.customUrl ? { channelHandle: snippet.customUrl } : {}),
          ...(snippet.thumbnails ? { channelThumb: snippet.thumbnails.medium?.url ?? snippet.thumbnails.default?.url ?? conn.channelThumb } : {}),
        },
      }
    );
    await finishRun({ status: "success", counts: { videos: counts.videos ?? 0, playlists: counts.playlists ?? 0, days: (counts.days ?? 0) + (counts.byTypeDays ?? 0) } });
    return { ok: true, counts };
  } catch (err) {
    const reconnect = err instanceof ReconnectError || !!err?.invalidGrant;
    const error = reconnect
      ? RECONNECT_MESSAGE
      : err?.quota
        ? "โควตา YouTube API ของวันนี้หมดแล้ว (รีเซ็ตเที่ยงคืนเวลาแปซิฟิก) — ระบบจะลองใหม่ในรอบถัดไป"
        : `Sync ไม่สำเร็จ: ${String(err?.message || "unknown error").slice(0, 240)}`;
    // Messages never contain tokens (lib/integrations/google.js).
    console.error(`[youtube-sync] ${reason}: ${err?.name ?? "Error"} ${String(err?.message ?? "").slice(0, 240)}`);
    await IntegrationConnection.updateOne(
      { _id: conn._id },
      {
        $set: {
          ...(reconnect ? { status: "error" } : {}),
          lastSyncAt: new Date(),
          lastSyncStatus: "error",
          lastSyncReason: String(reason).slice(0, 40),
          lastSyncDurationMs: Date.now() - t0,
          lastError: error,
          lockedAt: null,
        },
      }
    );
    await finishRun({ status: "failed", error: error.slice(0, 200) });
    return { ok: false, error };
  }
}
