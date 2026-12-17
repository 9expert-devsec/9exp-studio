import { activity } from '../components/activity.js';
import { taskCard } from '../components/task-card.js';
import { flexCard } from '../components/bubble.js';
import { side } from './task-assigned.js';
import { externalBrowserUrl, resolveTaskActionUrl } from '../util/url.js';
import { reviewButtons, validateReview, versionLabel } from './review-common.js';

export { versionLabel };

/**
 * Spec 8.5 Review Request ("Review Activity"). ONE message per submission, never one per reviewer.
 * With a usable data.reviewLink (LINE-07): "Open Review Link" above "View Task"; else the plain button(s).
 */
export function buildReviewRequest(data, { appBaseUrl } = {}) {
  const sections = validateReview(data, { person: 'submittedBy' });
  const reviewLink = externalBrowserUrl(data.reviewLink);
  const buttons = reviewLink
    ? [
        { label: 'Open Review Link', uri: reviewLink },
        { label: 'View Task', uri: resolveTaskActionUrl({ actionUrl: data.actionUrl, appBaseUrl, taskId: data.task.id }), secondary: true },
      ]
    : reviewButtons(sections, data, appBaseUrl);

  const reviewers = sections.map((s) => side(s.reviewer, { label: s.label, tone: 'highlight' }));
  const version = versionLabel(data.version);
  const taskName = String(data.task.name).trim();

  return flexCard({
    title: 'Review Request',
    body: [
      activity({
        from: side(data.submittedBy, { label: 'Submitted by', tone: 'neutral' }),
        to: reviewers.length === 1 ? reviewers[0] : reviewers,
      }),
      taskCard({
        type: data.task.type,
        versionLabel: version,
        name: taskName,
        projectName: String(data.task.projectName).trim(),
        // no dueDate: spec 8.5 doesn't list it
      }),
    ],
    buttons,
    altText: `Review Request: ${taskName} (${version}) → ${reviewers.map((r) => r.name).join(', ')}`,
  });
}
