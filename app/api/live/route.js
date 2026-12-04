// Live refresh marker (round 75): GET /api/live?scope=task:<id>|project:<id>|global
// → { version } (lib/live/version.js). Never cached; tiny; signed-in users only
// (proxy.js gates the session, the scope's read access is re-checked here). 404 when
// the viewer may not see the scope — the client stops polling.

import { connection } from "next/server";
import { liveVersion, parseScope } from "@/lib/live/version";
import { getProjectViewer } from "@/lib/projects/access";

const NO_STORE = { "Cache-Control": "no-store, max-age=0" };

export async function GET(request) {
  await connection();
  const viewer = await getProjectViewer();
  if (!viewer) return Response.json({ ok: false }, { status: 401, headers: NO_STORE });
  const scope = parseScope(new URL(request.url).searchParams.get("scope"));
  if (!scope) return Response.json({ ok: false }, { status: 400, headers: NO_STORE });
  const version = await liveVersion(viewer, scope);
  if (version == null) return Response.json({ ok: false }, { status: 404, headers: NO_STORE });
  return Response.json({ ok: true, version }, { headers: NO_STORE });
}
