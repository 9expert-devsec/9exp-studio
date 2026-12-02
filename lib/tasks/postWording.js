// Post "Wording Post" (round 62) — pure rules (no DB, no React). Shared by the
// details parser, the edit pre-fill, the Task Detail read model, the Post form,
// the Task Options admin and node checks.
//
// A Post Type (TaskOption list "post_type") carries a wording TEMPLATE; the
// template decides which Wording fields the Post shows. THE MAP is
// WORDING_TEMPLATES below — the form, the parser and the Task Detail card all read it.
//
// Stored on the Post task (details), one flat key per field so each template's
// values survive a switch to another template (hidden, kept, shown again on the
// way back; a save never deletes them):
//   youtube  ytTitle · ytDescription · playlists (PostPlaylist ids) · tags (strings)
//   short    shortTitle · caption
//   general  brief (the existing rich-text Brief)
// The Post Type itself stays in details.workType (an option of the post_type list).

export const POST_TEMPLATES = [
  { key: "youtube", label: "YouTube Video", hint: "YouTube video และ Shorts" },
  { key: "short", label: "Short Video", hint: "TikTok, Facebook Reel" },
  { key: "general", label: "ทั่วไป", hint: "Brief แบบ rich text" },
];
export const POST_TEMPLATE_KEYS = POST_TEMPLATES.map((t) => t.key);
export const postTemplate = (key) => POST_TEMPLATES.find((t) => t.key === key) ?? null;

/**
 * Template → fields, in display order. `kind`: line (single line), text
 * (multi-line plain text, line breaks kept), rich (HTML), playlists, tags.
 * `limit`: a YouTube counter (warning colour only, never blocks the save).
 */
export const WORDING_TEMPLATES = {
  youtube: [
    { key: "ytTitle", label: "Title", hint: "ชื่อวิดีโอ", kind: "line", limit: 100 },
    { key: "ytDescription", label: "Description", hint: "คำอธิบายวิดีโอ", kind: "text", limit: 5000 },
    { key: "playlists", label: "Playlist", kind: "playlists" },
    { key: "tags", label: "Tags", kind: "tags", limit: 500 },
  ],
  short: [
    { key: "shortTitle", label: "Title", hint: "ชื่อวิดีโอ", kind: "line" },
    { key: "caption", label: "Caption", hint: "คำอธิบายวิดีโอ", kind: "text" },
  ],
  general: [{ key: "brief", label: "Brief", kind: "rich" }],
};
export const WORDING_KEYS = [...new Set(Object.values(WORDING_TEMPLATES).flat().map((f) => f.key))];
export const wordingFields = (template) => WORDING_TEMPLATES[template] ?? [];

// Hard caps (sanity); the YouTube limits above are soft (counters only).
export const LINE_MAX = 300;
export const TEXT_MAX = 20000;
export const TAGS_MAX = 100;
export const TAG_MAX = 100;
export const PLAYLISTS_MAX = 20;
export const PLAYLIST_NAME_MAX = 100;
export const PRESET_NAME_MAX = 80;
export const PRESET_RELATED_MAX = 50;

const str = (v) => (typeof v === "string" ? v : "");

// ── Plain text ────────────────────────────────────────────────────────────

/** Single line: spaces collapsed, trimmed. */
export const cleanLine = (v) => str(v).replace(/\s+/g, " ").trim();

/** Multi-line plain text: CRLF → LF, trailing spaces per line dropped, trimmed. */
export const cleanText = (v) =>
  str(v)
    .replace(/\r\n?/g, "\n")
    .split("\n")
    .map((l) => l.replace(/[ \t]+$/, ""))
    .join("\n")
    .trim();

// ── Tags ──────────────────────────────────────────────────────────────────

/** One tag: trimmed, a leading "#" stripped, inner spaces collapsed. */
export const cleanTag = (v) => str(v).trim().replace(/^#+/, "").replace(/\s+/g, " ").trim().slice(0, TAG_MAX);
export const tagKey = (v) => cleanTag(v).toLowerCase();

/** Split typed / pasted text on commas and line breaks. */
export const splitTags = (text) => str(text).split(/[,\n]/).map(cleanTag).filter(Boolean);

/** Tags: cleaned, empty dropped, de-duplicated case-insensitively (first spelling kept), order kept. */
export function normalizeTags(list) {
  const seen = new Set();
  const out = [];
  for (const raw of Array.isArray(list) ? list : [list]) {
    for (const t of typeof raw === "string" && /[,\n]/.test(raw) ? splitTags(raw) : [cleanTag(raw)]) {
      const k = t.toLowerCase();
      if (!t || seen.has(k)) continue;
      seen.add(k);
      out.push(t);
    }
  }
  return out;
}

/** Copy / count string: "tag1, tag2, tag3". */
export const tagsText = (tags) => normalizeTags(tags).join(", ");

/** Append `extra` to `tags` (merge, never replace): de-duplicated, existing order first. */
export const mergeTags = (tags, extra) => normalizeTags([...(tags ?? []), ...(extra ?? [])]);

// ── Counters (YouTube) ────────────────────────────────────────────────────

/** { used, limit, over } for a field; tags count the joined "a, b, c" string. */
export function counter(field, value) {
  if (!field?.limit) return null;
  const used = field.kind === "tags" ? tagsText(value).length : str(value).length;
  return { used, limit: field.limit, over: used > field.limit };
}

// ── Playlists ─────────────────────────────────────────────────────────────

export const cleanPlaylistName = (v) => str(v).replace(/\s+/g, " ").trim().slice(0, PLAYLIST_NAME_MAX);
export const playlistKey = (v) => cleanPlaylistName(v).toLowerCase();

/**
 * Picker entries → [{ id } | { name }]: ids kept, new names cleaned; one entry per
 * playlist (an id once; a name once case-insensitively, and never a name that
 * matches a picked existing playlist's name — `known`: id → name).
 */
export function normalizePlaylistEntries(entries, known = new Map()) {
  const list = Array.isArray(entries) ? entries : [];
  const isId = (e) => e && typeof e === "object" && e.id;
  // Names of the picked existing playlists: a typed name equal to one is dropped.
  const keys = new Set(list.filter(isId).map((e) => String(e.id)).filter((id) => known.has(id)).map((id) => playlistKey(known.get(id))));
  const ids = new Set();
  const out = [];
  for (const e of list) {
    if (isId(e)) {
      const id = String(e.id);
      if (ids.has(id)) continue;
      ids.add(id);
      out.push({ id });
    } else {
      const name = cleanPlaylistName(e && typeof e === "object" ? e.name : e);
      const k = name.toLowerCase();
      if (!name || keys.has(k)) continue;
      keys.add(k);
      out.push({ name });
    }
  }
  return out;
}

/** Playlists by usage (most used first), then list order, then name. */
export const rankPlaylists = (rows) =>
  [...rows].sort((a, b) => (b.usedBy ?? 0) - (a.usedBy ?? 0) || (a.order ?? 0) - (b.order ?? 0) || String(a.name).localeCompare(String(b.name)));

// ── Tag presets ───────────────────────────────────────────────────────────

const relKey = (r) => (r?.kind && r?.refId ? `${r.kind}:${r.refId}` : "");

/**
 * Popover groups: "แนะนำ" = active presets whose related items include the task's
 * Related (exact kind + id); then the rest. `q` filters both by name or tag.
 * @param {{ id: string, name: string, tags: string[], related: { kind, refId }[], active?: boolean }[]} presets
 * @param {{ kind: string, refId: string } | null} related the task's current Related
 */
export function groupPresets(presets, related, q = "") {
  const key = relKey(related);
  const term = str(q).trim().toLowerCase();
  const match = (p) => !term || p.name.toLowerCase().includes(term) || (p.tags ?? []).some((t) => t.toLowerCase().includes(term));
  const live = presets.filter((p) => p.active !== false && match(p));
  const isRec = (p) => !!key && (p.related ?? []).some((r) => relKey(r) === key);
  return { recommended: live.filter(isRec), others: live.filter((p) => !isRec(p)) };
}

// ── Saving: keep hidden templates ─────────────────────────────────────────

/**
 * The wording values to STORE: the chosen template's fields from `input`
 * (already cleaned by `read`), every other template's fields kept from `prev`
 * (hidden, never deleted).
 * @param {string} template the chosen Post Type's template
 * @param {object} input posted details
 * @param {object} prev stored details ({} on create)
 * @param {(key: string, raw: unknown) => unknown} read cleans one field's input
 */
export function wordingToStore(template, input, prev, read) {
  const active = new Set(wordingFields(template).map((f) => f.key));
  const out = {};
  for (const key of WORDING_KEYS) {
    if (active.has(key)) out[key] = read(key, input?.[key]);
    else if (prev && prev[key] !== undefined) out[key] = prev[key];
  }
  return out;
}

/** Is every field of this template empty? (Task Detail "ยังไม่ได้กรอก Wording".) */
export function wordingEmpty(template, values) {
  return wordingFields(template).every((f) => {
    const v = values?.[f.key];
    return Array.isArray(v) ? v.length === 0 : !str(v).trim();
  });
}
