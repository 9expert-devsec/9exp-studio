// Global Search (round 82): GET /api/search — signed-in users only (proxy.js gates
// the session; the viewer is re-read here). Never cached.
//   ?q=&tab=&person=&type=&status=   → { counts, groups } (lib/search/server.js)
//   ?mode=recents                    → { recents }  "เปิดล่าสุด" (lib/search/recents.js)
//   ?mode=people&q=                  → { people }   "@…" suggestions
//   ?mode=content&q=                 → { rows }     "สร้าง Task ใหม่" → เลือก Content
// The client debounces (~200 ms) and aborts stale requests.

import { connection } from "next/server";
import { getProjectViewer } from "@/lib/projects/access";
import { loadRecents } from "@/lib/search/recents";
import { parseSearch, searchAll, searchContentTargets, searchPeople } from "@/lib/search/server";

const NO_STORE = { "Cache-Control": "no-store, max-age=0" };

export async function GET(request) {
  await connection();
  const viewer = await getProjectViewer();
  if (!viewer) return Response.json({ ok: false }, { status: 401, headers: NO_STORE });
  const sp = new URL(request.url).searchParams;
  const mode = sp.get("mode") ?? "";
  const q = String(sp.get("q") ?? "").trim();
  if (mode === "recents") return Response.json({ ok: true, recents: await loadRecents(viewer) }, { headers: NO_STORE });
  if (mode === "people") return Response.json({ ok: true, people: await searchPeople(q) }, { headers: NO_STORE });
  if (mode === "content") return Response.json({ ok: true, rows: await searchContentTargets(viewer, q) }, { headers: NO_STORE });
  return Response.json({ ok: true, ...(await searchAll(viewer, parseSearch(sp))) }, { headers: NO_STORE });
}
