// YouTube integration rules (round 65) — pure (no DB, no fetch), shared by the sync
// (lib/integrations/youtubeSync.js), the OAuth routes, the settings page and node
// checks.
//
// TIMEZONES
// - YouTube Analytics `day` (and startDate / endDate) are PACIFIC TIME days
//   (America/Los_Angeles: "All dates refer to the time period beginning at 12:00AM
//   Pacific time"). YoutubeChannelDaily.date is stored exactly as the API returns
//   it, so it is a Pacific day — the Reports UI (round 66) must label it so. Recent
//   days settle late (48–72 h), hence every sync re-reads the last RECENT_DAYS.
// - YoutubeVideoSnapshot.date is the BANGKOK day the snapshot was taken (Studio's
//   own day; one snapshot per video per Bangkok day).

export const YT_SCOPES = ["https://www.googleapis.com/auth/youtube.readonly", "https://www.googleapis.com/auth/yt-analytics.readonly"];
export const PROVIDER = "youtube";
export const SHORTS_MAX_SEC = 180; // a Short is never longer than 3 min, so > 180 s = long-form (round 66)
export const BACKFILL_YEARS = 3;
export const RECENT_DAYS = 7;
export const CONTENT_TYPES = ["short", "video", "live", "unknown"];
// creatorContentType data exists from 2019-01-01 (YouTube Analytics dimensions doc).
export const CONTENT_TYPE_SINCE = "2019-01-01";
export const BATCH = 50; // playlistItems / videos.list page size, and IDs per Analytics content-type query

const ID = /^[A-Za-z0-9_-]{11}$/;
const YT_HOSTS = new Set(["youtube.com", "www.youtube.com", "m.youtube.com", "music.youtube.com"]);

/**
 * A YouTube video ID from a link, or null. Accepts youtube.com/watch?v=ID,
 * youtu.be/ID, youtube.com/shorts/ID, youtube.com/live/ID (+ /embed/ID), with or
 * without a scheme / "www." / "m.", with extra params (&t=, ?si=, #…).
 */
export function parseYoutubeId(link) {
  const raw = String(link ?? "").trim();
  if (!raw) return null;
  let url;
  try {
    url = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(raw) ? raw : `https://${raw}`);
  } catch {
    return null;
  }
  const host = url.hostname.toLowerCase();
  const segs = url.pathname.split("/").filter(Boolean);
  let id = null;
  if (host === "youtu.be" || host === "www.youtu.be") id = segs[0] ?? null;
  else if (YT_HOSTS.has(host)) {
    if (segs[0] === "watch") id = url.searchParams.get("v");
    else if (["shorts", "live", "embed"].includes(segs[0])) id = segs[1] ?? null;
  }
  return id && ID.test(id) ? id : null;
}

/** Every distinct video ID in a list of links (invalid links skipped). */
export function extractYoutubeIds(links) {
  const out = new Set();
  for (const l of links ?? []) {
    const id = parseYoutubeId(l);
    if (id) out.add(id);
  }
  return [...out];
}

/** ISO-8601 duration ("PT1H2M3S", "P1DT2S") → seconds; 0 when missing / unparsable. */
export function isoDurationSec(value) {
  const m = /^P(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$/.exec(String(value ?? ""));
  if (!m) return 0;
  const [, d, h, min, s] = m.map((x) => Number(x) || 0);
  return d * 86400 + h * 3600 + min * 60 + s;
}

// Round 66: the API returns camelCase values ("videoOnDemand", "shorts",
// "liveStream", "story"); the docs table spells them SHORTS / VIDEO_ON_DEMAND / …
// Round 65 upper-cased and matched VIDEO_ON_DEMAND / LIVE_STREAM, so only "shorts"
// ever matched and every long-form / live answer became "unknown". Normalise both
// spellings: lower-case, letters only.
const ANALYTICS_TYPES = { videoondemand: "video", shorts: "short", story: "short", livestream: "live" };
const normType = (value) => String(value ?? "").toLowerCase().replace(/[^a-z]/g, "");

/** Analytics creatorContentType → our type, or null (unspecified / unrecognised: not a hit). Story → short. */
export function contentTypeFromAnalytics(value) {
  return ANALYTICS_TYPES[normType(value)] ?? null;
}

/** Daily-breakdown bucket for a creatorContentType value: video · short (+ story) · live · other. */
export const dailyTypeBucket = (value) => contentTypeFromAnalytics(value) ?? "other";
export const DAILY_BUCKETS = ["video", "short", "live", "other"];

/**
 * The content type of one video (round 66), first hit wins:
 *   a. analytics     — creatorContentType from YouTube Analytics
 *   b. live-details  — the Data API returned liveStreamingDetails → live
 *   c. duration      — longer than SHORTS_MAX_SEC → video (a Short can't be)
 *   d. none          — unknown (≤ 180 s with no Analytics answer; never guessed)
 * @param {{ analytics?: string | null, live?: boolean, durationSec?: number }} v
 * @returns {{ type: "video" | "short" | "live" | "unknown", source: "analytics" | "live-details" | "duration" | "none" }}
 */
export function classifyVideo({ analytics = null, live = false, durationSec = 0 } = {}) {
  const fromAnalytics = contentTypeFromAnalytics(analytics);
  if (fromAnalytics) return { type: fromAnalytics, source: "analytics" };
  if (live) return { type: "live", source: "live-details" };
  if ((Number(durationSec) || 0) > SHORTS_MAX_SEC) return { type: "video", source: "duration" };
  return { type: "unknown", source: "none" };
}

/** Start of the per-video creatorContentType query: the channel's creation day, but never before the dimension exists. */
export const contentTypeStart = (createdKey) => (createdKey && createdKey > CONTENT_TYPE_SINCE ? createdKey : CONTENT_TYPE_SINCE);

const dayKeyIn = (tz) => {
  const fmt = new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit" });
  return (date = new Date()) => fmt.format(new Date(date));
};
/** "YYYY-MM-DD" in Pacific time (YouTube Analytics days). */
export const pacificDayKey = dayKeyIn("America/Los_Angeles");
/** "YYYY-MM-DD" in Bangkok (snapshots). */
export const bangkokDayKey = dayKeyIn("Asia/Bangkok");

const addDaysKey = (key, n) => {
  const d = new Date(`${key}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};

/** The start of the backfill: the channel's creation day, or BACKFILL_YEARS ago if that is earlier. */
export function backfillStart(createdKey, todayKey, years = BACKFILL_YEARS) {
  const limit = `${Number(todayKey.slice(0, 4)) - years}${todayKey.slice(4)}`;
  const limitKey = limit.endsWith("-02-29") ? `${limit.slice(0, 8)}28` : limit;
  return createdKey && createdKey > limitKey ? createdKey : limitKey;
}

/**
 * Backfill ranges, one per calendar year: [start..Dec 31], [Jan 1..Dec 31], …,
 * [Jan 1..today]. Inclusive "YYYY-MM-DD" (Pacific).
 */
export function backfillChunks(createdKey, todayKey, years = BACKFILL_YEARS) {
  const start = backfillStart(createdKey, todayKey, years);
  const out = [];
  for (let y = Number(start.slice(0, 4)); y <= Number(todayKey.slice(0, 4)); y++) {
    const from = y === Number(start.slice(0, 4)) ? start : `${y}-01-01`;
    const to = y === Number(todayKey.slice(0, 4)) ? todayKey : `${y}-12-31`;
    if (from <= to) out.push({ start: from, end: to });
  }
  return out;
}

/** The last RECENT_DAYS days ending today (Pacific), as one range. */
export const recentRange = (todayKey, days = RECENT_DAYS) => ({ start: addDaysKey(todayKey, -(days - 1)), end: todayKey });

/** Split a list into pieces of `size`. */
export const chunk = (list, size = BATCH) => Array.from({ length: Math.ceil(list.length / size) }, (_, i) => list.slice(i * size, (i + 1) * size));

/**
 * Quota units for one sync (Data API list calls and Analytics queries cost 1 each):
 * 1 channels.list + ceil(N/50) playlistItems pages + ceil(N/50) videos.list +
 * ceil(untyped/50) creatorContentType queries + 1 daily query per range
 * (backfill: one per calendar year; later runs: 1).
 * Round 67: + playlistUnits (playlists.list pages + every playlist's playlistItems
 * pages, see playlistQuota) + 1 lifetime-subscribers query.
 */
export function estimateQuota({ videos, untyped = videos, ranges, typedRanges = 0, playlistUnits = 0, subscriberQuery = 0 }) {
  const pages = Math.max(1, Math.ceil(videos / BATCH));
  return 1 + pages + Math.ceil(videos / BATCH) + Math.ceil(untyped / BATCH) + ranges + typedRanges + playlistUnits + subscriberQuery;
}

/** Data API units of the playlist sync: playlists.list pages + per playlist ceil(items/50) playlistItems pages (min 1). */
export const playlistQuota = (itemCounts) =>
  Math.max(1, Math.ceil(itemCounts.length / BATCH)) + itemCounts.reduce((s, n) => s + Math.max(1, Math.ceil((Number(n) || 0) / BATCH)), 0);

/**
 * A video's ONE "primary" playlist (round 67), so category totals add up: of every
 * playlist the video sits in, the one it was ADDED to first (earliest addedAt);
 * ties → the older playlist (lower playlist publishedAt); still tied → the lower
 * playlistId (stable). Missing dates sort last. No playlist → null.
 * @param {{ playlistId: string, addedAt?: Date|string|null, playlistPublishedAt?: Date|string|null }[]} memberships
 */
export function primaryPlaylist(memberships) {
  const t = (d) => {
    const n = d == null ? NaN : new Date(d).getTime();
    return Number.isNaN(n) ? Infinity : n;
  };
  let best = null;
  for (const m of memberships ?? []) {
    if (!m?.playlistId) continue;
    if (
      !best ||
      t(m.addedAt) < t(best.addedAt) ||
      (t(m.addedAt) === t(best.addedAt) &&
        (t(m.playlistPublishedAt) < t(best.playlistPublishedAt) ||
          (t(m.playlistPublishedAt) === t(best.playlistPublishedAt) && m.playlistId < best.playlistId)))
    )
      best = m;
  }
  return best?.playlistId ?? null;
}

/**
 * videoId → primary playlistId for a set of playlists, plus how many of `videoIds`
 * sit in 2+ playlists and in none.
 * @param {{ playlistId, publishedAt, items: { videoId, addedAt }[] }[]} playlists
 * @param {string[]} videoIds  the channel's uploads
 */
export function assignPrimaryPlaylists(playlists, videoIds) {
  const byVideo = new Map();
  for (const p of playlists ?? []) {
    const seen = new Set();
    for (const it of p.items ?? []) {
      if (!it?.videoId || seen.has(it.videoId)) continue; // a video listed twice in one playlist counts once
      seen.add(it.videoId);
      if (!byVideo.has(it.videoId)) byVideo.set(it.videoId, []);
      byVideo.get(it.videoId).push({ playlistId: p.playlistId, addedAt: it.addedAt, playlistPublishedAt: p.publishedAt });
    }
  }
  const primary = new Map();
  let multi = 0;
  let none = 0;
  for (const id of videoIds ?? []) {
    const ms = byVideo.get(id) ?? [];
    if (ms.length >= 2) multi++;
    if (!ms.length) none++;
    primary.set(id, primaryPlaylist(ms));
  }
  return { primary, multi, none };
}

// Connect / callback outcomes (?yt=<code> on /team/integrations) → Thai messages.
export const CONNECT_MESSAGES = {
  connected: { tone: "success", text: "เชื่อมต่อช่อง YouTube แล้ว — กด “Sync ตอนนี้” เพื่อดึงข้อมูลครั้งแรก" },
  denied: { tone: "error", text: "ยกเลิกการอนุญาตที่หน้า Google — ยังไม่ได้เชื่อมต่อ" },
  state: { tone: "error", text: "ลิงก์เชื่อมต่อหมดอายุหรือไม่ถูกต้อง กรุณาลองใหม่อีกครั้ง" },
  scopes: { tone: "error", text: "ต้องอนุญาตสิทธิ์ทั้ง YouTube และ YouTube Analytics กรุณาเชื่อมต่อใหม่และติ๊กทุกช่อง" },
  no_refresh: { tone: "error", text: "Google ไม่ได้ส่ง refresh token กลับมา กรุณาเชื่อมต่อใหม่อีกครั้ง" },
  no_channel: { tone: "error", text: "บัญชี Google นี้ไม่มีช่อง YouTube — เลือกบัญชี/Brand Account ของช่อง 9Expert" },
  exists: { tone: "error", text: "มีช่องที่เชื่อมต่ออยู่แล้ว ใช้ปุ่ม “เชื่อมต่อช่องอื่นแทน” เพื่อเปลี่ยนช่อง" },
  config: { tone: "error", text: "ยังไม่ได้ตั้งค่า GOOGLE_YT_CLIENT_ID / GOOGLE_YT_CLIENT_SECRET / INTEGRATION_ENC_KEY บนเซิร์ฟเวอร์" },
  failed: { tone: "error", text: "เชื่อมต่อไม่สำเร็จ กรุณาลองใหม่อีกครั้ง" },
};

export const RECONNECT_MESSAGE = "การเชื่อมต่อ YouTube หมดอายุหรือถูกยกเลิก — ให้ Manager กด “เชื่อมต่อใหม่” ที่ Team Management → การเชื่อมต่อ";
