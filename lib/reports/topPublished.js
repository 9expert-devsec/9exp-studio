// The channel's Top 10 for the LINE group bot (round LINE-06): public videos published in the
// previous calendar month, by their view count at the latest sync. Database only, YouTube is
// never called. No session check, unlike youtubeReport.js: the caller is the LINE webhook,
// which only answers in the team's group.
// Months here are BANGKOK months (owner ruling); the Reports page counts in Pacific days.

import "server-only";
import YoutubeVideo from "../../models/YoutubeVideo.js";
import dbConnect from "../db.js";
import { bangkokDayKey } from "../integrations/youtubeRules.js";
import { addDays, addMonths } from "./range.js";

const TOP_N = 10;
const MONTH = new Intl.DateTimeFormat("en-GB", { timeZone: "UTC", month: "long", year: "numeric" });
const bangkokMidnight = (key) => new Date(`${key}T00:00:00+07:00`);

/**
 * The calendar month before `now` in Bangkok.
 * @returns {{ start: string, end: string, from: Date, to: Date, monthLabel: string }}
 *   first / last day keys, the instants [from, to), and "November 2026"
 */
export function previousBangkokMonth(now) {
  const next = `${bangkokDayKey(now).slice(0, 7)}-01`;
  const start = addMonths(next, -1);
  return { start, end: addDays(next, -1), from: bangkokMidnight(start), to: bangkokMidnight(next), monthLabel: MONTH.format(new Date(`${start}T00:00:00Z`)) };
}

/**
 * @param {Date} now
 * @param {{ model?: object, connect?: () => Promise<unknown> }} [deps] stand-ins for tests
 * @returns {Promise<{ monthLabel: string, start: string, end: string, syncedOn: string | null,
 *   videos: { title: string, views: number, url: string }[] }>} syncedOn = the Bangkok day the views were read
 */
export async function loadTopPublished(now, { model = YoutubeVideo, connect = dbConnect } = {}) {
  const { start, end, from, to, monthLabel } = previousBangkokMonth(now);
  await connect();
  const docs = await model
    .find({ publishedAt: { $gte: from, $lt: to }, privacyStatus: "public" })
    .sort({ "lifetime.views": -1, publishedAt: -1 })
    .limit(TOP_N)
    .select("videoId title lifetime.views lifetimeFetchedAt")
    .lean();
  const synced = Math.max(0, ...docs.map((v) => new Date(v.lifetimeFetchedAt ?? 0).getTime()));
  return {
    monthLabel,
    start,
    end,
    syncedOn: synced ? bangkokDayKey(new Date(synced)) : null,
    videos: docs.map((v) => ({ title: v.title || v.videoId, views: v.lifetime?.views ?? 0, url: `https://www.youtube.com/watch?v=${v.videoId}` })),
  };
}
