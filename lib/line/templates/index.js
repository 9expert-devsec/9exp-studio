import { buildDailyWorkPlan } from './daily-work-plan.js';
import { buildTaskAssigned } from './task-assigned.js';
import { buildTaskReassigned } from './task-reassigned.js';
import { buildTaskUnassigned } from './task-unassigned.js';
import { buildReviewRequest } from './review-request.js';
import { buildReviewResubmitted } from './review-resubmitted.js';
import { buildShootNotice } from './shoot-notice.js';
import { buildReviewApproved, buildRevisionRequired } from './review-result.js';

/** Event registry: the 8 event keys and titles from spec section 6, and Studio's own. */
const EVENTS = [
  // Main events
  { key: 'DAILY_WORK_PLAN', title: 'Daily Work Plan', build: buildDailyWorkPlan },
  { key: 'TASK_ASSIGNED', title: 'Task Assigned', build: buildTaskAssigned },
  { key: 'TASK_REASSIGNED', title: 'Task Reassigned', build: buildTaskReassigned },
  { key: 'REVIEW_REQUESTED', title: 'Review Request', build: buildReviewRequest },
  // Additional events
  { key: 'TASK_UNASSIGNED', title: 'Task Unassigned', build: buildTaskUnassigned },
  { key: 'REVIEW_RESUBMITTED', title: 'Review Resubmitted', build: buildReviewResubmitted },
  { key: 'REVIEW_APPROVED', title: 'Review Approved', build: buildReviewApproved },
  { key: 'REVISION_REQUIRED', title: 'Revision Required', build: buildRevisionRequired },
  // Studio (LINE-05)
  { key: 'SHOOT_NOTICE', title: 'Shoot Notice', build: buildShootNotice },
];

const freeze = (e) => Object.freeze({ ...e, implemented: typeof e.build === 'function' });
const byKey = new Map(EVENTS.map((e) => [e.key, freeze(e)]));
const summary = ({ key, title, implemented }) => ({ key, title, implemented });

export function getEvent(key) {
  return typeof key === 'string' ? byKey.get(key) : undefined;
}

/** Every notification event. */
export function listEvents() {
  return [...byKey.values()].map(summary);
}
