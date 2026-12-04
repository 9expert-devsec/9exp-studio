// Production File Locations (round 75) — pure (client-safe, node-checked).
//
// A Production may hold SEVERAL File Locations: details.fileLocations =
// [{ id, value }] in order (1, 2, 3…; the first is required once set, extras are
// optional, no upper limit). details.fileLocation keeps a copy of the FIRST value
// so every older reader keeps working. Tasks saved before round 75 have only the
// single string — read as one location with the stable id "legacy" (kept when the
// list is saved later, so a Clip that picked it keeps it).
//
// A Clip linked to a Production uses ONE of its locations: details.productionLocationId
// (the chosen id; unset = the first). If the chosen one was removed from the
// Production, the Clip falls back to the first and says so (`fellBack`).
// Unlinked (or the Production is gone) → the Clip's own details.fileLocation.

export const LOCATION_MAX = 1000;
export const LEGACY_ID = "legacy";
const ID_RE = /^[A-Za-z0-9_-]{1,40}$/;

/** A new stable id for a location (client or server). */
export function newLocationId() {
  const c = globalThis.crypto;
  return c?.randomUUID ? c.randomUUID().replace(/-/g, "").slice(0, 12) : Math.random().toString(36).slice(2, 14);
}

/** A Production's locations, read-compatible with the old single string. Empty values are skipped. */
export function productionLocations(details) {
  const d = details ?? {};
  if (Array.isArray(d.fileLocations) && d.fileLocations.length) {
    return d.fileLocations
      .map((l) => ({ id: String(l?.id ?? ""), value: typeof l?.value === "string" ? l.value.trim() : "" }))
      .filter((l) => l.id && l.value);
  }
  const one = typeof d.fileLocation === "string" ? d.fileLocation.trim() : "";
  return one ? [{ id: LEGACY_ID, value: one }] : [];
}

/**
 * Validate a posted list (the ลงการ์ด dialog / Edit Task). The first must have a
 * value; empty extras are dropped; ids are kept when well-formed, else new.
 * @param {unknown} raw  [{ id?, value }] or a JSON string of it
 * @param {{ requireFirst?: boolean }} [opts]
 * @returns {{ locations: { id: string, value: string }[] } | { error: string }}
 */
export function parseLocations(raw, { requireFirst = true } = {}) {
  let list = raw;
  if (typeof raw === "string") {
    try {
      list = JSON.parse(raw);
    } catch {
      return { error: "ระบุ File Location" };
    }
  }
  if (!Array.isArray(list)) return { error: "ระบุ File Location" };
  const rows = list.map((l) => ({ id: typeof l?.id === "string" && ID_RE.test(l.id) ? l.id : "", value: typeof l?.value === "string" ? l.value.trim() : "" }));
  if (requireFirst && !rows[0]?.value) return { error: "ระบุ File Location" };
  const kept = rows.filter((r) => r.value);
  if (kept.some((r) => r.value.length > LOCATION_MAX)) return { error: `File Location ไม่เกิน ${LOCATION_MAX} ตัวอักษร` };
  const seen = new Set();
  const locations = kept.map((r) => {
    let id = r.id && !seen.has(r.id) ? r.id : newLocationId();
    while (seen.has(id)) id = newLocationId();
    seen.add(id);
    return { id, value: r.value };
  });
  return { locations };
}

/** The $set for saving a Production's list (array + the first value mirrored). */
export const locationsSet = (locations) => ({ "details.fileLocations": locations, "details.fileLocation": locations[0]?.value ?? "" });

/**
 * THE Clip File Location rule (round 75, replaces round 59's single value).
 * @param {{ relatedProductionId?: unknown, fileLocation?: string, productionLocationId?: string | null }} clipDetails
 * @param {{ fileLocations?: object[], fileLocation?: string } | null} production  the linked Production (live), or null
 * @returns {{ value: string, fromProduction: boolean, number: number | null, id: string | null, count: number, fellBack: boolean, options: { id: string, value: string, number: number }[] }}
 */
export function clipLocation(clipDetails, production) {
  const own = typeof clipDetails?.fileLocation === "string" ? clipDetails.fileLocation.trim() : "";
  if (!clipDetails?.relatedProductionId || !production) {
    return { value: own, fromProduction: false, number: null, id: null, count: 0, fellBack: false, options: [] };
  }
  const list = productionLocations(production);
  const options = list.map((l, i) => ({ ...l, number: i + 1 }));
  if (!options.length) return { value: "", fromProduction: true, number: null, id: null, count: 0, fellBack: false, options };
  const wanted = clipDetails.productionLocationId ? String(clipDetails.productionLocationId) : null;
  const hit = wanted ? options.find((o) => o.id === wanted) : null;
  const chosen = hit ?? options[0];
  return { value: chosen.value, fromProduction: true, number: chosen.number, id: chosen.id, count: options.length, fellBack: !!wanted && !hit, options };
}

/** A Clip's posted location choice: a well-formed id, or null (= the first). */
export const parseLocationChoice = (raw) => (typeof raw === "string" && ID_RE.test(raw) ? raw : null);

/** Activity text for a list: "1) …  2) …". */
export const locationsText = (locations) => (locations ?? []).map((l, i) => `${i + 1}) ${l.value}`).join("  ");
