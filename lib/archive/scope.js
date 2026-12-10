// Round 97 — Archive mode: the ONE place that says what "archive" means.
//
// Archive data = the one-time AppSheet import (scripts/appsheet-import/): archive
// Projects ("Archive · Graphic 2023", …) and their Contents / Tasks, each flagged
// `archive: true` (Task / Content carry a denormalised copy of the project's flag,
// so a task query needs no join). Archive data is READ-ONLY and never mixes with
// live work: work-tracking views filter it out with LIVE; a few views show it
// (Content Library, Search, Related Assets picker, YouTube) or show ONLY it behind
// an "Archive" switch (Projects, Post / Article Management).
//
// Documents written before round 97 have no `archive` field — they are live, so
// every filter uses { $ne: true }, never { archive: false }.
// Pure (no DB, no server-only imports): shared by server code, tests and the client.

export const ARCHIVE_READ_ONLY = "งาน Archive เป็นข้อมูลอ่านอย่างเดียว";
export const ARCHIVE_BANNER = "ข้อมูล Archive จาก AppSheet · อ่านอย่างเดียว";

/** Mongo filter: live (not archive) documents. A fresh object each call (Mongoose may cast filters in place). */
export const liveFilter = () => ({ archive: { $ne: true } });
/** Mongo filter: archive documents only. */
export const archiveFilter = () => ({ archive: true });
/** The live filter as a value, for spreading into a query: `{ ...LIVE }` copies the top level only — prefer liveFilter(). */
export const LIVE = liveFilter();

/** `filter` AND live — keeps `filter` untouched. */
export const andLive = (filter) => (filter && Object.keys(filter).length ? { $and: [filter, liveFilter()] } : liveFilter());

/** Is this Project / Content / Task an archive document? */
export const isArchived = (doc) => doc?.archive === true;

export class ArchivedError extends Error {
  constructor() {
    super(ARCHIVE_READ_ONLY);
    this.name = "ArchivedError";
    this.code = "ARCHIVED";
  }
}

/** Throws ArchivedError when ANY of the docs is archive (null / undefined docs are ignored). */
export function assertNotArchived(...docs) {
  if (docs.some(isArchived)) throw new ArchivedError();
}

/** Non-throwing form for server actions that answer { ok: false, error }: the message, or null. */
export const archivedMessage = (...docs) => (docs.some(isArchived) ? ARCHIVE_READ_ONLY : null);

/** "AppSheet 2401-006Y" (D8), or null when the doc wasn't imported. */
export const legacyBadge = (doc) => (doc?.legacy?.source === "appsheet" && doc.legacy.id ? `AppSheet ${doc.legacy.id}` : null);
