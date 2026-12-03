// Reports data (rounds 66–67). Server only. EVERY export re-checks the caller (full
// access = superadmin / manager, DB role re-read) and calls notFound() otherwise,
// so the data is guarded even if a page forgets to. Nothing here reaches the client
// except plain display values; Google is only called from here.
//
// Local data: KPIs, the chart and the type mix read YoutubeChannelDaily (Pacific
// days; a type filter reads its `byType` split — days without it make the view
// report `missingSplit`). Subscribers are channel-wide (YouTube does not split them
// by content type).
//
// Live Analytics (each cached 6 h in YoutubeRangeCache):
// - videoViews(start, end): views per video for a range — dimensions=video,
//   filters=video==<ids>, sort=-views. A filter takes up to 500 IDs, but a
//   dimensions=video report returns at most 200 rows (maxResults ≤ 200), so the
//   IDs go 200 per query: one category / Top 10 load = ceil(videos / 200) queries
//   for the range (+ the same for the previous period when compare is on).
//   Cache key "vv|start|end" — shared by the categories card and Top 10, and the
//   type filter is applied locally, so one entry serves every type.
// - the peak-day driver: the top video of the chart's highest day (1 query, "peak|day|type").

import "server-only";
import { cache } from "react";
import dbConnect from "@/lib/db";
import { ANALYTICS_API, youtubeGet } from "@/lib/integrations/google";
import { createMeter } from "@/lib/integrations/quota";
import { flushUsage } from "@/lib/integrations/usageStore";
import { ReconnectError, getYoutubeAccessToken } from "@/lib/integrations/youtubeConnection";
import { PROVIDER, RECONNECT_MESSAGE, bangkokDayKey, chunk, pacificDayKey } from "@/lib/integrations/youtubeRules";
import { formatThaiDay } from "@/lib/projects/format";
import { categoryBreakdown, pickMovers, moverSentence, subscriberDisplay, typeMix } from "@/lib/reports/insights";
import { addDays, pacificBounds } from "@/lib/reports/range";
import { getTaskType } from "@/lib/tasks/types";
import { requireFullReport, requirePlaylistReport } from "@/lib/reports/access";
import IntegrationConnection from "@/models/IntegrationConnection";
import Task from "@/models/Task";
import User from "@/models/User";
import YoutubeChannelDaily from "@/models/YoutubeChannelDaily";
import YoutubePlaylist from "@/models/YoutubePlaylist";
import YoutubeRangeCache, { RANGE_CACHE_TTL_SEC } from "@/models/YoutubeRangeCache";
import YoutubeVideo from "@/models/YoutubeVideo";

const TOP_N = 10;
const IDS_PER_QUERY = 200; // filter limit is 500 IDs, but a video report returns ≤ 200 rows
const PARALLEL = 4;

/** Manager / superadmin or notFound() (round 68: lib/reports/access.js — a Playlist-only role gets 404 here too). */
export async function requireReportViewer() {
  const { me } = await requireFullReport();
  return me;
}

const bkkTime = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Bangkok", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
/** "3 ธ.ค. 2569 · 11:29" (Bangkok, 24 h). */
const syncLabel = (d) => `${formatThaiDay(bangkokDayKey(d), { weekday: false, year: true })} · ${bkkTime.format(new Date(d))}`;

/** Header data: the connection (no token), the data-day bounds and the subscriber total. */
export async function loadReportContext() {
  await requireReportViewer();
  await dbConnect();
  const [conn, latest, firstDay] = await Promise.all([
    IntegrationConnection.findOne({ provider: PROVIDER }).lean(),
    YoutubeChannelDaily.findOne().sort({ date: -1 }).select("date").lean(),
    YoutubeChannelDaily.findOne().sort({ date: 1 }).select("date").lean(),
  ]);
  const connected = !!conn?.channelId && conn.status !== "revoked";
  return {
    state: !connected ? "disconnected" : conn.status === "error" ? "error" : latest ? "ready" : "empty",
    lastError: conn?.lastError ?? null,
    channel: conn?.channelId ? { title: conn.channelTitle || conn.channelId, handle: conn.channelHandle, thumb: conn.channelThumb } : null,
    lastSyncAt: conn?.lastSyncAt ? syncLabel(conn.lastSyncAt) : null,
    lastSyncOk: conn?.lastSyncStatus === "ok",
    subscribers: subscriberDisplay({ computed: conn?.subscribersComputed ?? null, rounded: conn?.subscriberCount ?? null }),
    latestKey: latest?.date ?? null,
    firstKey: firstDay?.date ?? null,
  };
}

/**
 * The YouTube header for the Playlist tab (round 68): channel, subscriber badge and
 * last sync — public-facing facts only. Full access OR the Playlist permission.
 */
export async function loadChannelHeader() {
  await requirePlaylistReport();
  await dbConnect();
  const conn = await IntegrationConnection.findOne({ provider: PROVIDER })
    .select("channelId channelTitle channelHandle status lastSyncAt lastSyncStatus subscribersComputed subscriberCount")
    .lean();
  return {
    channel: conn?.channelId ? { id: conn.channelId, title: conn.channelTitle || conn.channelId, handle: conn.channelHandle } : null,
    lastSyncAt: conn?.lastSyncAt ? syncLabel(conn.lastSyncAt) : null,
    lastSyncOk: conn?.lastSyncStatus === "ok",
    subscribers: subscriberDisplay({ computed: conn?.subscribersComputed ?? null, rounded: conn?.subscriberCount ?? null }),
  };
}

// ─── local daily data ────────────────────────────────────────────────────────
/** One day's value for the type filter (null = this day has no split yet). */
function dayValue(doc, type, field) {
  if (type === "all") return field === "views" ? doc.views ?? 0 : doc.estimatedMinutesWatched ?? 0;
  if (!doc.byType) return null;
  const b = doc.byType[type];
  return (field === "views" ? b?.views : b?.minutes) ?? 0;
}

// Deduped per request: the KPI, chart, mix, categories and Top 10 cards all read it.
const dailyDocs = cache(async (from, to) =>
  YoutubeChannelDaily.find({ date: { $gte: from, $lte: to } })
    .select("date views estimatedMinutesWatched subscribersGained subscribersLost byType")
    .lean()
);

/** Total views of [start, end] for the type (byType for a type; days missing the split are counted). */
function rangeViews(docs, start, end, type) {
  let value = 0;
  let missing = 0;
  for (const d of docs) {
    if (d.date < start || d.date > end) continue;
    const v = dayValue(d, type, "views");
    if (v == null) missing++;
    value += v ?? 0;
  }
  return { value, missing };
}

const publishedMatch = (start, end, type) => {
  const { from, to } = pacificBounds(start, end);
  return { publishedAt: { $gte: from, $lt: to }, privacyStatus: "public", ...(type === "all" ? {} : { contentType: type }) };
};

const publishedCounts = cache(async (start, end) => {
  const rows = await YoutubeVideo.aggregate([{ $match: publishedMatch(start, end, "all") }, { $group: { _id: "$contentType", n: { $sum: 1 } } }]);
  const by = Object.fromEntries(rows.map((r) => [r._id, r.n]));
  return { video: by.video ?? 0, short: by.short ?? 0, live: by.live ?? 0, unknown: by.unknown ?? 0, total: rows.reduce((s, r) => s + r.n, 0) };
});

/**
 * KPI totals + per-day series for the sparklines, the range and the previous period.
 * @param {{ start, end, prevStart, prevEnd, days, type }} r  lib/reports/range.js parseReportParams
 */
export async function loadKpis(r) {
  await requireReportViewer();
  await dbConnect();
  const [docs, pubCur, pubPrev, pubDocs] = await Promise.all([
    dailyDocs(r.prevStart, r.end),
    publishedCounts(r.start, r.end),
    publishedCounts(r.prevStart, r.prevEnd),
    YoutubeVideo.find(publishedMatch(r.start, r.end, r.type)).select("publishedAt").lean(),
  ]);
  const byDate = new Map(docs.map((d) => [d.date, d]));
  const sums = { cur: { views: 0, minutes: 0, subs: 0 }, prev: { views: 0, minutes: 0, subs: 0 } };
  let missingSplit = false;
  for (const d of docs) {
    const s = d.date >= r.start ? sums.cur : sums.prev;
    const v = dayValue(d, r.type, "views");
    const m = dayValue(d, r.type, "minutes");
    if (v == null || m == null) missingSplit = true;
    s.views += v ?? 0;
    s.minutes += m ?? 0;
    s.subs += (d.subscribersGained ?? 0) - (d.subscribersLost ?? 0);
  }
  const pubPerDay = new Map();
  for (const v of pubDocs) {
    const k = pacificDayKey(v.publishedAt);
    pubPerDay.set(k, (pubPerDay.get(k) ?? 0) + 1);
  }
  const series = { views: [], hours: [], subs: [], published: [] };
  for (let i = 0; i < r.days; i++) {
    const date = addDays(r.start, i);
    const d = byDate.get(date);
    series.views.push(d ? dayValue(d, r.type, "views") ?? 0 : 0);
    series.hours.push(d ? (dayValue(d, r.type, "minutes") ?? 0) / 60 : 0);
    series.subs.push(d ? (d.subscribersGained ?? 0) - (d.subscribersLost ?? 0) : 0);
    series.published.push(pubPerDay.get(date) ?? 0);
  }
  const pick = (p) => (r.type === "all" ? p.total : p[r.type]);
  return {
    missingSplit,
    views: { cur: sums.cur.views, prev: sums.prev.views },
    hours: { cur: sums.cur.minutes / 60, prev: sums.prev.minutes / 60 },
    subs: { cur: sums.cur.subs, prev: sums.prev.subs },
    published: { cur: pick(pubCur), prev: pick(pubPrev), split: pubCur },
    avg: { cur: sums.cur.views / r.days, prev: sums.prev.views / r.days },
    series,
    mix: typeMix(docs, r.start, r.end),
    // Round 72: present-mode highlights compare type shares with the previous period.
    mixPrev: typeMix(docs, r.prevStart, r.prevEnd),
  };
}

/** Views per content type for the donut, with the new clips of each type. Always every type. */
export async function loadMix(r) {
  await requireReportViewer();
  await dbConnect();
  const [docs, pub] = await Promise.all([dailyDocs(r.prevStart, r.end), publishedCounts(r.start, r.end)]);
  const mix = typeMix(docs, r.start, r.end);
  return { ...mix, newClips: { video: pub.video, short: pub.short, live: pub.live, other: pub.unknown } };
}

// ─── live Analytics (cached) ─────────────────────────────────────────────────
/**
 * A cached live query. Round 71: a cache MISS gets a usage meter; whatever it
 * spent is added to ApiUsageDaily (source "reportPage") — even when it fails.
 */
async function cached(key, fetcher) {
  const fresh = await YoutubeRangeCache.findOne({ key, fetchedAt: { $gt: new Date(Date.now() - RANGE_CACHE_TTL_SEC * 1000) } }).lean();
  if (fresh) return fresh.payload;
  const meter = createMeter("youtube");
  let payload;
  try {
    payload = await fetcher(meter);
  } finally {
    await flushUsage(meter, "reportPage");
  }
  await YoutubeRangeCache.updateOne({ key }, { $set: { payload, fetchedAt: new Date() } }, { upsert: true });
  return payload;
}

/** videoId → views in [start, end] (Analytics; only videos with views appear). */
async function videoViews(start, end, accessTokenRef) {
  return cached(`vv|${start}|${end}`, async (meter) => {
    // Videos published after the range can't have views in it.
    const { to } = pacificBounds(start, end);
    const ids = (await YoutubeVideo.find({ $or: [{ publishedAt: { $lt: to } }, { publishedAt: null }] }).select("videoId").lean()).map((v) => v.videoId);
    const accessToken = await accessTokenRef();
    const out = {};
    const batches = chunk(ids, IDS_PER_QUERY);
    for (let i = 0; i < batches.length; i += PARALLEL) {
      const results = await Promise.all(
        batches.slice(i, i + PARALLEL).map((batch) =>
          youtubeGet(
            ANALYTICS_API,
            { ids: "channel==MINE", startDate: start, endDate: end, metrics: "views", dimensions: "video", filters: `video==${batch.join(",")}`, sort: "-views", maxResults: IDS_PER_QUERY },
            { accessToken, meter }
          )
        )
      );
      for (const res of results) for (const [videoId, views] of res.rows ?? []) if (Number(views) > 0) out[videoId] = Number(views);
    }
    return out;
  });
}

/** One access token per request, fetched only if a cache misses. */
function tokenOnce() {
  let p = null;
  return () => (p ??= getYoutubeAccessToken());
}

function liveError(err, what) {
  if (err instanceof ReconnectError) return RECONNECT_MESSAGE;
  console.error(`[reports] ${what}: ${err?.name ?? "Error"} ${String(err?.message ?? "").slice(0, 200)}`);
  return err?.quota ? "โควตา YouTube API ของวันนี้หมดแล้ว ลองใหม่พรุ่งนี้" : "โหลดข้อมูลจาก YouTube ไม่สำเร็จ ลองใหม่อีกครั้งในอีกสักครู่";
}

/** The top video of one day for the type (null when none); cached. */
async function peakDriver(day, type, token) {
  const top = await cached(`peak|${day}|${type}`, async (meter) => {
    const res = await youtubeGet(
      ANALYTICS_API,
      { ids: "channel==MINE", startDate: day, endDate: day, metrics: "views", dimensions: "video", sort: "-views", maxResults: 25 },
      { accessToken: await token(), meter }
    );
    const rows = (res.rows ?? []).map(([videoId, views]) => ({ videoId, views: Number(views) || 0 }));
    const local = await YoutubeVideo.find({ videoId: { $in: rows.map((x) => x.videoId) } }).select("videoId contentType title").lean();
    const byId = new Map(local.map((v) => [v.videoId, v]));
    const hit = rows.find((x) => byId.has(x.videoId) && (type === "all" || byId.get(x.videoId).contentType === type));
    return hit ? { videoId: hit.videoId, views: hit.views, title: byId.get(hit.videoId).title || hit.videoId } : null;
  });
  return top;
}

/**
 * Daily views: the range, plus the previous period aligned by day index. Per-type
 * values on every point when the day has the split. The peak day + its top video.
 */
export async function loadChart(r) {
  await requireReportViewer();
  await dbConnect();
  const byDate = new Map((await dailyDocs(r.prevStart, r.end)).map((d) => [d.date, d]));
  const points = [];
  let split = true;
  let missingSplit = false;
  for (let i = 0; i < r.days; i++) {
    const date = addDays(r.start, i);
    const prevDate = addDays(r.prevStart, i);
    const d = byDate.get(date);
    const p = byDate.get(prevDate);
    const cur = d ? dayValue(d, r.type, "views") : null;
    const prev = p ? dayValue(p, r.type, "views") : null;
    if (d && cur == null) missingSplit = true;
    if (d && !d.byType) split = false;
    const bt = d?.byType;
    points.push({
      i,
      date,
      prevDate,
      cur,
      prev,
      ...(bt ? { video: bt.video?.views ?? 0, short: bt.short?.views ?? 0, live: bt.live?.views ?? 0, other: bt.other?.views ?? 0 } : {}),
    });
  }
  let peak = null;
  for (const pt of points) if (pt.cur != null && pt.cur > 0 && (!peak || pt.cur > peak.views)) peak = { i: pt.i, date: pt.date, views: pt.cur };
  let driver = null;
  if (peak) {
    try {
      driver = await peakDriver(peak.date, r.type, tokenOnce());
    } catch (err) {
      liveError(err, "peak driver"); // the chart still renders, just without "ดันโดย"
    }
  }
  return { missingSplit, split, points, peak: peak ? { ...peak, driver } : null };
}

// ─── Top 10 ──────────────────────────────────────────────────────────────────
const thumbOf = (t = {}) => t.medium ?? t.high ?? t.default ?? null;
const pad2 = (n) => String(n).padStart(2, "0");
const VIDEO_FIELDS = "videoId title thumbnails contentType publishedAt durationSec lifetime linkedTaskIds";

async function taskLinks(docs) {
  const ids = [...new Set(docs.map((v) => v.linkedTaskIds?.[0]).filter(Boolean).map(String))];
  if (!ids.length) return new Map();
  const tasks = await Task.find({ _id: { $in: ids } }).select("type number folderId assignee").lean();
  const users = await User.find({ _id: { $in: tasks.map((t) => t.assignee).filter(Boolean) } }).select("name").lean();
  const names = new Map(users.map((u) => [String(u._id), u.name]));
  return new Map(
    tasks.map((t) => [
      String(t._id),
      {
        id: String(t._id),
        code: `${getTaskType(t.type)?.label ?? t.type} ${t.folderId || `TASK ${pad2(t.number)}`}`,
        assignee: t.assignee ? names.get(String(t.assignee)) ?? null : null,
      },
    ])
  );
}

function rowView(v, inRange, total, tasks) {
  const taskId = v.linkedTaskIds?.[0] ? String(v.linkedTaskIds[0]) : null;
  return {
    videoId: v.videoId,
    title: v.title || v.videoId,
    thumb: thumbOf(v.thumbnails),
    type: v.contentType,
    durationSec: v.durationSec ?? 0,
    published: v.publishedAt ? formatThaiDay(bangkokDayKey(v.publishedAt), { weekday: false, year: true }) : "—",
    views: inRange,
    lifetime: v.lifetime?.views ?? 0,
    share: inRange != null && total ? (inRange / total) * 100 : null,
    task: taskId ? tasks.get(taskId) ?? { id: taskId, code: "งาน", assignee: null } : null,
  };
}

/**
 * Top 10 rows, or { error } with a Thai message (the card shows it; the page still renders).
 * gained = most views in the range (any publish date); published = videos published
 * in the range, by views in the range (lifetime views if YouTube can't be reached).
 */
export async function loadTop10(r) {
  await requireReportViewer();
  await dbConnect();
  const docs = await dailyDocs(r.prevStart, r.end);
  let views = null;
  let liveFail = null;
  try {
    views = await videoViews(r.start, r.end, tokenOnce());
  } catch (err) {
    liveFail = liveError(err, `top10 ${r.top}`);
  }
  const local = rangeViews(docs, r.start, r.end, r.type);
  const total = local.missing ? Object.values(views ?? {}).reduce((s, n) => s + n, 0) : local.value;

  if (r.top === "published") {
    const list = await YoutubeVideo.find(publishedMatch(r.start, r.end, r.type)).select(VIDEO_FIELDS).lean();
    const ranked = views
      ? list.sort((a, b) => (views[b.videoId] ?? 0) - (views[a.videoId] ?? 0) || (b.lifetime?.views ?? 0) - (a.lifetime?.views ?? 0))
      : list.sort((a, b) => (b.lifetime?.views ?? 0) - (a.lifetime?.views ?? 0));
    const top = ranked.slice(0, TOP_N);
    const tasks = await taskLinks(top);
    return { rows: top.map((v) => rowView(v, views ? views[v.videoId] ?? 0 : null, total, tasks)), partial: liveFail };
  }

  if (!views) return { error: liveFail };
  const ranked = Object.entries(views).sort((a, b) => b[1] - a[1]);
  // "ทั้งหมด": the first ones are enough; a type (e.g. Live) may sit far down the list.
  const ids = (r.type === "all" ? ranked.slice(0, 50) : ranked).map(([id]) => id);
  const vdocs = await YoutubeVideo.find({ videoId: { $in: ids } }).select(VIDEO_FIELDS).lean();
  const byId = new Map(vdocs.map((v) => [v.videoId, v]));
  const top = [];
  for (const [id, n] of ranked) {
    const v = byId.get(id);
    if (!v || (r.type !== "all" && v.contentType !== r.type)) continue;
    top.push([v, n]);
    if (top.length === TOP_N) break;
  }
  const tasks = await taskLinks(top.map(([v]) => v));
  return { rows: top.map(([v, n]) => rowView(v, n, total, tasks)) };
}

// ─── Categories (playlists) ──────────────────────────────────────────────────
/**
 * Views per primary playlist for the range (and the previous period when compare
 * is on), "ใหม่ N คลิป" from local publishedAt, the biggest mover up / down.
 * Rows add up to the channel total of the range (the "ไม่อยู่ใน playlist ใด" row
 * takes the rest). { error } on a YouTube failure.
 */
export async function loadCategories(r) {
  await requireReportViewer();
  await dbConnect();
  const [docs, playlists, videos] = await Promise.all([
    dailyDocs(r.prevStart, r.end),
    YoutubePlaylist.find().select("playlistId title").lean(),
    YoutubeVideo.find(r.type === "all" ? {} : { contentType: r.type }).select("videoId title primaryPlaylistId publishedAt privacyStatus").lean(),
  ]);
  if (!playlists.length) return { empty: true };
  let cur;
  let prev = {};
  try {
    const token = tokenOnce();
    cur = await videoViews(r.start, r.end, token);
    if (r.compare) prev = await videoViews(r.prevStart, r.prevEnd, token);
  } catch (err) {
    return { error: liveError(err, "categories") };
  }
  const { from, to } = pacificBounds(r.start, r.end);
  const localCur = rangeViews(docs, r.start, r.end, r.type);
  const localPrev = rangeViews(docs, r.prevStart, r.prevEnd, r.type);
  const sum = (m) => Object.values(m).reduce((s, n) => s + n, 0);
  const typed = new Set(videos.map((v) => v.videoId));
  const only = (m) => (r.type === "all" ? m : Object.fromEntries(Object.entries(m).filter(([id]) => typed.has(id))));
  const curT = only(cur);
  const prevT = only(prev);
  const b = categoryBreakdown({
    playlists,
    videos: videos.map((v) => ({
      videoId: v.videoId,
      title: v.title,
      primaryPlaylistId: v.primaryPlaylistId ?? null,
      isNew: v.privacyStatus === "public" && v.publishedAt >= from && v.publishedAt < to,
    })),
    cur: curT,
    prev: prevT,
    // The daily table is the channel total (KPI hero); without the split for some days, the per-video sum.
    total: localCur.missing ? sum(curT) : localCur.value,
    prevTotal: localPrev.missing ? sum(prevT) : localPrev.value,
  });
  const movers = r.compare ? pickMovers(b.all) : { up: null, down: null };
  const mover = (row, dir) => (row ? { title: row.title, color: row.color, deltaPct: row.deltaPct, sentence: moverSentence(row, dir) } : null);
  return {
    total: b.total,
    rows: b.rows.map(({ playlistId, title, views, pct, deltaPct, newClips, color }) => ({ playlistId, title, views, pct, deltaPct, newClips, color })),
    more: b.more,
    unassigned: b.unassigned,
    up: mover(movers.up, "up"),
    down: mover(movers.down, "down"),
  };
}

// ─── Export (round 72) ───────────────────────────────────────────────────────
/**
 * Rows for the CSV export: one per day of the range (totals + type split + watch
 * hours + subscribers) and one per video with views in the range (rank, type,
 * lifetime, primary playlist). Same filters as the page; per-video views come from
 * the same cached Analytics map as Top 10 / หมวดหมู่ (no extra cost when warm).
 * @returns {{ daily: object[], videos: object[], videoError: string | null }}
 */
export async function loadExportRows(r) {
  await requireReportViewer();
  await dbConnect();
  const docs = await dailyDocs(r.prevStart, r.end);
  const byDate = new Map(docs.map((d) => [d.date, d]));
  const daily = [];
  for (let i = 0; i < r.days; i++) {
    const date = addDays(r.start, i);
    const d = byDate.get(date);
    if (!d) continue;
    const bt = d.byType;
    daily.push({
      section: "daily",
      date,
      views: dayValue(d, r.type, "views") ?? "",
      views_long: bt ? bt.video?.views ?? 0 : "",
      views_shorts: bt ? bt.short?.views ?? 0 : "",
      views_live: bt ? bt.live?.views ?? 0 : "",
      watch_hours: Math.round(((dayValue(d, r.type, "minutes") ?? 0) / 60) * 10) / 10,
      subs_gained: d.subscribersGained ?? 0,
      subs_lost: d.subscribersLost ?? 0,
    });
  }

  let views = null;
  let videoError = null;
  try {
    views = await videoViews(r.start, r.end, tokenOnce());
  } catch (err) {
    videoError = liveError(err, "export");
  }
  const videos = [];
  if (views) {
    const ids = Object.keys(views);
    const vdocs = ids.length ? await YoutubeVideo.find({ videoId: { $in: ids } }).select("videoId title contentType publishedAt lifetime primaryPlaylistId").lean() : [];
    const pls = await YoutubePlaylist.find({ playlistId: { $in: [...new Set(vdocs.map((v) => v.primaryPlaylistId).filter(Boolean))] } }).select("playlistId title").lean();
    const plTitle = new Map(pls.map((p) => [p.playlistId, p.title]));
    vdocs
      .filter((v) => r.type === "all" || v.contentType === r.type)
      .sort((a, b) => (views[b.videoId] ?? 0) - (views[a.videoId] ?? 0))
      .forEach((v, i) =>
        videos.push({
          section: "video",
          rank: i + 1,
          video_id: v.videoId,
          title: v.title ?? "",
          type: v.contentType,
          published: v.publishedAt ? bangkokDayKey(v.publishedAt) : "",
          views_in_range: views[v.videoId] ?? 0,
          lifetime_views: v.lifetime?.views ?? 0,
          primary_playlist: v.primaryPlaylistId ? plTitle.get(v.primaryPlaylistId) ?? v.primaryPlaylistId : "",
          youtube_url: `https://www.youtube.com/watch?v=${v.videoId}`,
        })
      );
  }
  return { daily, videos, videoError };
}
