// A review cycle's sections, shaped for components/review/SectionReviewCard.jsx —
// pure. Used by Task Detail (lib/projects/queries.js reviewPanelData) and the
// Review Queue (reviewQueueStore.js), so both cards get the same data.

import { formatThaiDateTime } from "../projects/format.js";
import { orderSections, sectionLabel } from "./reviews.js";

const idOf = (v) => (v ? String(v) : "");

/**
 * @param {object} cycle
 * @param {string} type the task's type
 * @param {{ mine?: string[], viewerId: string, person: (id: unknown) => object | null }} ctx
 *   mine = the keys this viewer may decide now (reviews.js pendingForViewer; [] = read-only)
 */
export function sectionViews(cycle, type, { mine = [], viewerId, person }) {
  return orderSections(cycle.sections, mine).map((s) => ({
    key: s.key,
    label: sectionLabel(type, s.key),
    reviewer: person(s.reviewerId),
    verdict: s.verdict,
    feedback: s.feedback || "",
    decidedAtLabel: formatThaiDateTime(s.decidedAt),
    decidedByName: s.onBehalf ? (person(s.decidedBy)?.name ?? null) : null,
    onBehalf: !!s.onBehalf,
    carriedOver: !!s.carriedOver,
    assignedAtLabel: formatThaiDateTime(s.assignedAt),
    // This viewer may decide it now: "own" (their section) or "behalf" (full access).
    decide: mine.includes(s.key) ? (idOf(s.reviewerId) === viewerId ? "own" : "behalf") : null,
  }));
}
