// Article Management (round 63, Figma 456:2095) — URL state + pure shaping.
// Shared by the server loader (lib/tasks/articles.js) and the client page
// (components/tasks/ArticleManagement.jsx), which reads the params with
// useSearchParams and writes them with the router (never copied into state).
//
//   q        search: article title, Writer name, related course / program / skill
//   writer   <userId>          ผู้เขียน (the task's assignee)
//   atype    <TaskOption id>   ประเภท (the Article Type list)
//   project  <projectId> | none   (none = ไม่สังกัดโปรเจกต์)
//   month    YYYY-MM           เดือนที่เผยแพร่ (the task's Due date, Bangkok)
//   mine     1                 เฉพาะของฉัน (I am the Writer)
// The Task Detail panel (?task=) and the drawer (?newTask / ?editTask) keep
// their own params; a filter change keeps them.

import { NO_PROJECT } from "./standalone.js";
import { monthKeyLabel } from "../projects/format.js";

const isId = (v) => typeof v === "string" && /^[a-f0-9]{24}$/i.test(v);
const first = (v) => (Array.isArray(v) ? v[0] : v);
const MONTH = /^(\d{4})-(0[1-9]|1[0-2])$/;
export const ARTICLE_SEARCH_MAX = 100;
/** Most rows one page load returns (a safety cap; the page says so when hit). */
export const ARTICLES_MAX = 1000;

/** The filter params this page owns (in URL order). */
export const ARTICLE_FILTER_KEYS = ["q", "writer", "atype", "project", "month", "mine"];

/** searchParams (object or URLSearchParams) → the parsed filters. Invalid values are dropped. */
export function parseArticleFilters(params) {
  const get = (k) => {
    const v = typeof params?.get === "function" ? params.get(k) : first(params?.[k]);
    return typeof v === "string" ? v : "";
  };
  const project = get("project");
  const month = get("month");
  return {
    q: get("q").trim().slice(0, ARTICLE_SEARCH_MAX),
    writer: isId(get("writer")) ? get("writer") : "",
    atype: isId(get("atype")) ? get("atype") : "",
    project: isId(project) || project === NO_PROJECT ? project : "",
    month: MONTH.test(month) ? month : "",
    mine: get("mine") === "1",
    // Round 97: ?archive=1 → archive articles only (lib/archive/scope.js).
    archive: get("archive") === "1",
  };
}

/** Is any filter on (the empty state offers "ล้างตัวกรอง")? */
export const hasArticleFilters = (f) => !!(f.q || f.writer || f.atype || f.project || f.month || f.mine);

/**
 * The query string after applying `changes` to the CURRENT params (every
 * non-filter param — ?task=, drawer params — is kept). Empty/false → removed.
 * @param {string} search  the current search ("?…" or "")
 * @param {Partial<Record<string, string | boolean>>} changes
 */
export function articleFiltersSearch(search, changes) {
  const sp = new URLSearchParams(String(search ?? "").replace(/^\?/, ""));
  for (const [k, v] of Object.entries(changes)) {
    if (v === true) sp.set(k, "1");
    else if (!v) sp.delete(k);
    else sp.set(k, String(v));
  }
  const s = sp.toString();
  return s ? `?${s}` : "";
}

/** [from, to) instants of a Bangkok calendar month "YYYY-MM". */
export function monthWindow(month) {
  const m = MONTH.exec(month ?? "");
  if (!m) return null;
  const y = Number(m[1]);
  const mo = Number(m[2]);
  const BKK = 7 * 3600 * 1000;
  return { from: new Date(Date.UTC(y, mo - 1, 1) - BKK), to: new Date(Date.UTC(y, mo, 1) - BKK) };
}

/** "2026-12" → "Dec 2026" (English month since round 81, ค.ศ.). */
export function monthLabel(month) {
  return MONTH.exec(month ?? "") ? monthKeyLabel(month) : "";
}

/**
 * Status groups, in page order. Round 92: every group starts expanded (ยังไม่เริ่ม
 * and เผยแพร่แล้ว used to start collapsed); the open state is per visit only
 * (GroupedTable useState) — nothing is stored. ยกเลิก is never listed (the
 * loader leaves it out).
 */
export const ARTICLE_GROUPS = [
  { key: "drafting", collapsed: false },
  { key: "waiting_assets", collapsed: false },
  { key: "scheduled", collapsed: false },
  { key: "not_started", collapsed: false },
  { key: "published", collapsed: false },
];

/**
 * Rows ({ status }) → groups in ARTICLE_GROUPS order; empty groups are dropped,
 * any other status (ยกเลิก, unknown) is left out.
 * @returns {{ key: string, collapsed: boolean, rows: object[] }[]}
 */
export function groupArticles(rows) {
  return ARTICLE_GROUPS.map((g) => ({ ...g, rows: rows.filter((r) => r.status === g.key) })).filter((g) => g.rows.length > 0);
}

/**
 * ชิ้นงาน: "x/y พร้อม" from the Related Assets readiness — null when there are
 * none ("—"); tone "partial" (orange) while x < y, "ready" (green) when x = y.
 * @param {{ total: number, ready: number }} readiness
 */
export function assetsCell(readiness) {
  if (!readiness?.total) return null;
  return { text: `${readiness.ready}/${readiness.total} พร้อม`, tone: readiness.ready >= readiness.total ? "ready" : "partial" };
}
