// Temporary public share links (round 68). Server only. Rules (token, PIN, expiry,
// lockout, unlock cookie) live in lib/share/rules.js; this file is the DB side.
//   Studio (Manager / superadmin — every export used from Studio re-checks full access):
//     createShareLink · revokeShareLink · listActiveShareLinks
//   Public /s/[token] (no session):
//     resolveShareLink · attemptPin · countView
// Never logs or stores the raw token or PIN. Every invalid / expired / revoked /
// unknown token resolves to null — the page shows the same neutral card.

import "server-only";
import mongoose from "mongoose";
import dbConnect from "@/lib/db";
import { formatThaiDateTime } from "@/lib/projects/format";
import { requireFullReport } from "@/lib/reports/access";
import { generatePin, hashPin, hashToken, linkUsable, newToken, pinAttempt, resolveExpiry, expiresIn, verifyPin } from "@/lib/share/rules";
import ShareLink from "@/models/ShareLink";
import User from "@/models/User";
import YoutubePlaylist from "@/models/YoutubePlaylist";

const MAX_PLAYLISTS = 200;

/** One row of "ลิงก์ที่ยังใช้งานอยู่" (no token: it was never stored). */
function rowView(link, titles, creator, now = new Date()) {
  const exp = expiresIn(link.expiresAt, now);
  const names = (link.playlistIds ?? []).map((id) => titles.get(id) ?? id);
  return {
    id: String(link._id),
    scope: link.allPlaylists ? "ทุก playlist ของช่อง" : `${names.length} playlist: ${names.slice(0, 3).join(", ")}${names.length > 3 ? ` และอีก ${names.length - 3}` : ""}`,
    expiresAt: formatThaiDateTime(link.expiresAt),
    expiresIn: exp.text,
    soon: exp.soon,
    viewCount: link.viewCount ?? 0,
    hasPin: !!link.pinHash,
    showViews: !!link.showViews,
    createdBy: creator ?? "—",
  };
}

async function titleMap(links) {
  const ids = [...new Set(links.flatMap((l) => l.playlistIds ?? []))];
  if (!ids.length) return new Map();
  const rows = await YoutubePlaylist.find({ playlistId: { $in: ids } }).select("playlistId title").lean();
  return new Map(rows.map((r) => [r.playlistId, r.title || r.playlistId]));
}

/** Active (not revoked, not expired) links, newest first. */
export async function listActiveShareLinks() {
  await requireFullReport();
  await dbConnect();
  const now = new Date();
  const links = await ShareLink.find({ revokedAt: null, expiresAt: { $gt: now } }).sort({ createdAt: -1 }).lean();
  const [titles, users] = await Promise.all([
    titleMap(links),
    User.find({ _id: { $in: [...new Set(links.map((l) => String(l.createdBy)))] } }).select("name").lean(),
  ]);
  const names = new Map(users.map((u) => [String(u._id), u.name]));
  return links.map((l) => rowView(l, titles, names.get(String(l.createdBy)), now));
}

/**
 * Create a link. Returns the raw token and PIN ONCE (the caller shows them and
 * forgets them). @returns {{ ok: true, token, pin, row } | { ok: false, error }}
 */
export async function createShareLink({ allPlaylists = true, playlistIds = [], expiry = "7d", customExpiry = null, showViews = true, withPin = false }) {
  const { me } = await requireFullReport();
  await dbConnect();
  const now = new Date();
  const expiresAt = resolveExpiry({ preset: expiry, custom: customExpiry }, now);
  if (!expiresAt) return { ok: false, error: "วันหมดอายุไม่ถูกต้อง (ต้องอยู่ในอนาคต และไม่เกิน 90 วัน)" };

  let ids = [];
  if (!allPlaylists) {
    const wanted = [...new Set((Array.isArray(playlistIds) ? playlistIds : []).map(String))].slice(0, MAX_PLAYLISTS);
    // Only public playlists can be shared (the public page shows nothing else).
    ids = (await YoutubePlaylist.find({ playlistId: { $in: wanted }, privacyStatus: "public" }).select("playlistId").lean()).map((p) => p.playlistId);
    if (!ids.length) return { ok: false, error: "เลือกอย่างน้อย 1 playlist" };
  }

  const token = newToken();
  const pin = withPin ? generatePin() : null;
  const link = await ShareLink.create({
    tokenHash: hashToken(token),
    allPlaylists: !!allPlaylists,
    playlistIds: ids,
    showViews: !!showViews,
    pinHash: pin ? hashPin(pin) : null,
    expiresAt,
    createdBy: me._id,
  });
  const row = rowView(link.toObject(), await titleMap([link]), me.name, now);
  return { ok: true, token, pin, row };
}

/** Revoke (idempotent). */
export async function revokeShareLink(id) {
  await requireFullReport();
  if (!mongoose.isValidObjectId(id)) return { ok: false, error: "ไม่พบลิงก์นี้" };
  await dbConnect();
  await ShareLink.updateOne({ _id: id, revokedAt: null }, { $set: { revokedAt: new Date() } });
  return { ok: true };
}

/** The usable link for a raw token, or null — for every failure reason alike. */
export async function resolveShareLink(token) {
  const tokenHash = hashToken(token);
  if (!tokenHash) return null;
  await dbConnect();
  const link = await ShareLink.findOne({ tokenHash }).lean();
  return linkUsable(link) ? link : null;
}

/**
 * One PIN attempt for a usable link. @returns {"ok" | "wrong" | "locked" | "invalid"}
 * Writes are conditional on the counter it read, so parallel guesses can't skip the lock.
 */
export async function attemptPin(token, pin) {
  const link = await resolveShareLink(token);
  if (!link || !link.pinHash) return { result: "invalid" };
  const now = new Date();
  const locked = link.lockedUntil && new Date(link.lockedUntil) > now;
  const outcome = pinAttempt(link, locked ? false : verifyPin(pin, link.pinHash), now);
  if (outcome.set) {
    const res = await ShareLink.updateOne({ _id: link._id, failedPinAttempts: link.failedPinAttempts ?? 0 }, { $set: outcome.set });
    if (!res.modifiedCount && outcome.result !== "ok") return { result: "wrong", left: 1 }; // a parallel attempt won: try again
  }
  return { ...outcome, link };
}

/** Count one view (the caller makes it once per browser session). */
export async function countView(linkId) {
  await dbConnect();
  await ShareLink.updateOne({ _id: linkId }, { $inc: { viewCount: 1 }, $set: { lastViewedAt: new Date() } });
}
