"use server";

// Every export of a "use server" module is a public POST endpoint.
// Temporary share links (round 68): Manager / superadmin only — lib/share/links.js
// re-checks full access (requireFullReport) before anything else; a Playlist-only
// role or anyone else gets notFound(). The raw token / PIN are returned once, to
// the creator, and never logged.

import { refresh } from "next/cache";
import { unstable_rethrow } from "next/navigation";
import { createShareLink, revokeShareLink } from "@/lib/share/links";

/** @param {{ allPlaylists: boolean, playlistIds: string[], expiry: string, customExpiry?: string, showViews: boolean, withPin: boolean }} input */
export async function createShareLinkAction(input) {
  try {
    const res = await createShareLink({
      allPlaylists: input?.allPlaylists !== false,
      playlistIds: Array.isArray(input?.playlistIds) ? input.playlistIds : [],
      expiry: String(input?.expiry ?? "7d"),
      customExpiry: input?.customExpiry ? String(input.customExpiry) : null,
      showViews: input?.showViews !== false,
      withPin: !!input?.withPin,
    });
    if (res.ok) refresh();
    return res;
  } catch (err) {
    unstable_rethrow(err);
    console.error(`[share] create: ${err?.name ?? "Error"}`);
    return { ok: false, error: "สร้างลิงก์ไม่สำเร็จ ลองใหม่อีกครั้ง" };
  }
}

export async function revokeShareLinkAction(id) {
  try {
    const res = await revokeShareLink(String(id ?? ""));
    if (res.ok) refresh();
    return res;
  } catch (err) {
    unstable_rethrow(err);
    console.error(`[share] revoke: ${err?.name ?? "Error"}`);
    return { ok: false, error: "ยกเลิกลิงก์ไม่สำเร็จ ลองใหม่อีกครั้ง" };
  }
}
