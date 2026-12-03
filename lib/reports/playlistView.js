// Playlist tab view model (round 68) — pure (no DB, no React): shared by the
// Studio Playlist tab, the public share page /s/[token] and node checks.
//
// Local data only (YoutubePlaylist + YoutubeVideo from the last sync; no Analytics).
// "ยอดวิว" = lifetime views at the last sync. Only fields YouTube shows publicly are
// ever produced here (titles, thumbnails, dates, durations, view counts) — never
// tasks, people or notes. With showViews: false the `views` fields are not
// produced at all (stripped from the payload, not just hidden in the UI).

import { bangkokDayKey } from "../integrations/youtubeRules.js";
import { formatThaiDay } from "../projects/format.js";

export const PLAYLIST_SORTS = [
  { key: "views", label: "ยอดวิวรวม" },
  { key: "name", label: "ชื่อ" },
  { key: "updated", label: "อัปเดตล่าสุด" },
];
export const CLIP_SORTS = [
  { key: "position", label: "ลำดับใน playlist" },
  { key: "views", label: "ยอดวิว" },
  { key: "latest", label: "ล่าสุด" },
];
export const CLIP_PAGE = 50;

/** 3725 → "1:02:05" · 225 → "3:45" */
export function formatDuration(sec) {
  const t = Math.max(0, Math.round(Number(sec) || 0));
  const h = Math.floor(t / 3600);
  const m = Math.floor((t % 3600) / 60);
  const r = String(t % 60).padStart(2, "0");
  return h ? `${h}:${String(m).padStart(2, "0")}:${r}` : `${m}:${r}`;
}

/** "?a=1&b=2" from an object (empty values dropped); "" when nothing. */
export function queryString(params) {
  const qs = new URLSearchParams();
  for (const [k, v] of Object.entries(params ?? {})) if (v != null && v !== "") qs.set(k, String(v));
  const s = qs.toString();
  return s ? `?${s}` : "";
}

const pick = (v, list, fallback) => (list.some((x) => x.key === v) ? v : fallback);
export const playlistSort = (v) => pick(v, PLAYLIST_SORTS, "views");
const thumbOf = (t = {}) => t.medium ?? t.high ?? t.default ?? null;
const time = (d) => (d ? new Date(d).getTime() : 0);
const dayLabel = (d) => (d ? formatThaiDay(bangkokDayKey(d), { weekday: false, year: true }) : "—");

/** The playlist's own videos we know (deduped, in playlist order). */
function entries(pl, videoById) {
  const seen = new Set();
  const out = [];
  for (const it of [...(pl.items ?? [])].sort((a, b) => (a.position ?? 0) - (b.position ?? 0))) {
    const v = videoById.get(it.videoId);
    if (!v || seen.has(it.videoId)) continue;
    seen.add(it.videoId);
    out.push({ it, v });
  }
  return out;
}

const norm = (s) => String(s ?? "").toLocaleLowerCase("th");

/** Does the playlist match the search (its name, or any clip title in it)? */
export function matchesQuery(pl, videoById, q) {
  const needle = norm(q).trim();
  if (!needle) return true;
  if (norm(pl.title).includes(needle)) return true;
  return (pl.items ?? []).some((it) => norm(videoById.get(it.videoId)?.title).includes(needle));
}

/**
 * The left-hand list: one row per playlist, filtered by `q`, sorted by `sort`.
 * @param {object[]} playlists  YoutubePlaylist docs (already scoped)
 * @param {Map<string, object>} videoById  YoutubeVideo docs (already scoped)
 */
export function playlistIndex(playlists, videoById, { q = "", sort = "views", showViews = true } = {}) {
  const rows = playlists
    .filter((pl) => matchesQuery(pl, videoById, q))
    .map((pl) => {
      const list = entries(pl, videoById);
      const views = list.reduce((s, { v }) => s + (Number(v.lifetime?.views) || 0), 0);
      const updated = Math.max(0, ...list.map(({ it, v }) => Math.max(time(it.addedAt), time(v.publishedAt))));
      return { playlistId: pl.playlistId, title: pl.title || pl.playlistId, thumb: thumbOf(pl.thumbnails), count: list.length, views, updated };
    });
  const by = playlistSort(sort);
  rows.sort((a, b) =>
    by === "name" ? a.title.localeCompare(b.title, "th") : by === "updated" ? b.updated - a.updated || b.views - a.views : b.views - a.views || a.title.localeCompare(b.title, "th")
  );
  return rows.map(({ views, updated, ...r }) => (showViews ? { ...r, views } : r));
}

/** The right-hand card for one playlist (null when it is not in scope). */
export function playlistDetail(pl, videoById, { showViews = true } = {}) {
  if (!pl) return null;
  const list = entries(pl, videoById);
  const clips = list.map(({ it, v }, i) => ({
    videoId: v.videoId,
    title: v.title || v.videoId,
    thumb: thumbOf(v.thumbnails),
    durationSec: v.durationSec ?? 0,
    type: v.contentType ?? "unknown",
    published: dayLabel(v.publishedAt),
    publishedTs: time(v.publishedAt),
    position: i + 1,
    ...(showViews ? { views: Number(v.lifetime?.views) || 0 } : {}),
  }));
  const latest = clips.reduce((m, c) => (c.publishedTs > (m?.publishedTs ?? -1) ? c : m), null);
  const top = showViews ? clips.reduce((m, c) => (c.views > (m?.views ?? -1) ? c : m), null) : null;
  return {
    playlistId: pl.playlistId,
    title: pl.title || pl.playlistId,
    description: pl.description ?? "",
    thumb: thumbOf(pl.thumbnails),
    stats: {
      count: clips.length,
      latest: latest?.published ?? "—",
      ...(showViews ? { views: clips.reduce((s, c) => s + c.views, 0), top: top ? { videoId: top.videoId, title: top.title } : null } : {}),
    },
    clips,
  };
}

/** Clip order for the table (pure, used by the client table). */
export function sortClips(clips, sort) {
  const by = pick(sort, CLIP_SORTS, "position");
  const out = [...clips];
  if (by === "views") out.sort((a, b) => (b.views ?? 0) - (a.views ?? 0) || a.position - b.position);
  else if (by === "latest") out.sort((a, b) => b.publishedTs - a.publishedTs || a.position - b.position);
  else out.sort((a, b) => a.position - b.position);
  return out;
}
