// Reports data (round 66). Server only. EVERY export re-checks the caller (full
// access = superadmin / manager, DB role re-read) and calls notFound() otherwise,
// so the data is guarded even if a page forgets to. Nothing here reaches the client
// except plain display values; Google is only called from here (Top 10 "ยอดวิวในช่วง",
// cached 6 h in YoutubeRangeCache).
//
// KPIs and the chart read the local YoutubeChannelDaily table (Pacific days). A type
// filter (video / short / live) reads its `byType` split; days without the split yet
// (before the first sync after round 66) make that view report `missingSplit`.
// Subscribers are channel-wide (YouTube does not split them by content type).

import "server-only";
import { notFound } from "next/navigation";
import dbConnect from "@/lib/db";
import { ANALYTICS_API, googleGet } from "@/lib/integrations/google";
import { ReconnectError, getYoutubeAccessToken } from "@/lib/integrations/youtubeConnection";
import { PROVIDER, RECONNECT_MESSAGE, bangkokDayKey } from "@/lib/integrations/youtubeRules";
import { formatThaiDateTime, formatThaiDay } from "@/lib/projects/format";
import { addDays, pacificBounds } from "@/lib/reports/range";
import { getFullAccessUser } from "@/lib/team";
import IntegrationConnection from "@/models/IntegrationConnection";
import YoutubeChannelDaily from "@/models/YoutubeChannelDaily";
import YoutubeRangeCache, { RANGE_CACHE_TTL_SEC } from "@/models/YoutubeRangeCache";
import YoutubeVideo from "@/models/YoutubeVideo";

const TOP_N = 10;
const TOP_FETCH = 200; // Analytics video reports cap maxResults at 200

/** Manager / superadmin or notFound(). */
export async function requireReportViewer() {
  const me = await getFullAccessUser();
  if (!me) notFound();
  return me;
}

/** Header data: the connection (no token) and the data-day bounds. */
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
    lastSyncAt: conn?.lastSyncAt ? formatThaiDateTime(conn.lastSyncAt) : null,
    latestKey: latest?.date ?? null,
    firstKey: firstDay?.date ?? null,
  };
}

/** One day's value for the type filter (null = this day has no split yet). */
function dayValue(doc, type, field) {
  if (type === "all") return field === "views" ? doc.views ?? 0 : doc.estimatedMinutesWatched ?? 0;
  const b = doc.byType?.[type];
  if (!doc.byType) return null;
  return (field === "views" ? b?.views : b?.minutes) ?? 0;
}

async function dailyDocs(r) {
  return YoutubeChannelDaily.find({ date: { $gte: r.prevStart, $lte: r.end } })
    .select("date views estimatedMinutesWatched subscribersGained subscribersLost byType")
    .lean();
}

const publishedMatch = (start, end, type) => {
  const { from, to } = pacificBounds(start, end);
  return { publishedAt: { $gte: from, $lt: to }, privacyStatus: "public", ...(type === "all" ? {} : { contentType: type }) };
};

async function publishedCounts(start, end) {
  const rows = await YoutubeVideo.aggregate([{ $match: publishedMatch(start, end, "all") }, { $group: { _id: "$contentType", n: { $sum: 1 } } }]);
  const by = Object.fromEntries(rows.map((r) => [r._id, r.n]));
  return { video: by.video ?? 0, short: by.short ?? 0, live: by.live ?? 0, unknown: by.unknown ?? 0, total: rows.reduce((s, r) => s + r.n, 0) };
}

/**
 * KPI totals for the range and the previous period.
 * @param {{ start, end, prevStart, prevEnd, type }} r  lib/reports/range.js parseReportParams
 */
export async function loadKpis(r) {
  await requireReportViewer();
  await dbConnect();
  const [docs, pubCur, pubPrev] = await Promise.all([dailyDocs(r), publishedCounts(r.start, r.end), publishedCounts(r.prevStart, r.prevEnd)]);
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
  const pick = (p) => (r.type === "all" ? p.total : p[r.type]);
  return {
    missingSplit,
    views: { cur: sums.cur.views, prev: sums.prev.views },
    hours: { cur: sums.cur.minutes / 60, prev: sums.prev.minutes / 60 },
    subs: { cur: sums.cur.subs, prev: sums.prev.subs },
    published: { cur: pick(pubCur), prev: pick(pubPrev), split: pubCur },
  };
}

/**
 * Daily views: the range, plus the previous period aligned by day index. With
 * type "all" and the split present for every day of the range, per-type series too.
 */
export async function loadChart(r) {
  await requireReportViewer();
  await dbConnect();
  const byDate = new Map((await dailyDocs(r)).map((d) => [d.date, d]));
  const points = [];
  let split = r.type === "all";
  let missingSplit = false;
  for (let i = 0; i < r.days; i++) {
    const date = addDays(r.start, i);
    const prevDate = addDays(r.prevStart, i);
    const d = byDate.get(date);
    const p = byDate.get(prevDate);
    const cur = d ? dayValue(d, r.type, "views") : null;
    const prev = p ? dayValue(p, r.type, "views") : null;
    if (d && cur == null) missingSplit = true;
    if (!d?.byType) split = false;
    points.push({ i, date, prevDate, cur, prev, bt: d?.byType ?? null });
  }
  return {
    missingSplit,
    split,
    points: points.map(({ bt, ...pt }) =>
      split ? { ...pt, video: bt.video?.views ?? 0, short: bt.short?.views ?? 0, live: bt.live?.views ?? 0, other: bt.other?.views ?? 0 } : pt
    ),
  };
}

const thumbOf = (t = {}) => t.medium ?? t.high ?? t.default ?? null;
function rowView(v, views) {
  return {
    videoId: v.videoId,
    title: v.title || v.videoId,
    thumb: thumbOf(v.thumbnails),
    type: v.contentType,
    published: v.publishedAt ? formatThaiDay(bangkokDayKey(v.publishedAt), { weekday: false, year: true }) : "—",
    views,
    lifetime: v.lifetime?.views ?? 0,
    taskId: v.linkedTaskIds?.[0] ? String(v.linkedTaskIds[0]) : null,
  };
}

/** Mode A: the Analytics top 200 by views in the range (cached), filtered by local type, top 10. */
async function topGained(r) {
  const key = `top10|${r.start}|${r.end}|${r.type}|gained`;
  const fresh = await YoutubeRangeCache.findOne({ key, fetchedAt: { $gt: new Date(Date.now() - RANGE_CACHE_TTL_SEC * 1000) } }).lean();
  let top = fresh?.payload ?? null;
  if (!top) {
    const accessToken = await getYoutubeAccessToken();
    const res = await googleGet(
      ANALYTICS_API,
      { ids: "channel==MINE", startDate: r.start, endDate: r.end, metrics: "views", dimensions: "video", sort: "-views", maxResults: TOP_FETCH },
      { accessToken }
    );
    const rows = (res.rows ?? []).map(([videoId, views]) => ({ videoId, views: Number(views) || 0 }));
    const local = await YoutubeVideo.find({ videoId: { $in: rows.map((x) => x.videoId) } }).select("videoId contentType").lean();
    const typeOf = new Map(local.map((v) => [v.videoId, v.contentType]));
    top = rows.filter((x) => typeOf.has(x.videoId) && (r.type === "all" || typeOf.get(x.videoId) === r.type)).slice(0, TOP_N);
    await YoutubeRangeCache.updateOne({ key }, { $set: { payload: top, fetchedAt: new Date() } }, { upsert: true });
  }
  const docs = await YoutubeVideo.find({ videoId: { $in: top.map((x) => x.videoId) } })
    .select("videoId title thumbnails contentType publishedAt lifetime linkedTaskIds")
    .lean();
  const byId = new Map(docs.map((v) => [v.videoId, v]));
  return top.filter((x) => byId.has(x.videoId)).map((x) => rowView(byId.get(x.videoId), x.views));
}

/** Mode B: public videos published in the range, by current lifetime views. */
async function topPublished(r) {
  const docs = await YoutubeVideo.find(publishedMatch(r.start, r.end, r.type))
    .sort({ "lifetime.views": -1 })
    .limit(TOP_N)
    .select("videoId title thumbnails contentType publishedAt lifetime linkedTaskIds")
    .lean();
  return docs.map((v) => rowView(v, v.lifetime?.views ?? 0));
}

/** Top 10 rows, or { error } with a Thai message (the card shows it; the page still renders). */
export async function loadTop10(r) {
  await requireReportViewer();
  await dbConnect();
  try {
    return { rows: r.top === "published" ? await topPublished(r) : await topGained(r) };
  } catch (err) {
    if (err instanceof ReconnectError) return { error: RECONNECT_MESSAGE };
    console.error(`[reports] top10 ${r.top}: ${err?.name ?? "Error"} ${String(err?.message ?? "").slice(0, 200)}`);
    return { error: err?.quota ? "โควตา YouTube API ของวันนี้หมดแล้ว ลองใหม่พรุ่งนี้" : "โหลด Top 10 จาก YouTube ไม่สำเร็จ ลองใหม่อีกครั้งในอีกสักครู่" };
  }
}
