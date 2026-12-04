// Global Search (round 82, Figma 553:427 / 553:719) — pure rules shared by the
// palette (components/search/CommandPalette.jsx) and the server (lib/search/server.js).
//
//   groups      Projects · Content · Tasks · Content Library · หลักสูตร (this order on
//               "ทั้งหมด"); each tab shows one group's full list (≤ TAB_LIMIT)
//   tokens      "@name" (a person) · "#type" (task type) · "status:<name>" (task
//               status name) — chips in the input; they narrow Tasks (and Library
//               where meaningful); the other groups ignore them
//   highlight   the matching text of a title is bold

import { TASK_TYPE_KEYS, getTaskType, taskStatuses } from "../tasks/types.js";

export const GROUPS = [
  { key: "projects", label: "Projects", tab: "Projects" },
  { key: "content", label: "Content", tab: "Content" },
  { key: "tasks", label: "Tasks", tab: "Tasks" },
  { key: "library", label: "Content Library", tab: "Library" },
  { key: "courses", label: "หลักสูตร", tab: "หลักสูตร" },
];
export const GROUP_KEYS = GROUPS.map((g) => g.key);
/** Tab order (the "ทั้งหมด" tab first; Tab / Shift+Tab cycle them). */
export const TAB_ORDER = ["all", "tasks", "content", "projects", "library", "courses"];
export const tabLabel = (key) => (key === "all" ? "ทั้งหมด" : GROUPS.find((g) => g.key === key)?.tab ?? key);

export const ALL_LIMIT = 3; // rows per group on "ทั้งหมด"
export const TAB_LIMIT = 50; // rows on a group's own tab
export const QUERY_MAX = 100;
export const DEBOUNCE_MS = 200;
export const RECENT_SHOW = 5;

/** Task types for "#…" (key + the catalog label). */
export const TYPE_TOKENS = TASK_TYPE_KEYS.map((key) => ({ key, label: getTaskType(key)?.label ?? key }));

/** Every distinct status NAME across types (for "status:…"), in catalog order. */
export const STATUS_NAMES = [...new Set(TASK_TYPE_KEYS.flatMap((t) => taskStatuses(t).map((s) => s.label)))];

/** A status name → [{ type, statuses: [key] }] for a DB clause (every type that has it). */
export function statusKeysForName(name) {
  return TASK_TYPE_KEYS.map((type) => ({ type, statuses: taskStatuses(type).filter((s) => s.label === name).map((s) => s.key) })).filter((x) => x.statuses.length);
}

/**
 * Split `text` into parts for bold highlighting of `q` (case-insensitive):
 * [{ text, hit }]. Empty q → one plain part.
 */
export function highlightParts(text, q) {
  const s = String(text ?? "");
  const needle = String(q ?? "").trim().toLowerCase();
  if (!needle) return [{ text: s, hit: false }];
  const out = [];
  const lower = s.toLowerCase();
  let i = 0;
  while (i < s.length) {
    const j = lower.indexOf(needle, i);
    if (j < 0) {
      out.push({ text: s.slice(i), hit: false });
      break;
    }
    if (j > i) out.push({ text: s.slice(i, j), hit: false });
    out.push({ text: s.slice(j, j + needle.length), hit: true });
    i = j + needle.length;
  }
  return out;
}

/**
 * What the user typed after the last space, if it starts a token:
 * { kind: "person" | "type" | "status", text } or null.
 */
export function pendingToken(input) {
  const m = /(?:^|\s)(@|#|status:)([^\s]*)$/i.exec(String(input ?? ""));
  if (!m) return null;
  const kind = m[1] === "@" ? "person" : m[1] === "#" ? "type" : "status";
  return { kind, text: m[2], start: m.index + (m[0].startsWith(" ") ? 1 : 0) };
}
