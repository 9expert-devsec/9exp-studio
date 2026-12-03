// Cron route gate (round 65: shared by /api/cron/msdb-sync and /api/cron/youtube-sync).
// Requires `Authorization: Bearer ${CRON_SECRET}` — Vercel Cron sends it when
// CRON_SECRET is set; an external scheduler sends the same header. Missing / wrong
// header, or CRON_SECRET unset → false. proxy.js skips /api/cron (no session there),
// so this check is the only gate.

import "server-only";
import { createHash, timingSafeEqual } from "node:crypto";

const digest = (s) => createHash("sha256").update(s, "utf8").digest();

/** Constant-time compare (hashing first makes both sides the same length). */
export function cronAuthorized(request) {
  const secret = process.env.CRON_SECRET;
  if (!secret) return false;
  const header = request.headers.get("authorization") ?? "";
  return timingSafeEqual(digest(header), digest(`Bearer ${secret}`));
}

export const cronUnauthorized = () => Response.json({ ok: false, error: "Unauthorized" }, { status: 401 });
