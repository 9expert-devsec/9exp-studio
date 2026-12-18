import { colors } from '../tokens.js';
import { activity } from '../components/activity.js';
import { taskCard } from '../components/task-card.js';
import { flexCard } from '../components/bubble.js';
import { reviewStatus } from '../components/review-status.js';
import { NotificationRuleError } from '../errors.js';
import { resolveActionUrl } from '../util/url.js';
import { side } from './task-assigned.js';
import { SECTION_LABELS, isText, reviewButtons, reviewLinkButtons, reviewPath, validateReview, versionLabel } from './review-common.js';

// PENDING = sent for re-review; PASSED = already approved, not re-checked.
const STATUS_WORDS = Object.freeze({
  PASSED: { word: 'Approved', color: colors.success },
  PENDING: { word: 'Re-review', color: colors.orange },
});

/**
 * Spec 8.6 Review Resubmitted. Notifies only the reviewers who must re-check (PENDING sections).
 * With a usable data.reviewLink (LINE-07B): the same two buttons as Review Request; else the plain button(s).
 */
export function buildReviewResubmitted(data, { appBaseUrl } = {}) {
  const sections = validateReview(data, { person: 'submittedBy', statusRequired: true });

  if (data.version < 2) {
    throw new NotificationRuleError('a resubmission must have version 2 or higher', { version: data.version });
  }
  const revise = sections.findIndex((s) => s.status === 'REVISE');
  if (revise !== -1) {
    throw new NotificationRuleError('REVISE is not allowed on a resubmission; send the revised section as PENDING', { index: revise });
  }
  const pending = sections.filter((s) => s.status === 'PENDING');
  if (pending.length === 0) {
    throw new NotificationRuleError('at least one section must be PENDING (sent for re-review)');
  }

  let buttons = reviewLinkButtons(data, appBaseUrl);
  if (!buttons && pending.length === 1) {
    const [s] = pending;
    buttons = [{
      // DESIGN's default label is the generic "Reviewer"; "Review Reviewer" reads badly, so use spec §14's "Review Task".
      label: s.label === SECTION_LABELS.DESIGN ? 'Review Task' : `Review ${s.label}`,
      uri: resolveActionUrl({
        actionUrl: isText(s.actionUrl) ? s.actionUrl : data.actionUrl,
        appBaseUrl,
        path: reviewPath(data.task.id),
      }),
    }];
  } else if (!buttons) {
    buttons = reviewButtons(pending, data, appBaseUrl);
  }

  const reviewers = pending.map((s) => side(s.reviewer, { label: s.label, tone: 'highlight' }));
  const version = versionLabel(data.version);
  const taskName = String(data.task.name).trim();

  const body = [
    activity({
      from: side(data.submittedBy, { label: 'Submitted by', tone: 'neutral' }),
      to: reviewers.length === 1 ? reviewers[0] : reviewers,
    }),
    taskCard({ type: data.task.type, versionLabel: version, name: taskName, projectName: String(data.task.projectName).trim() }),
  ];
  if (sections.length === 2) {
    body.push(reviewStatus(sections.map((s) => ({ label: s.label, ...STATUS_WORDS[s.status] }))));
  }

  return flexCard({
    title: 'Review Resubmitted',
    body,
    buttons,
    altText: `Review Resubmitted: ${taskName} (${version}) → ${reviewers.map((r) => r.name).join(', ')}`,
  });
}
