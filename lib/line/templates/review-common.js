// Shared review rules and pieces for REVIEW_REQUESTED, REVIEW_RESUBMITTED, REVIEW_APPROVED, REVISION_REQUIRED.
import { NotificationRuleError } from '../errors.js';
import { assertActionUrl, externalBrowserUrl, resolveActionUrl, resolveTaskActionUrl, taskPath } from '../util/url.js';
import { TASK_REQUIRED, requireFields } from './task-assigned.js';

// CONTENT is Studio's (Graphic). A section may bring its own label; these are the defaults.
export const SECTION_LABELS = Object.freeze({ PRESENT: 'Present', VIDEO: 'Video', CONTENT: 'Content', DESIGN: 'Reviewer' });
const ALLOWED_TYPES = Object.keys(SECTION_LABELS);

/** One status vocabulary for every review template. */
export const SECTION_STATUSES = Object.freeze(['PENDING', 'PASSED', 'REVISE']);

// Which section types each task type may use (spec 8.5). Other task types: any allowed type.
const TASK_TYPE_SECTIONS = Object.freeze({
  VIDEO_EDITING: { types: ['PRESENT', 'VIDEO'], min: 1, max: 2 },
  GRAPHIC_DESIGN: { types: ['DESIGN'], min: 1, max: 1 },
});

export const isText = (v) => typeof v === 'string' && v.trim().length > 0;

/** 1 → "V.01", 12 → "V.12", 123 → "V.123" */
export const versionLabel = (v) => `V.${String(v).padStart(2, '0')}`;

/**
 * Validate a review payload. Throws NotificationRuleError (422) with details.
 *  person:           path of the required person ('submittedBy' or 'assignee')
 *  reviewerRequired: every section needs reviewer.name
 *  statusRequired:   every section needs a status from SECTION_STATUSES
 * Returns normalised sections: [{ ...section, type (upper-case), label, status? }]
 */
export function validateReview(data, { person, reviewerRequired = true, statusRequired = false }) {
  requireFields(data, [...TASK_REQUIRED, `${person}.name`]);

  if (!Number.isInteger(data.version) || data.version < 1) {
    throw new NotificationRuleError('version must be a positive integer', { version: data.version ?? null });
  }

  const { sections } = data;
  if (!Array.isArray(sections) || sections.length === 0) {
    throw new NotificationRuleError('at least one review section is required', { count: Array.isArray(sections) ? 0 : null });
  }
  if (sections.length > 2) {
    throw new NotificationRuleError('at most 2 review sections are allowed', { count: sections.length });
  }

  const missing = [];
  sections.forEach((s, i) => {
    if (!s || typeof s !== 'object') missing.push(`sections[${i}]`);
    else {
      if (!isText(s.type)) missing.push(`sections[${i}].type`);
      if (reviewerRequired && !isText(s.reviewer?.name)) missing.push(`sections[${i}].reviewer.name`);
      if (statusRequired && !isText(s.status)) missing.push(`sections[${i}].status`);
    }
  });
  if (missing.length) throw new NotificationRuleError(`missing required fields: ${missing.join(', ')}`, { missing });

  const types = sections.map((s) => s.type.trim().toUpperCase());
  types.forEach((t, index) => {
    if (!ALLOWED_TYPES.includes(t)) {
      throw new NotificationRuleError(`unknown section type "${sections[index].type}"`, { index, allowed: ALLOWED_TYPES });
    }
  });
  const dup = types.find((t, i) => types.indexOf(t) !== i);
  if (dup) throw new NotificationRuleError(`duplicate section type ${dup}`, { type: dup });

  const taskType = String(data.task.type).trim().toUpperCase();
  const rule = TASK_TYPE_SECTIONS[taskType];
  if (rule) {
    const bad = types.filter((t) => !rule.types.includes(t));
    if (bad.length || types.length < rule.min || types.length > rule.max) {
      throw new NotificationRuleError(`${taskType} review needs ${rule.min === rule.max ? `exactly ${rule.min}` : `${rule.min}–${rule.max}`} section(s) of ${rule.types.join('/')}`, {
        taskType,
        sections: types,
        allowed: rule.types,
      });
    }
  }

  let statuses;
  if (statusRequired) {
    statuses = sections.map((s) => s.status.trim().toUpperCase());
    statuses.forEach((st, index) => {
      if (!SECTION_STATUSES.includes(st)) {
        throw new NotificationRuleError(`unknown section status "${sections[index].status}"`, { index, allowed: SECTION_STATUSES });
      }
    });
  }

  // Every URL goes through the same validation, including per-section ones.
  for (const s of sections) if (isText(s.actionUrl)) assertActionUrl(s.actionUrl);

  return sections.map((s, i) => ({
    ...s,
    type: types[i],
    label: isText(s.label) ? s.label.trim() : SECTION_LABELS[types[i]],
    ...(statuses ? { status: statuses[i] } : {}),
  }));
}

/** Default review link: Task Detail (Studio has no separate /tasks/<id>/review page). */
export const reviewPath = (taskId) => taskPath(taskId);

/**
 * Review buttons for 2 sections that each have their own URL → "Review <label>" per section;
 * otherwise one "Review Task" button → data.actionUrl, else the default review link.
 */
export function reviewButtons(sections, data, appBaseUrl) {
  if (sections.length === 2 && sections.every((s) => isText(s.actionUrl))) {
    return sections.map((s) => ({ label: `Review ${s.label}`, uri: s.actionUrl }));
  }
  return [{ label: 'Review Task', uri: resolveActionUrl({ actionUrl: data.actionUrl, appBaseUrl, path: reviewPath(data.task.id) }) }];
}

/**
 * Review Request and Review Resubmitted with a usable data.reviewLink (LINE-07/07B): the
 * orange-outline "Open Review Link" above the solid orange "View Task". No usable link → null,
 * and the card keeps its own button(s).
 */
export function reviewLinkButtons(data, appBaseUrl) {
  const reviewLink = externalBrowserUrl(data.reviewLink);
  if (!reviewLink) return null;
  return [
    { label: 'Open Review Link', uri: reviewLink, outline: true },
    { label: 'View Task', uri: resolveTaskActionUrl({ actionUrl: data.actionUrl, appBaseUrl, taskId: data.task.id }) },
  ];
}
