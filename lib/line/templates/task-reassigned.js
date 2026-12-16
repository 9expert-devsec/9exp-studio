import { NotificationRuleError } from '../errors.js';
import { resolveTaskActionUrl } from '../util/url.js';
import { TASK_REQUIRED, byFootnote, checkDueDate, requireFields, sameName, side, taskActivityMessage } from './task-assigned.js';

/** Same layout as Task Assigned. The task id is reused — reassignment never creates a new task. */
export function buildTaskReassigned(data, { appBaseUrl } = {}) {
  requireFields(data, [...TASK_REQUIRED, 'previousAssignee.name', 'newAssignee.name', 'reassignedBy.name']);
  checkDueDate(data.task);

  const { previousAssignee: prev, newAssignee: next } = data;
  const sameById = prev.id !== undefined && next.id !== undefined && String(prev.id) === String(next.id);
  if (sameById || sameName(prev.name, next.name)) {
    throw new NotificationRuleError('previous and new assignee are the same, no notification');
  }

  const uri = resolveTaskActionUrl({ actionUrl: data.actionUrl, appBaseUrl, taskId: data.task.id });
  const taskName = String(data.task.name).trim();
  const newName = String(next.name).trim();

  return taskActivityMessage({
    title: 'Task Reassigned',
    from: side(prev, { label: 'Previous', tone: 'muted' }),
    to: side(next, { label: 'New Assignee', tone: 'highlight' }),
    footnote: byFootnote('Reassigned by', data.reassignedBy, data.roleLabel),
    task: data.task,
    buttonLabel: 'View Task',
    uri,
    altText: `Task Reassigned: ${taskName} → ${newName}`,
  });
}
