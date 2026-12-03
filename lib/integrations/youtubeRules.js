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
export const SHORTS_MAX_SEC = 180; // duration fallback: ≤ 3 min = Short (YouTube's limit since Oct 2024)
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

/** Analytics creatorContentType → our type (STORY / UNSPECIFIED / anything else → "unknown"). */
export function contentTypeFromAnalytics(value) {
  return { SHORTS: "short", VIDEO_ON_DEMAND: "video", LIVE_STREAM: "live" }[String(value ?? "").toUpperCase()] ?? "unknown";
}

/**
 * Fallback when Analytics has no row for a video: a broadcast (liveStreamingDetails)
 * → live; else by duration (≤ SHORTS_MAX_SEC → short); no duration → unknown.
 */
export function contentTypeByDuration(durationSec, { live = false } = {}) {
  if (live) return "live";
  const s = Number(durationSec) || 0;
  if (s <= 0) return "unknown";
  return s <= SHORTS_MAX_SEC ? "short" : "video";
}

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
 */
export function estimateQuota({ videos, untyped = videos, ranges }) {
  const pages = Math.max(1, Math.ceil(videos / BATCH));
  return 1 + pages + Math.ceil(videos / BATCH) + Math.ceil(untyped / BATCH) + ranges;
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
