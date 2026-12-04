// Notifications (round 83): GET /api/notifications?tab=todo|all&cursor= → one page of
// the viewer's OWN notifications + the counts (lib/notifications/read.js). Signed-in
// users only (proxy.js gates the session; the viewer is re-read here). Never cached.

import { connection } from "next/server";
import { listNotifications } from "@/lib/notifications/read";
import { getProjectViewer } from "@/lib/projects/access";

const NO_STORE = { "Cache-Control": "no-store, max-age=0" };

export async function GET(request) {
  await connection();
  const viewer = await getProjectViewer();
  if (!viewer) return Response.json({ ok: false }, { status: 401, headers: NO_STORE });
  const sp = new URL(request.url).searchParams;
  const tab = sp.get("tab") === "all" ? "all" : "todo";
  const data = await listNotifications(viewer, { tab, cursor: sp.get("cursor") ?? "", limit: Number(sp.get("limit")) || undefined });
  return Response.json({ ok: true, ...data }, { headers: NO_STORE });
}
