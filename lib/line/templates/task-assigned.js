import { activity } from '../components/activity.js';
import { taskCard } from '../components/task-card.js';
import { flexCard } from '../components/bubble.js';
import { NotificationRuleError } from '../errors.js';
import { formatDate } from '../util/date.js';
import { resolveTaskActionUrl } from '../util/url.js';

// ---------- shared helpers (also used by task-reassigned.js) ----------

const isFilled = (v) => (typeof v === 'string' ? v.trim().length > 0 : typeof v === 'number' && Number.isFinite(v));

function getPath(obj, path) {
  return path.split('.').reduce((o, k) => (o && typeof o === 'object' ? o[k] : undefined), obj);
}

/** Throws 422 listing every missing (or empty) required field path. */
export function requireFields(data, paths) {
  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    throw new NotificationRuleError('"data" must be an object');
  }
  const missing = paths.filter((p) => !isFilled(getPath(data, p)));
  if (missing.length) throw new NotificationRuleError(`missing required fields: ${missing.join(', ')}`, { missing });
}

/** dueDate is optional, but if present it must parse. */
export function checkDueDate(task) {
  const v = task.dueDate;
  if (v === undefined || v === null || v === '') return;
  if (!formatDate(v)) throw new NotificationRuleError('invalid task.dueDate', { dueDate: v });
}

export const sameName = (a, b) => String(a ?? '').trim().toLowerCase() === String(b ?? '').trim().toLowerCase();

/** Person input → activity side ({ name, avatarUrl, label, tone }). */
export const side = (p, { label, tone }) => ({ name: String(p.name).trim(), avatarUrl: p.avatarUrl || null, label, tone });

/** "Reassigned by Gus", or "Reassigned by Gus · Editor" when the task has more than one role. */
export const byFootnote = (text, person, roleLabel) => [`${text} ${String(person.name).trim()}`, roleLabel].filter(Boolean).join(' · ');

/**
 * The shared Task Assigned / Reassigned / Unassigned layout → LINE flex message.
 * from/to are activity sides (see components/activity.js).
 */
export function taskActivityMessage({ title, subtitle, from, to, footnote, reserveLabel, task, buttonLabel, uri, altText }) {
  return flexCard({
    title,
    subtitle,
    body: [
      activity({ from, to, footnote, reserveLabel }),
      taskCard({
        type: task.type,
        versionLabel: task.versionLabel,
        name: String(task.name).trim(),
        projectName: String(task.projectName).trim(),
        dueDate: task.dueDate,
      }),
    ],
    button: { label: buttonLabel, uri },
    altText,
  });
}

// ---------- TASK_ASSIGNED ----------

export const TASK_REQUIRED = ['task.id', 'task.name', 'task.type', 'task.projectName'];

/** `assignee` (one person) or `assignees` ([{ ...person, label }]; 2+ are stacked like reviewers). */
export function buildTaskAssigned(data, { appBaseUrl } = {}) {
  const several = Array.isArray(data?.assignees) && data.assignees.length > 0;
  const named = several ? data.assignees.map((_, i) => `assignees.${i}.name`) : ['assignee.name'];
  requireFields(data, [...TASK_REQUIRED, 'assignedBy.name', ...named]);
  checkDueDate(data.task);

  const people = several ? data.assignees : [data.assignee];
  if (people.length === 1 && isFilled(data.previousAssigneeName) && sameName(data.previousAssigneeName, people[0].name)) {
    throw new NotificationRuleError('assignee unchanged, no notification');
  }

  const uri = resolveTaskActionUrl({ actionUrl: data.actionUrl, appBaseUrl, taskId: data.task.id });
  const taskName = String(data.task.name).trim();
  const to = people.map((p) => side(p, { label: (several && p.label) || 'Assignee', tone: 'highlight' }));

  return taskActivityMessage({
    title: 'Task Assigned',
    from: side(data.assignedBy, { label: 'Assigned by', tone: 'neutral' }),
    to: to.length === 1 ? to[0] : to,
    task: data.task,
    buttonLabel: 'View Task',
    uri,
    altText: `Task Assigned: ${taskName} → ${to.map((p) => p.name).join(', ')}`,
  });
}
