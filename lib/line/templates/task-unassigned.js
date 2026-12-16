import { colors } from '../tokens.js';
import { NotificationRuleError } from '../errors.js';
import { resolveTaskActionUrl } from '../util/url.js';
import { TASK_REQUIRED, byFootnote, checkDueDate, requireFields, side, taskActivityMessage } from './task-assigned.js';

const hasName = (p) => Boolean(p && typeof p === 'object' && typeof p.name === 'string' && p.name.trim());

/**
 * Spec 8.4: [previous assignee] → [Unassigned], footnote "Unassigned by <name>".
 * No notification when the task had no assignee.
 */
export function buildTaskUnassigned(data, { appBaseUrl } = {}) {
  requireFields(data, [...TASK_REQUIRED, 'unassignedBy.name']);
  checkDueDate(data.task);

  if (!hasName(data.previousAssignee)) {
    throw new NotificationRuleError('task has no assignee, no notification');
  }

  const uri = resolveTaskActionUrl({ actionUrl: data.actionUrl, appBaseUrl, taskId: data.task.id });
  const taskName = String(data.task.name).trim();
  const prevName = String(data.previousAssignee.name).trim();

  return taskActivityMessage({
    title: 'Task Unassigned',
    from: side(data.previousAssignee, { label: 'Previous', tone: 'muted' }),
    to: { name: 'Unassigned', tone: 'muted', avatarText: '–', nameColor: colors.secondaryText },
    reserveLabel: true, // right side has no role label; keep both names on the same level
    footnote: byFootnote('Unassigned by', data.unassignedBy, data.roleLabel),
    task: data.task,
    buttonLabel: 'View Task',
    uri,
    altText: `Task Unassigned: ${taskName} (was ${prevName})`,
  });
}
