// Round 63 — project-optional Post / Article tasks ("งานเดี่ยว"). Pure rules, no
// DB, so they are node-checked; the server side lives in lib/projects/access.js
// (STANDALONE_PROJECT / findTaskScope) and lib/projects/sequence.js
// (STANDALONE_TASK_SEQ).
//
// A standalone task is stored EXACTLY like a Post / Article inside a project,
// only with `project: null` and `content: null`. Every other type stays
// project-only. Rules:
//   - no project            → standalone (Post / Article only); a posted content
//                             without a project is rejected
//   - a project             → a content is REQUIRED and must belong to it
//   - standalone tasks never touch any project's status / progress (rollupTarget)

export const STANDALONE_TYPES = ["post", "article"];
export const isStandaloneType = (type) => STANDALONE_TYPES.includes(type);

/** What the UI shows instead of a project name. */
export const STANDALONE_LABEL = "ไม่สังกัดโปรเจกต์";
/** The All Tasks / Article Management "โปรเจกต์" filter value for standalone tasks. */
export const NO_PROJECT = "none";

/** The management page of a type (Task Detail's parent for a standalone task). */
export const MANAGEMENT_PAGES = {
  article: { href: "/articles", label: "Article Management" },
  post: { href: "/posts", label: "Post Management" },
};
export const managementPage = (type) => MANAGEMENT_PAGES[type] ?? null;

const idStr = (v) => (v ? String(v) : "");

/**
 * Check a posted task scope (create, or Edit's สังกัด card) against what the DB
 * found. `project` / `content` are the docs looked up by the posted ids (the
 * content by id ALONE, so a content of another project is reported as such), or
 * null when missing / not viewable.
 * @param {{ type: string, projectId: string, contentId: string,
 *           project: object | null, content: object | null }} input
 * @returns {{ standalone: true } | { standalone: false } | { errors: Record<string, string> }}
 */
export function checkTaskScope({ type, projectId, contentId, project, content }) {
  if (!projectId) {
    if (contentId) return { errors: { contentId: "เลือกโปรเจกต์ก่อน แล้วจึงเลือก Content" } };
    if (!isStandaloneType(type)) return { errors: { projectId: "งานประเภทนี้ต้องอยู่ในโปรเจกต์" } };
    return { standalone: true };
  }
  if (!project) return { errors: { projectId: "ไม่พบโปรเจกต์นี้ หรือคุณไม่มีสิทธิ์เข้าถึง" } };
  if (!contentId) return { errors: { contentId: "เลือก Content ของโปรเจกต์นี้" } };
  if (!content) return { errors: { contentId: "ไม่พบ Content นี้" } };
  if (idStr(content.project) !== idStr(project._id)) return { errors: { contentId: "Content นี้ไม่ได้อยู่ในโปรเจกต์ที่เลือก" } };
  return { standalone: false };
}

/**
 * Which project / content a task's status and progress roll up into — null for a
 * standalone task (it never affects any project).
 * @param {{ project?: unknown, content?: unknown }} task
 */
export function rollupTarget(task) {
  if (!task?.project) return null;
  return { projectId: task.project, contentId: task.content ?? null };
}

/** Did an Edit move the task to another scope (project + content, or standalone)? */
export const scopeChanged = (task, next) =>
  idStr(task.project) !== idStr(next.projectId) || idStr(task.content) !== idStr(next.contentId);

/**
 * After the scope changes, the assignee is kept only when still eligible there
 * (the สังกัด card clears it on the client; the server re-validates anyway).
 * @param {string} assignee @param {string[]} eligibleIds
 */
export const keepAssignee = (assignee, eligibleIds) => (assignee && eligibleIds.includes(assignee) ? assignee : "");
