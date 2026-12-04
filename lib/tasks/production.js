// Production task people (round 38) — pure rules (no DB). Shared by the server
// (lib/tasks/details.js, the task actions, read models), the activity diff and
// node checks.
//
// details.videographers  [userId]                       ≥ 0, ≤ 10, Studio accounts
// details.presenters     [{ kind: "user", id }          ผู้ดำเนินรายการหลัก (round 59: the
//                         | { kind: "external", id }]   former single "Presenter" list, key kept)
//                                                       AT MOST 1 since round 78 (MAIN_PRESENTER_MAX)
// details.presentersSecondary  same shape               ผู้ร่วมดำเนินรายการ (optional, many; round 59
//                                                       "ผู้ดำเนินรายการรอง", renamed in round 78)
// details.locations      ["Studio A", …]                สถานที่ถ่ายทำ, ≥ 1 on save (round 59)
// Presenter entries: a Studio account (any active one) or a saved ExternalPerson.
// Posted (not stored): { kind: "external", name } = "Add <name> as external
// presenter" — the create/update action turns it into an ExternalPerson id
// (reusing one with the same nameKey; never a duplicate).
// The task's assignee is ALWAYS the first videographer (or null).

import { isHttpUrl } from "../projects/rules.js";

export const PRODUCTION_PEOPLE_MAX = 10;
/** Round 78: ผู้ดำเนินรายการหลัก is one person (an account or an outside name). */
export const MAIN_PRESENTER_MAX = 1;
export const MAIN_PRESENTER_ONE = "ผู้ดำเนินรายการหลักเลือกได้เพียง 1 คน — เพิ่มคนอื่นเป็นผู้ร่วมดำเนินรายการ";
export const MAIN_PRESENTER_LABEL = "ผู้ดำเนินรายการหลัก";
export const CO_PRESENTER_LABEL = "ผู้ร่วมดำเนินรายการ";
/** The pre-78 name of ผู้ร่วมดำเนินรายการ, still stored in old Activity rows. */
export const LEGACY_CO_PRESENTER_LABEL = "ผู้ดำเนินรายการรอง";
export const EXTERNAL_NAME_MAX = 100;
export const EXTERNAL_NOTE_MAX = 300;

const str = (v) => (typeof v === "string" ? v : "");

/** Display form of an external name: trimmed, inner whitespace collapsed. */
export const cleanExternalName = (name) => str(name).trim().replace(/\s+/g, " ");

/** Unique key of an external person: trimmed, lower-cased, spaces collapsed. */
export const externalNameKey = (name) => cleanExternalName(name).toLowerCase();

/**
 * Shape-check the posted people (no DB). `isId` validates an ObjectId string.
 * Duplicates are dropped (first wins); a new external name that equals another
 * new one (same nameKey) is dropped too.
 * @returns {{ videographers: string[], presenters: ({ kind: "user"|"external", id: string } | { kind: "external", name: string })[],
 *             errors: Record<string, string> }}
 */
export function readProductionPeople(input, isId) {
  const errors = {};
  // Videographers: ids, or the picker's { kind: "user", id } entries.
  const rawV = Array.isArray(input?.videographers) ? input.videographers : [];
  const videographers = [...new Set(rawV.map((v) => str(v && typeof v === "object" ? v.id : v)))].filter(Boolean);
  if (videographers.length > PRODUCTION_PEOPLE_MAX) errors.videographers = `Choose at most ${PRODUCTION_PEOPLE_MAX} videographers.`;
  else if (!videographers.every(isId)) errors.videographers = "Choose videographers from the list.";

  // Round 59: หลัก (presenters) then ผู้ร่วม (presentersSecondary); one person in both
  // lists stays in หลัก only. Round 78: หลัก holds at most one person.
  const seen = new Set();
  const presenters = readPresenterList(input?.presenters, isId, seen, "presenters", errors);
  if (presenters.length > MAIN_PRESENTER_MAX && !errors.presenters) errors.presenters = MAIN_PRESENTER_ONE;
  const presentersSecondary = readPresenterList(input?.presentersSecondary, isId, seen, "presentersSecondary", errors);
  return { videographers, presenters, presentersSecondary, errors };
}

function readPresenterList(raw, isId, seen, field, errors) {
  const out = [];
  for (const p of Array.isArray(raw) ? raw : []) {
    if (!p || typeof p !== "object") continue;
    const kind = str(p.kind);
    const id = str(p.id);
    if ((kind === "user" || kind === "external") && id) {
      if (!isId(id)) {
        errors[field] = "Choose presenters from the list.";
        continue;
      }
      const key = `${kind}:${id}`;
      if (!seen.has(key)) out.push({ kind, id });
      seen.add(key);
    } else if (kind === "external") {
      const name = cleanExternalName(p.name);
      if (!name) continue;
      if (name.length > EXTERNAL_NAME_MAX) {
        errors[field] = `External names can be at most ${EXTERNAL_NAME_MAX} characters.`;
        continue;
      }
      const key = `new:${externalNameKey(name)}`;
      if (!seen.has(key)) out.push({ kind: "external", name });
      seen.add(key);
    } else {
      errors[field] = "Choose presenters from the list.";
    }
  }
  if (out.length > PRODUCTION_PEOPLE_MAX) errors[field] = `Choose at most ${PRODUCTION_PEOPLE_MAX} presenters.`;
  return out;
}

/** Every presenter entry of a Production (หลัก first, then ผู้ร่วม). */
export const allPresenters = (details) => [...(details?.presenters ?? []), ...(details?.presentersSecondary ?? [])];

/** Studio accounts among the presenters (either field) — ids as strings. */
export const presenterUserIds = (details) =>
  allPresenters(details)
    .filter((p) => p?.kind === "user" && p.id)
    .map((p) => String(p.id));

// ── Locations (round 59) ──────────────────────────────────────────────────

export const LOCATIONS_MAX = 20;
export const LOCATION_NAME_MAX = 200;
export const LOCATION_REQUIRED = "เพิ่มสถานที่ถ่ายทำอย่างน้อย 1 แห่ง";

/** Display form: trimmed, inner whitespace collapsed. */
export const cleanLocation = (v) => str(v).trim().replace(/\s+/g, " ");
/** De-dup key: cleaned + lower-cased. */
export const locationKey = (v) => cleanLocation(v).toLowerCase();

/** Distinct locations (case-insensitive, first spelling wins), empties dropped. */
export function dedupeLocations(list) {
  const seen = new Set();
  const out = [];
  for (const raw of Array.isArray(list) ? list : []) {
    const name = cleanLocation(typeof raw === "object" && raw ? raw.label ?? raw.name : raw);
    const key = name.toLowerCase();
    if (!name || seen.has(key)) continue;
    seen.add(key);
    out.push(name);
  }
  return out;
}

/** Posted สถานที่ถ่ายทำ → { locations, errors } (≥ 1 when `required`). */
export function readProductionLocations(input, { required = true } = {}) {
  const errors = {};
  const locations = dedupeLocations(input?.locations);
  if (required && !locations.length) errors.locations = LOCATION_REQUIRED;
  else if (locations.length > LOCATIONS_MAX) errors.locations = `ไม่เกิน ${LOCATIONS_MAX} แห่ง`;
  else if (locations.some((l) => l.length > LOCATION_NAME_MAX)) errors.locations = `ชื่อสถานที่ไม่เกิน ${LOCATION_NAME_MAX} ตัวอักษร`;
  return { locations, errors };
}

/**
 * Suggestions from locations already used: one per distinct name (case-insensitive;
 * the most-used spelling shown), most-used first, then alphabetical (Thai).
 * @param {string[][]} lists  each Production task's locations
 * @returns {{ label: string, count: number }[]}
 */
export function rankLocations(lists) {
  const byKey = new Map();
  for (const list of lists ?? []) {
    for (const name of dedupeLocations(list)) {
      const key = name.toLowerCase();
      const g = byKey.get(key) ?? { count: 0, spellings: new Map() };
      g.count += 1;
      g.spellings.set(name, (g.spellings.get(name) ?? 0) + 1);
      byKey.set(key, g);
    }
  }
  return [...byKey.values()]
    .map((g) => ({ label: [...g.spellings.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], "th"))[0][0], count: g.count }))
    .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label, "th"));
}

/**
 * Migration (round 59): session locations move to the task-level list. Returns the
 * merged locations (existing first, then each session's, de-duplicated), the
 * sessions without `location`, and whether anything changes.
 */
export function moveSessionLocations(details) {
  const sessions = Array.isArray(details?.shootSessions) ? details.shootSessions : [];
  const fromSessions = sessions.map((x) => x?.location).filter((l) => cleanLocation(l));
  const before = Array.isArray(details?.locations) ? details.locations : [];
  const locations = dedupeLocations([...before, ...fromSessions]);
  const hasField = sessions.some((x) => x && "location" in x);
  const stripped = sessions.map((x) => {
    if (!x || !("location" in x)) return x;
    const { location: _drop, ...rest } = x;
    return rest;
  });
  const added = locations.length - dedupeLocations(before).length;
  return { locations, sessions: stripped, added, changed: hasField || added > 0 };
}

const URL_MAX = 2000;

/**
 * Idea (scriptUrl): optional http(s) link. Round 60: Note (recordUrl, "File
 * Record" before round 59) is no longer in the form; a stored value is kept by
 * the details parser, never read from input.
 */
export function readProductionLinks(input) {
  const errors = {};
  const read = (field) => {
    const url = str(input?.[field]).trim();
    if (url && (url.length > URL_MAX || !isHttpUrl(url))) errors[field] = "Enter a full http:// or https:// link.";
    return url;
  };
  return { scriptUrl: read("scriptUrl"), errors };
}

/**
 * Who may be picked, given facts loaded from the DB (pure). A person already
 * stored on this task stays allowed (the form shows the ineligible hint).
 * @param {{ videographers: string[], presenters: object[] }} people  from readProductionPeople
 * @param {{ eligibleVideographers: Set<string>, activeUserIds: Set<string>, activeExternalIds: Set<string>,
 *           storedVideographers: Set<string>, storedPresenterKeys: Set<string> }} facts
 * @returns {Record<string, string>} errors
 */
export function checkProductionPeople(people, facts) {
  const errors = {};
  const badV = people.videographers.find((id) => !facts.storedVideographers.has(id) && !facts.eligibleVideographers.has(id));
  if (badV) errors.videographers = "One of these people can't film production tasks in this project.";
  for (const field of ["presenters", "presentersSecondary"]) {
    for (const p of people[field] ?? []) {
      if (!p.id || facts.storedPresenterKeys.has(personKey(p))) continue; // new name / unchanged
      if (p.kind === "user" && !facts.activeUserIds.has(p.id)) {
        errors[field] = "One of these people is no longer available. Choose someone else.";
        break;
      }
      if (p.kind === "external" && !facts.activeExternalIds.has(p.id)) {
        errors[field] = "One of these external presenters is no longer available. Choose someone else.";
        break;
      }
    }
  }
  return errors;
}

/** The task's main assignee: the first videographer, or null. */
export const mainAssignee = (videographers) => (Array.isArray(videographers) && videographers.length ? videographers[0] : null);

const idString = (v) => (v ? String(v) : "");

/**
 * Every Studio account involved in a task (deciding whose work it is): the
 * assignee, plus — Production — every videographer and account presenter.
 * @returns {string[]} unique user ids
 */
export function involvedUserIds(task) {
  const d = task?.details ?? {};
  const ids = [
    idString(task?.assignee),
    ...(d.videographers ?? []).map(idString),
    ...presenterUserIds(d),
  ].filter(Boolean);
  return [...new Set(ids)];
}

/**
 * Round 56 — EVERY Studio account on a task, for the All Tasks person filter and
 * its "+N": involvedUserIds plus the Photo Editor. Reviewers never count. (Not
 * used for write rights: canChangeTaskStatus keeps involvedUserIds.)
 * @returns {string[]} unique user ids
 */
export function taskPeopleIds(task) {
  const editor = task?.type === "photo" ? idString(task?.details?.editor) : "";
  return [...new Set([...involvedUserIds(task), editor].filter(Boolean))];
}

/** All Tasks "+N" (Production and Photo): people on the task beyond the main assignee. */
export const otherPeopleCount = (task) => {
  if (task?.type !== "production" && task?.type !== "photo") return 0;
  const assignee = idString(task.assignee);
  return taskPeopleIds(task).filter((id) => id !== assignee).length;
};

/**
 * Cards' "+N": the OTHER accounts on a Production task beyond the assignee
 * (videographers and account presenters; externals don't count).
 */
export const extraPeopleCount = (task) => {
  if (task?.type !== "production") return 0;
  const assignee = idString(task.assignee);
  return involvedUserIds(task).filter((id) => id !== assignee).length;
};

/** "user:<id>" / "external:<id>" — a stable key per person entry. */
export const personKey = (p) => (typeof p === "object" && p ? `${p.kind}:${idString(p.id)}` : `user:${idString(p)}`);

const ROLES = [
  ["videographers", "Videographer"],
  ["presenters", MAIN_PRESENTER_LABEL],
  ["presentersSecondary", CO_PRESENTER_LABEL],
];

/**
 * Who was added / removed per role between two details objects (keys from
 * personKey; order: as listed after / before). [] when nothing changed.
 * @returns {{ role: string, added: string[], removed: string[] }[]}
 */
export function peopleChanges(beforeDetails, afterDetails) {
  const out = [];
  for (const [field, role] of ROLES) {
    const b = (beforeDetails?.[field] ?? []).map(personKey);
    const a = (afterDetails?.[field] ?? []).map(personKey);
    const added = a.filter((k) => !b.includes(k));
    const removed = b.filter((k) => !a.includes(k));
    if (added.length || removed.length) out.push({ role, added, removed });
  }
  return out;
}

/** A stored Activity role → today's wording (old rows say ผู้ดำเนินรายการรอง). */
export const roleLabel = (role) => (role === LEGACY_CO_PRESENTER_LABEL ? CO_PRESENTER_LABEL : role);

/** "Videographer: + Somchai, − Nida" (names already resolved). */
export function peopleLine({ role, added = [], removed = [] }) {
  const parts = [...added.map((n) => `+ ${n}`), ...removed.map((n) => `− ${n}`)];
  return `${roleLabel(role)}: ${parts.join(", ")}`;
}

/**
 * Round 78 migration rule: keep the FIRST ผู้ดำเนินรายการหลัก, move the others to
 * the END of ผู้ร่วมดำเนินรายการ (anyone already there is not added twice; the kept
 * main never stays in ผู้ร่วม). Idempotent: a task with ≤ 1 main → changed false.
 * @returns {{ changed: boolean, presenters: object[], presentersSecondary: object[], moved: object[] }}
 */
export function splitMainPresenters(details) {
  const mains = (details?.presenters ?? []).filter((p) => p?.id);
  const secondary = details?.presentersSecondary ?? [];
  if (mains.length <= MAIN_PRESENTER_MAX) return { changed: false, presenters: details?.presenters ?? [], presentersSecondary: secondary, moved: [] };
  const [keep, ...rest] = mains;
  const keepKey = personKey(keep);
  const seen = new Set([keepKey]);
  const nextSecondary = [];
  for (const p of [...secondary, ...rest]) {
    const k = personKey(p);
    if (seen.has(k)) continue;
    seen.add(k);
    nextSecondary.push(p);
  }
  const before = new Set(secondary.map(personKey));
  const moved = nextSecondary.filter((p) => !before.has(personKey(p)));
  return { changed: true, presenters: [keep], presentersSecondary: nextSecondary, moved };
}
