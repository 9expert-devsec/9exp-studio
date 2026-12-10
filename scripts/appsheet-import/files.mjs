// Round 96 — index of the downloaded AppSheet Drive folder (read-only). Google
// Drive splits a big download into several zips ("…-1-002", "…-1-003", …), each
// unzipping to its own "<part>/Media & Social Plan/…" tree; this merges them by
// the path AppSheet stores ("Graphic_Images/2301-001G.Thumbnail.021758.png").

import { existsSync, readdirSync, statSync } from "node:fs";
import path from "node:path";

const APP_ROOT = "Media & Social Plan";

/** → { provided, parts: [name], files: Map<relPath, { size, full }> } (relPath uses "/"). */
export function indexFiles(dir) {
  const files = new Map();
  if (!dir || !existsSync(dir)) return { provided: false, parts: [], files };
  const parts = readdirSync(dir, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name).sort();
  const walk = (abs, rel) => {
    for (const e of readdirSync(abs, { withFileTypes: true })) {
      const a = path.join(abs, e.name);
      const r = rel ? `${rel}/${e.name}` : e.name;
      if (e.isDirectory()) walk(a, r);
      else if (e.isFile() && !files.has(r)) files.set(r, { size: statSync(a).size, full: a });
    }
  };
  for (const p of parts) {
    const root = path.join(dir, p, APP_ROOT);
    if (existsSync(root)) walk(root, "");
    else walk(path.join(dir, p), "");
  }
  return { provided: true, parts, files };
}

/** An AppSheet file reference → { status: "found"|"missing"|"not_a_path", size?, rel }. */
export function resolveFile(index, ref) {
  const rel = String(ref ?? "").trim().replace(/\\/g, "/").replace(/^\/+/, "");
  if (!rel || rel.startsWith("#") || /^https?:/i.test(rel) || !rel.includes("/")) return { status: "not_a_path", rel };
  if (!index.provided) return { status: "not_provided", rel };
  let decoded = rel;
  try {
    decoded = decodeURIComponent(rel);
  } catch {
    // keep the raw path
  }
  const f = index.files.get(rel) ?? index.files.get(decoded);
  return f ? { status: "found", size: f.size, rel } : { status: "missing", rel };
}
