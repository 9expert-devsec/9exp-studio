// API usage + sync schedule rules (round 71) — pure (no DB, no fetch). Shared by
// the request wrapper (lib/integrations/google.js youtubeGet), the usage store,
// the sync, the cron route, the ระบบ & API page and node checks. Provider-aware:
// "youtube" today; TikTok / Facebook Reels add their own cost tables later.
//
// USAGE = what Studio itself spends, counted at every request attempt (Google
// charges a request even when it fails, and a retry is a new request):
//   Data API v3     units by method (COSTS — the one cost table)
//   Analytics API   requests (reports.query), counted separately (its own quota)
// The quota day is the PACIFIC day (YouTube's quota resets at midnight
// America/Los_Angeles = 15:00 Thai time in winter (PST), 14:00 in summer (PDT)).
//
// SCHEDULE (SyncSchedule): enabled + up to 4 Bangkok hours; Vercel Cron fires every
// hour at :10 (UTC "10 * * * *") and decideSlot() says whether this hour runs.

export const PROVIDERS = ["youtube"];
export const DAILY_QUOTA = { youtube: 10_000 };
export const MAX_SLOTS = 4;
export const DEFAULT_SCHEDULE = { enabled: true, hours: [3] }; // = the old daily 03:10 cron
export const SLOT_MINUTE = 10;
export const RUN_LOCK_MS = 15 * 60 * 1000;

/** Data API v3 cost per request, by method (the ONE table). Unknown methods count 1 and are listed as such. */
export const COSTS = {
  youtube: {
    "channels.list": 1,
    "playlistItems.list": 1,
    "videos.list": 1,
    "playlists.list": 1,
  },
};
export const METHOD_LABELS = {
  "playlistItems.list": "รายการคลิป",
  "videos.list": "รายละเอียดคลิป",
  "playlists.list": "Playlist",
  "channels.list": "ช่อง",
};
export const METHOD_COLORS = { "playlistItems.list": "#ff6b00", "videos.list": "#8b5cf6", "playlists.list": "#14b8a6", "channels.list": "#4f46e5" };
export const ANALYTICS_METHOD = "reports.query";

const DATA_HOST = "www.googleapis.com/youtube/v3/";
const ANALYTICS_HOST = "youtubeanalytics.googleapis.com/";

/** URL base → { kind: "data" | "analytics", method } ("…/youtube/v3/videos" → videos.list). */
export function classifyRequest(base) {
  const s = String(base ?? "");
  if (s.includes(ANALYTICS_HOST)) return { kind: "analytics", method: ANALYTICS_METHOD };
  const i = s.indexOf(DATA_HOST);
  if (i >= 0) return { kind: "data", method: `${s.slice(i + DATA_HOST.length).split(/[/?]/)[0]}.list` };
  return { kind: "other", method: "unknown" };
}

export const unitCost = (method, provider = "youtube") => COSTS[provider]?.[method] ?? 1;

/** Mongo-safe key for a method ("playlistItems.list" → "playlistItems_list") and back. */
export const methodKey = (m) => String(m).replace(/\./g, "_");
export const methodFromKey = (k) => String(k).replace(/_/g, ".");

/**
 * A usage meter for one run / one page load. record() is called once per request
 * attempt by the wrapper; snapshot() groups by quota day.
 */
export function createMeter(provider = "youtube", clock = () => new Date()) {
  const days = new Map();
  const day = (k) => {
    if (!days.has(k)) days.set(k, { dataApiUnits: 0, analyticsRequests: 0, unitsByMethod: {} });
    return days.get(k);
  };
  return {
    provider,
    record(base) {
      const { kind, method } = classifyRequest(base);
      const d = day(quotaDay(clock()));
      if (kind === "analytics") d.analyticsRequests += 1;
      else {
        const units = unitCost(method, provider);
        d.dataApiUnits += units;
        const m = (d.unitsByMethod[method] ??= { calls: 0, units: 0 });
        m.calls += 1;
        m.units += units;
      }
    },
    /** { total: {dataApiUnits, analyticsRequests, unitsByMethod}, byDay: Map<quotaDay, same> } */
    snapshot() {
      const total = { dataApiUnits: 0, analyticsRequests: 0, unitsByMethod: {} };
      for (const d of days.values()) {
        total.dataApiUnits += d.dataApiUnits;
        total.analyticsRequests += d.analyticsRequests;
        for (const [m, v] of Object.entries(d.unitsByMethod)) {
          const t = (total.unitsByMethod[m] ??= { calls: 0, units: 0 });
          t.calls += v.calls;
          t.units += v.units;
        }
      }
      return { total, byDay: new Map(days) };
    },
  };
}

// ─── time ────────────────────────────────────────────────────────────────────
const fmt = (tz, opts) => new Intl.DateTimeFormat("en-CA", { timeZone: tz, ...opts });
const pacificDay = fmt("America/Los_Angeles", { year: "numeric", month: "2-digit", day: "2-digit" });
const bkk = fmt("Asia/Bangkok", { year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
const parts = (f, d) => Object.fromEntries(f.formatToParts(new Date(d)).map((p) => [p.type, p.value]));

/** The YouTube quota day ("YYYY-MM-DD", Pacific) of an instant. */
export const quotaDay = (d = new Date()) => pacificDay.format(new Date(d));

/** { date: "YYYY-MM-DD", hour: 0–23, minute } in Bangkok. */
export function bangkokNow(d = new Date()) {
  const p = parts(bkk, d);
  return { date: `${p.year}-${p.month}-${p.day}`, hour: Number(p.hour), minute: Number(p.minute) };
}

/** The next Pacific midnight after `d` (= the quota reset), as an instant. */
export function nextQuotaReset(d = new Date()) {
  const t = new Date(d).getTime();
  const today = quotaDay(t);
  // Scan forward hour by hour (≤ 25 steps) for the first instant on the next Pacific day, then back to its first minute.
  let x = t;
  while (quotaDay(x) === today) x += 3_600_000;
  while (quotaDay(x - 60_000) !== today) x -= 60_000;
  return new Date(Math.floor(x / 60_000) * 60_000);
}

/** "15:00" / "14:00": the quota reset in Thai time (moves with US daylight saving). */
export function resetTimeBangkok(d = new Date()) {
  const p = bangkokNow(nextQuotaReset(d));
  return `${String(p.hour).padStart(2, "0")}:${String(p.minute).padStart(2, "0")}`;
}

// ─── schedule ────────────────────────────────────────────────────────────────
/** Clean an hours list: integers 0–23, unique, sorted, ≤ 4. @returns {{ hours } | { error }} */
export function validateHours(raw) {
  const list = Array.isArray(raw) ? raw.map(Number) : [];
  if (list.some((h) => !Number.isInteger(h) || h < 0 || h > 23)) return { error: "เลือกชั่วโมง 00–23" };
  const hours = [...new Set(list)].sort((a, b) => a - b);
  if (hours.length !== list.length) return { error: "มีเวลาซ้ำกัน" };
  if (hours.length > MAX_SLOTS) return { error: `ตั้งได้สูงสุด ${MAX_SLOTS} รอบต่อวัน` };
  return { hours };
}

/** The slot key of an instant: Bangkok "YYYY-MM-DD@HH". */
export const slotKey = (d = new Date()) => {
  const b = bangkokNow(d);
  return `${b.date}@${String(b.hour).padStart(2, "0")}`;
};

/**
 * Should the hourly cron run the sync now?
 * @param {{ enabled: boolean, hours: number[] } | null} schedule  (null → DEFAULT_SCHEDULE)
 * @param {{ alreadyRan: boolean }} state  a success / running SyncRun exists for this slot
 * @returns {{ run: boolean, reason: "disabled" | "not-a-slot" | "already-ran" | "slot", slot: string }}
 */
export function decideSlot(schedule, now = new Date(), { alreadyRan = false } = {}) {
  const s = schedule ?? DEFAULT_SCHEDULE;
  const slot = slotKey(now);
  if (!s.enabled) return { run: false, reason: "disabled", slot };
  if (!(s.hours ?? []).includes(bangkokNow(now).hour)) return { run: false, reason: "not-a-slot", slot };
  if (alreadyRan) return { run: false, reason: "already-ran", slot };
  return { run: true, reason: "slot", slot };
}

/** The next scheduled run: { day: "today" | "tomorrow", hour } or null (disabled / no hours). */
export function nextRun(schedule, now = new Date()) {
  const s = schedule ?? DEFAULT_SCHEDULE;
  if (!s.enabled || !s.hours?.length) return null;
  const b = bangkokNow(now);
  const later = s.hours.filter((h) => h > b.hour || (h === b.hour && b.minute < SLOT_MINUTE));
  return later.length ? { day: "today", hour: later[0] } : { day: "tomorrow", hour: Math.min(...s.hours) };
}

/** Projected units / day after a schedule change = average units per successful run × slots. */
export function projectedUnits(avgPerRun, slots, provider = "youtube") {
  const units = Math.round((Number(avgPerRun) || 0) * (Number(slots) || 0));
  return { units, pct: (units / DAILY_QUOTA[provider]) * 100 };
}

/** Is the run lock free (no lock, or older than RUN_LOCK_MS)? */
export const lockFree = (lockedAt, now = new Date()) => !lockedAt || new Date(now).getTime() - new Date(lockedAt).getTime() > RUN_LOCK_MS;

/** "m:ss" for a duration. */
export const durationLabel = (ms) => {
  const s = Math.max(0, Math.round((Number(ms) || 0) / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
};

/** Progress tone for today's usage: green · amber > 50% · red > 80%. */
export const usageTone = (pct) => (pct > 80 ? "red" : pct > 50 ? "amber" : "green");
