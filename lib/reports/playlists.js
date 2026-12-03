// Playlist tab data (round 68). Server only. Local data only — no Analytics.
//   loadStudioPlaylists — the /reports YouTube › Playlist tab; guarded first
//     (full access or the opt-in Playlist permission, lib/reports/access.js).
//   loadSharedPlaylists — the public /s/[token] page; the caller has already
//     validated the link (lib/share/links.js). Public playlists and public videos
//     only, restricted to the link's playlists, views stripped when showViews is off.
// Videos are read with a fixed public-safe projection (never linkedTaskIds).

import "server-only";
import dbConnect from "@/lib/db";
import { PROVIDER, bangkokDayKey } from "@/lib/integrations/youtubeRules";
import { formatThaiDay } from "@/lib/projects/format";
import { requirePlaylistReport } from "@/lib/reports/access";
import { playlistDetail, playlistIndex, playlistSort } from "@/lib/reports/playlistView";
import IntegrationConnection from "@/models/IntegrationConnection";
import YoutubePlaylist from "@/models/YoutubePlaylist";
import YoutubeVideo from "@/models/YoutubeVideo";

const VIDEO_PUBLIC_FIELDS = "videoId title thumbnails durationSec contentType publishedAt lifetime.views privacyStatus";
const bkkTime = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Bangkok", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
const syncLabel = (d) => (d ? `${formatThaiDay(bangkokDayKey(d), { weekday: false, year: true })} · ${bkkTime.format(new Date(d))}` : null);

async function build({ playlistFilter, videoFilter = {}, q, sort, pl, showViews }) {
  await dbConnect();
  const [playlists, conn] = await Promise.all([
    YoutubePlaylist.find(playlistFilter).select("playlistId title description thumbnails items publishedAt privacyStatus").lean(),
    IntegrationConnection.findOne({ provider: PROVIDER }).select("channelId channelTitle channelHandle lastSyncAt").lean(),
  ]);
  const ids = [...new Set(playlists.flatMap((p) => (p.items ?? []).map((it) => it.videoId)))];
  const videos = ids.length ? await YoutubeVideo.find({ videoId: { $in: ids }, ...videoFilter }).select(VIDEO_PUBLIC_FIELDS).lean() : [];
  const videoById = new Map(videos.map((v) => [v.videoId, v]));
  const index = playlistIndex(playlists, videoById, { q, sort: playlistSort(sort), showViews });
  const selectedId = index.some((r) => r.playlistId === pl) ? pl : index[0]?.playlistId ?? null;
  return {
    channel: conn?.channelId ? { id: conn.channelId, title: conn.channelTitle, handle: conn.channelHandle } : null,
    syncedAt: syncLabel(conn?.lastSyncAt),
    syncedDay: conn?.lastSyncAt ? formatThaiDay(bangkokDayKey(conn.lastSyncAt), { weekday: false, year: true }) : null,
    total: playlists.length,
    index,
    selectedId,
    detail: playlistDetail(playlists.find((p) => p.playlistId === selectedId), videoById, { showViews }),
    showViews,
  };
}

/** Studio Playlist tab (every playlist, incl. unlisted / private ones). */
export async function loadStudioPlaylists({ q = "", sort = "views", pl = null } = {}) {
  await requirePlaylistReport();
  return build({ playlistFilter: {}, q, sort, pl, showViews: true });
}

/** Public playlists Manager may share (for the dialog's picker). Full access is checked by the caller. */
export async function shareablePlaylists() {
  await dbConnect();
  return YoutubePlaylist.find({ privacyStatus: "public" }).select("playlistId title").sort({ title: 1 }).lean()
    .then((rows) => rows.map((r) => ({ id: r.playlistId, title: r.title || r.playlistId })));
}

/** The public share page — `link` must already be validated (lib/share/links.js resolveShareLink). */
export async function loadSharedPlaylists(link, { q = "", sort = "views", pl = null } = {}) {
  const playlistFilter = { privacyStatus: "public", ...(link.allPlaylists ? {} : { playlistId: { $in: link.playlistIds ?? [] } }) };
  return build({ playlistFilter, videoFilter: { privacyStatus: "public" }, q, sort, pl, showViews: !!link.showViews });
}
