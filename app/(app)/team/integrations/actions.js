"use server";

// Every export of a "use server" module is a public POST endpoint.
// Full access only (superadmin or manager): each action re-reads the caller from the
// DB (authorizeFullAccess) before doing anything.

import { refresh } from "next/cache";
import { disconnectYoutube } from "@/lib/integrations/youtubeConnection";
import { syncYoutube } from "@/lib/integrations/youtubeSync";
import { authorizeFullAccess } from "@/lib/team";

const fail = (error) => ({ ok: false, error });

/** "Sync ตอนนี้": runs the full sync now (backfill on the first run). */
export async function syncYoutubeNowAction() {
  const caller = await authorizeFullAccess();
  if (caller.error) return fail(caller.error);

  const result = await syncYoutube({ reason: "manual" });
  refresh();
  if (result.skipped) return fail("มีการ Sync กำลังทำงานอยู่ ลองใหม่อีกครั้งในอีกสักครู่");
  if (!result.ok) return fail(result.error);
  const c = result.counts;
  return {
    ok: true,
    message: `Sync เสร็จ · วิดีโอ ${c.videos} (ใหม่ ${c.newVideos}) · รายวัน ${c.days} วัน · Playlist ${c.playlists ?? 0} · ผูกกับโพสต์ ${c.linkedVideos} คลิป`,
  };
}

/** "ยกเลิกการเชื่อมต่อ": revoke at Google (best effort) and clear the token. */
export async function disconnectYoutubeAction() {
  const caller = await authorizeFullAccess();
  if (caller.error) return fail(caller.error);

  const result = await disconnectYoutube();
  refresh();
  return { ok: true, revokedAtGoogle: result.revokedAtGoogle };
}
