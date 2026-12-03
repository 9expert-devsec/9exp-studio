// Reports helpers (round 67) — pure (no DB, no React), shared by the loaders
// (lib/reports/youtubeReport.js), the sync (subscriber rule), the page and node
// checks. Relative imports only, so node can load this file directly.

import { deltaPct, formatDelta } from "./range.js";

// ─── Subscriber total ────────────────────────────────────────────────────────
// The exact total = lifetime subscribersGained − subscribersLost (Analytics). The
// Data API subscriberCount is rounded to 3 significant figures — only a sanity
// check: if the two differ by more than 5%, show the rounded one with "≈" (and the
// sync logs a warning) instead of the computed one.
export const SUBSCRIBER_TOLERANCE = 0.05;

/**
 * @param {{ computed?: number|null, rounded?: number|null }} s
 * @returns {{ value: number|null, approx: boolean, warn: boolean }}
 */
export function subscriberDisplay({ computed = null, rounded = null } = {}) {
  const c = Number.isFinite(computed) ? computed : null;
  const r = Number.isFinite(rounded) ? rounded : null;
  if (c == null) return { value: r, approx: r != null, warn: false };
  if (r == null) return { value: c, approx: false, warn: false }; // hidden count: nothing to check against
  if (Math.abs(c - r) / Math.max(Math.abs(r), 1) > SUBSCRIBER_TOLERANCE) return { value: r, approx: true, warn: true };
  return { value: c, approx: false, warn: false };
}

// ─── Compare switch ──────────────────────────────────────────────────────────
/**
 * Δ for display, or null when the compare switch is off (?compare=off) — every Δ,
 * the dashed previous line and the "จาก X ในช่วงก่อนหน้า" text hang off this.
 * @returns {{ pct: number|null, text: string, tone: "up"|"down"|"flat" } | null}
 */
export function deltaView(compare, cur, prev) {
  if (!compare) return null;
  const pct = deltaPct(cur, prev);
  const tone = pct == null || Math.round(pct * 10) === 0 ? "flat" : pct > 0 ? "up" : "down";
  return { pct, text: formatDelta(pct), tone };
}

// ─── Type mix (hero dots + donut) ────────────────────────────────────────────
export const MIX_KEYS = ["video", "short", "live", "other"];
/** Content-type colours (chart, donut, chips, bars). */
export const TYPE_COLORS = { video: "#ff6b00", short: "#8b5cf6", live: "#14b8a6", other: "#94a3b8", unknown: "#94a3b8" };

/**
 * Views per content type over [start, end] from YoutubeChannelDaily.byType.
 * Days without the split count in `missing`. pct is of the summed split (0 when empty).
 * @param {{ date: string, byType?: object|null }[]} docs
 */
export function typeMix(docs, start, end) {
  const views = Object.fromEntries(MIX_KEYS.map((k) => [k, 0]));
  let missing = 0;
  for (const d of docs ?? []) {
    if (d.date < start || d.date > end) continue;
    if (!d.byType) {
      missing++;
      continue;
    }
    for (const k of MIX_KEYS) views[k] += Number(d.byType[k]?.views) || 0;
  }
  const total = MIX_KEYS.reduce((s, k) => s + views[k], 0);
  return {
    total,
    missing,
    rows: MIX_KEYS.map((key) => ({ key, views: views[key], pct: total ? (views[key] / total) * 100 : 0 })),
  };
}

/** Whole-number percentages that still add up to 100 (largest remainder); all 0 when the total is 0. */
export function roundedPcts(values) {
  const total = values.reduce((s, v) => s + (Number(v) || 0), 0);
  if (!total) return values.map(() => 0);
  const raw = values.map((v) => ((Number(v) || 0) / total) * 100);
  const out = raw.map(Math.floor);
  let left = 100 - out.reduce((s, v) => s + v, 0);
  const order = raw.map((v, i) => [v - Math.floor(v), i]).sort((a, b) => b[0] - a[0]);
  for (let j = 0; left > 0 && j < order.length; j++, left--) out[order[j][1]]++;
  return out;
}

// ─── Categories (playlists) ──────────────────────────────────────────────────
export const CATEGORY_COLORS = ["#16a34a", "#8b5cf6", "#f59e0b", "#ff6b00", "#db2777", "#0e88a8", "#4338ca", "#0ea5e9", "#65a30d", "#e11d48"];
export const UNASSIGNED_COLOR = "#a3acc2";
export const CATEGORY_LIMIT = 10;
export const MOVER_MIN_SHARE = 1; // % of total views: smaller playlists are ignored for "โตที่สุด" / "ลดลงมากที่สุด"

/**
 * Views per primary playlist for a range (+ previous period, new clips). Each video
 * counts in ONE playlist; "ไม่อยู่ใน playlist ใด" = total − the playlists, so the
 * rows add up to `total` (the channel total of the range for the type filter).
 * @param {object} a
 * @param {{ playlistId: string, title: string }[]} a.playlists
 * @param {{ videoId: string, title?: string, primaryPlaylistId: string|null, isNew?: boolean }[]} a.videos  already type-filtered
 * @param {Record<string, number>} a.cur   videoId → views in the range
 * @param {Record<string, number>} a.prev  videoId → views in the previous period
 * @param {number} a.total  @param {number} a.prevTotal
 */
export function categoryBreakdown({ playlists, videos, cur = {}, prev = {}, total, prevTotal, limit = CATEGORY_LIMIT }) {
  const acc = new Map((playlists ?? []).map((p) => [p.playlistId, { playlistId: p.playlistId, title: p.title || p.playlistId, views: 0, prevViews: 0, newClips: 0, top: null }]));
  let unNew = 0;
  for (const v of videos ?? []) {
    const row = v.primaryPlaylistId ? acc.get(v.primaryPlaylistId) : null;
    if (!row) {
      if (v.isNew) unNew++;
      continue;
    }
    const c = Number(cur[v.videoId]) || 0;
    const p = Number(prev[v.videoId]) || 0;
    row.views += c;
    row.prevViews += p;
    if (v.isNew) row.newClips++;
    const gain = c - p;
    if (c > 0 && (!row.top || gain > row.top.gain)) row.top = { videoId: v.videoId, title: v.title || v.videoId, views: c, gain };
  }
  const T = Math.max(0, Number(total) || 0);
  const PT = Math.max(0, Number(prevTotal) || 0);
  const pct = (n) => (T ? (n / T) * 100 : 0);
  const all = [...acc.values()]
    .filter((r) => r.views > 0 || r.prevViews > 0 || r.newClips > 0)
    .sort((a, b) => b.views - a.views || b.newClips - a.newClips || a.title.localeCompare(b.title, "th"))
    .map((r, i) => ({ ...r, pct: pct(r.views), deltaPct: deltaPct(r.views, r.prevViews), color: CATEGORY_COLORS[i % CATEGORY_COLORS.length] }));
  const shown = all.slice(0, limit);
  const rest = all.slice(limit);
  const sum = (list, k) => list.reduce((s, r) => s + r[k], 0);
  const restViews = sum(rest, "views");
  const assigned = sum(all, "views");
  const assignedPrev = sum(all, "prevViews");
  const otherViews = Math.max(0, T - assigned);
  const otherPrev = Math.max(0, PT - assignedPrev);
  return {
    total: T,
    rows: shown,
    more: rest.length ? { count: rest.length, views: restViews, pct: pct(restViews), deltaPct: deltaPct(restViews, sum(rest, "prevViews")) } : null,
    unassigned: { views: otherViews, pct: pct(otherViews), deltaPct: deltaPct(otherViews, otherPrev), newClips: unNew },
    all,
  };
}

/** "หมวดที่โตที่สุด" / "ลดลงมากที่สุด": by Δ%, ignoring playlists under 1% of the total and those without a previous value. */
export function pickMovers(rows) {
  const ok = (rows ?? []).filter((r) => r.pct >= MOVER_MIN_SHARE && r.deltaPct != null);
  const up = ok.filter((r) => r.deltaPct > 0).sort((a, b) => b.deltaPct - a.deltaPct)[0] ?? null;
  const down = ok.filter((r) => r.deltaPct < 0).sort((a, b) => a.deltaPct - b.deltaPct)[0] ?? null;
  return { up, down };
}

const clip = (s, n = 48) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);
const int = (n) => Math.round(n).toLocaleString("en-US");

/** One sentence for a mover. */
export function moverSentence(row, dir) {
  if (!row) return "";
  if (dir === "up") return row.top ? `ดันโดย “${clip(row.top.title)}” ที่ได้ ${int(row.top.views)} วิวคลิปเดียว` : "ยอดเพิ่มจากหลายคลิปในหมวด";
  return row.newClips === 0
    ? "ช่วงนี้ไม่มีคลิปใหม่ในหมวด ยอดมาจากคลิปเก่าเท่านั้น"
    : `มีคลิปใหม่ ${row.newClips} คลิป แต่ยอดรวมของหมวดยังลดลงจากช่วงก่อนหน้า`;
}

// ─── Small formatting / SVG helpers ──────────────────────────────────────────
const compactFmt = new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 1 });
/** 306536 → "306.5K" */
export const formatCompact = (n) => compactFmt.format(Number(n) || 0);

/**
 * SVG path data for a sparkline in a w×h box (values top = max). `area` closes the
 * line down to the bottom edge. Empty / single values → a flat line.
 */
export function sparkPaths(values, w, h, pad = 2) {
  const v = (values ?? []).map((x) => Number(x) || 0);
  if (!v.length) return { line: "", area: "" };
  const series = v.length === 1 ? [v[0], v[0]] : v;
  const max = Math.max(...series);
  const min = Math.min(0, ...series);
  const span = max - min || 1;
  const step = w / (series.length - 1);
  const pts = series.map((y, i) => [i * step, pad + (h - 2 * pad) * (1 - (y - min) / span)]);
  const line = pts.map(([x, y], i) => `${i ? "L" : "M"}${x.toFixed(1)} ${y.toFixed(1)}`).join(" ");
  return { line, area: `${line} L${w} ${h} L0 ${h} Z` };
}
