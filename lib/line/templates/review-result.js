import { colors } from '../tokens.js';
import { taskCard } from '../components/task-card.js';
import { flexCard } from '../components/bubble.js';
import { reviewStatus } from '../components/review-status.js';
import { NotificationRuleError } from '../errors.js';
import { resolveActionUrl, resolveTaskActionUrl } from '../util/url.js';
import { reviewPath, validateReview, versionLabel } from './review-common.js';

const STATUS_WORDS = Object.freeze({
  PASSED: { word: 'Passed', color: colors.success },
  REVISE: { word: 'Revise', color: colors.danger },
});

/**
 * Which result event a set of reviewed sections calls for (pure; for the studio-app hookup).
 * null while any section is PENDING (spec: never send a result before every section is reviewed),
 * or when the input is not a usable sections list.
 */
export function resultEventFor(sections) {
  if (!Array.isArray(sections) || sections.length === 0) return null;
  const statuses = sections.map((s) => String(s?.status ?? '').trim().toUpperCase());
  if (statuses.some((st) => st !== 'PASSED' && st !== 'REVISE')) return null;
  return statuses.includes('REVISE') ? 'REVISION_REQUIRED' : 'REVIEW_APPROVED';
}

function buildResult(eventKey, data, { appBaseUrl } = {}) {
  const sections = validateReview(data, { person: 'assignee', reviewerRequired: false, statusRequired: true });

  const pendingIndex = sections.findIndex((s) => s.status === 'PENDING');
  if (pendingIndex !== -1) {
    throw new NotificationRuleError('review not complete, no result notification', { index: pendingIndex });
  }
  const expected = resultEventFor(sections);
  if (expected !== eventKey) {
    throw new NotificationRuleError(
      expected === 'REVISION_REQUIRED'
        ? 'a section needs revision: use REVISION_REQUIRED, not REVIEW_APPROVED'
        : 'every section passed: use REVIEW_APPROVED, not REVISION_REQUIRED',
      { expectedEvent: expected },
    );
  }

  const approved = eventKey === 'REVIEW_APPROVED';
  const version = versionLabel(data.version);
  const taskName = String(data.task.name).trim();
  const assigneeName = String(data.assignee.name).trim();

  const uri = approved
    ? resolveTaskActionUrl({ actionUrl: data.actionUrl, appBaseUrl, taskId: data.task.id })
    : resolveActionUrl({ actionUrl: data.actionUrl, appBaseUrl, path: reviewPath(data.task.id) });

  const assigneeLine = {
    type: 'text',
    size: 'sm',
    wrap: true,
    maxLines: 2,
    text: `Assignee: ${assigneeName}`,
    contents: [
      { type: 'span', text: 'Assignee: ', color: colors.secondaryText },
      // The assignee must act on a revision → orange; on approval → normal text colour.
      { type: 'span', text: assigneeName, weight: 'bold', color: approved ? colors.text : colors.orange },
    ],
  };

  const revised = sections.filter((s) => s.status === 'REVISE').map((s) => s.label);

  return flexCard({
    title: approved ? 'Review Approved' : 'Revision Required',
    body: [
      taskCard({ type: data.task.type, versionLabel: version, name: taskName, projectName: String(data.task.projectName).trim() }),
      reviewStatus(sections.map((s) => ({ label: s.label, ...STATUS_WORDS[s.status] }))),
      assigneeLine,
    ],
    button: approved ? { label: 'View Task', uri } : { label: 'View Feedback', uri },
    altText: approved
      ? `Review Approved: ${taskName} (${version})`
      : `Revision Required: ${taskName} (${version}) — ${revised.join(', ')}`,
  });
}

/** Spec 8.7: every section PASSED. */
export const buildReviewApproved = (data, ctx) => buildResult('REVIEW_APPROVED', data, ctx);

/** Spec 8.7: at least one section REVISE. */
export const buildRevisionRequired = (data, ctx) => buildResult('REVISION_REQUIRED', data, ctx);
