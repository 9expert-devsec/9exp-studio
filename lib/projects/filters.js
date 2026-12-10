// List filters live in the URL, derived from searchParams on every render (never
// copied into state). Pure; shared by the server pages and the client toolbars.
//   /projects            ?view=grid|list&status=open,in_progress   (a legacy ?type= is ignored)
//                        &archive=1&group=year|type   (round 97: the Archive tab — archive projects only)
//   /projects/[id]       ?q=<search>&status=<one status>           (Content tab)
//   /projects/[id]/content/[contentId]   ?q=&status=&sort=&view=    (Tasks section)

import { PROJECT_STATUSES } from "./rules";

const first = (v) => (Array.isArray(v) ? v[0] : v);

/** @param {Record<string, string | string[] | undefined>} params */
export function parseProjectFilters(params = {}) {
  const view = first(params.view) === "list" ? "list" : "grid";
  const statuses = String(first(params.status) ?? "")
    .split(",")
    .filter((s) => PROJECT_STATUSES.includes(s));
  const archive = first(params.archive) === "1";
  const group = archive && first(params.group) === "type" ? "type" : "year";
  return { view, statuses: [...new Set(statuses)], archive, group };
}

export const hasActiveFilters = (f) => f.statuses.length > 0;

/** Query string for a filter state (defaults omitted). */
export function projectFiltersQuery({ view, statuses, archive, group }) {
  const q = new URLSearchParams();
  if (view === "list") q.set("view", "list");
  if (statuses?.length) q.set("status", statuses.join(","));
  if (archive) q.set("archive", "1");
  if (archive && group === "type") q.set("group", "type");
  const s = q.toString();
  return s ? `?${s}` : "";
}

export const CONTENT_SEARCH_MAX = 100;

const objectIdParam = (v) => {
  const raw = String(first(v) ?? "");
  return /^[a-f0-9]{24}$/i.test(raw) ? raw : "";
};

/**
 * Content tab: free-text search + a single status. `task=<taskId>` opens the
 * Task Detail panel (both pages; shareable, Back closes it).
 */
export function parseContentFilters(params = {}) {
  const q = String(first(params.q) ?? "").trim().slice(0, CONTENT_SEARCH_MAX);
  const statusRaw = first(params.status);
  const status = PROJECT_STATUSES.includes(statusRaw) ? statusRaw : "";
  return { q, status, task: objectIdParam(params.task) };
}

/**
 * Content detail → Tasks toolbar: ?q=&status=&sort=manual|due_asc|due_desc&view=cards|table
 * `status` is a status GROUP (open / in_progress / completed / cancelled): raw task
 * statuses differ per type. `sort=manual` (default) = the drag order
 * (lib/projects/order.js). `newTask=1` opens the Create Task drawer;
 * `editTask=<taskId>` opens it in edit mode. Round 80: `fromAsset=<taskId>` (with
 * newTask=1) starts a NEW Post from that library item (Content Inventory "สร้างโพสต์").
 */
export const TASK_SORTS = ["manual", "due_asc", "due_desc"];
export const TASK_VIEWS = ["cards", "table"];

/** Next sort in the toolbar cycle: Manual → Due ↑ → Due ↓ → Manual. */
export const nextTaskSort = (sort) => TASK_SORTS[(TASK_SORTS.indexOf(sort) + 1) % TASK_SORTS.length];

export function parseTaskFilters(params = {}) {
  const { q, status, task } = parseContentFilters(params);
  const sort = TASK_SORTS.includes(first(params.sort)) ? first(params.sort) : "manual";
  const view = TASK_VIEWS.includes(first(params.view)) ? first(params.view) : "cards";
  const newTask = first(params.newTask) === "1";
  const editTask = objectIdParam(params.editTask);
  const fromAsset = newTask ? objectIdParam(params.fromAsset) : "";
  return { q, status, sort, view, newTask, editTask, task, fromAsset };
}

export const hasTaskFilters = (f) => !!f.q || !!f.status;

/** Query string for a task filter state (defaults omitted). */
export function taskFiltersQuery({ q, status, sort, view, newTask, editTask, task }) {
  const sp = new URLSearchParams();
  if (q?.trim()) sp.set("q", q.trim());
  if (status) sp.set("status", status);
  if (sort && sort !== "manual") sp.set("sort", sort);
  if (view && view !== "cards") sp.set("view", view);
  if (task) sp.set("task", task);
  if (newTask) sp.set("newTask", "1");
  else if (editTask) sp.set("editTask", editTask);
  const s = sp.toString();
  return s ? `?${s}` : "";
}

export const hasContentFilters = (f) => !!f.q || !!f.status;

export function contentFiltersQuery({ q, status, task }) {
  const sp = new URLSearchParams();
  if (q?.trim()) sp.set("q", q.trim());
  if (status) sp.set("status", status);
  if (task) sp.set("task", task);
  const s = sp.toString();
  return s ? `?${s}` : "";
}
