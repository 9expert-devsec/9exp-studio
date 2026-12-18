// Studio workflow → LINE cards: which card, for whom, under which dedupe key (pure, no I/O).
// Loading and sending: events.js.

import { isArchived } from '../archive/scope.js';
import { cycleOutcome, sectionLabel } from '../tasks/reviews.js';
import { STANDALONE_LABEL } from '../tasks/standalone.js';
import { getTaskType } from '../tasks/types.js';
import { resultEventFor } from './templates/review-result.js';

const idOf = (v) => (v ? String(v) : '');

/**
 * The work people of a task, by slot. Presenters are never among them (user's ruling).
 *   Production → every videographer (a list) · Photo → Camera Man + Editor · others → the assignee
 * @returns {{ slot: string, label: string, list?: boolean, ids: string[] }[]}
 */
export function workSlots(task) {
  const one = (slot, label, id) => ({ slot, label, ids: idOf(id) ? [idOf(id)] : [] });
  if (task?.type === 'production') {
    const ids = [...new Set((task.details?.videographers ?? []).map(idOf).filter(Boolean))];
    return [{ slot: 'videographer', label: 'Videographer', list: true, ids }];
  }
  if (task?.type === 'photo') return [one('camera', 'Camera Man', task.assignee), one('editor', 'Editor', task.details?.editor)];
  return [one('assignee', 'Assignee', task?.assignee)];
}

/**
 * The cards ONE save calls for; [] when the work people did not change, or the task is archive.
 * Everyone added shares one TASK_ASSIGNED. The actor is never left out.
 * @param {object | null} before null = a new task (create / duplicate)
 * @param {object} after `updatedAt` of the version that was saved over (edit) or created: the
 *   same for a double submit, different for the next save
 * @returns {{ event: string, key: string, role?: string, people: { id: string, label: string }[] }[]}
 *   people: TASK_ASSIGNED everyone added · TASK_REASSIGNED [previous, new] · TASK_UNASSIGNED [previous]
 */
export function assignmentCards(before, after) {
  if (!after?._id || isArchived(after)) return [];
  const was = new Map(before ? workSlots(before).map((s) => [s.slot, s.ids]) : []);
  const added = [];
  const changed = [];

  for (const { slot, label, list, ids } of workSlots(after)) {
    const old = was.get(slot) ?? [];
    const person = (id) => ({ id, label, slot });
    const joined = ids.filter((id) => !old.includes(id)).map(person);
    const left = old.filter((id) => !ids.includes(id)).map(person);
    // "Assignee" says nothing new on the card; any other role is named in the footnote.
    const role = slot === 'assignee' ? undefined : label;
    if (!list && joined.length && left.length) changed.push({ event: 'TASK_REASSIGNED', role, people: [...left, ...joined] });
    else {
      added.push(...joined);
      changed.push(...left.map((p) => ({ event: 'TASK_UNASSIGNED', role, people: [p] })));
    }
  }

  const stamp = new Date(after.updatedAt ?? Date.now()).getTime();
  return [...(added.length ? [{ event: 'TASK_ASSIGNED', people: added }] : []), ...changed].map(({ people, ...card }) => {
    // The slots are in the key: one save may move the same people in both Photo slots.
    const slots = [...new Set(people.map((p) => p.slot))].sort().join('+');
    const ids = people.map((p) => p.id).sort().join(',');
    const kind = card.event.replace('TASK_', '').toLowerCase();
    return {
      ...card,
      key: `task:${idOf(after._id)}:${kind}.${slots}:${ids}:${stamp}`,
      people: people.map(({ id, label }) => ({ id, label })),
    };
  });
}

/** An assignmentCards() item → the card's data. `person`: id → { id, name, avatarUrl }. */
export function assignmentData({ event, role, people }, { task, actorId, person }) {
  const by = person(actorId);
  const [first, second] = people.map((p) => person(p.id));
  const roleLabel = role ? { roleLabel: role } : {};
  if (event === 'TASK_REASSIGNED') return { task, previousAssignee: first, newAssignee: second, reassignedBy: by, ...roleLabel };
  if (event === 'TASK_UNASSIGNED') return { task, previousAssignee: first, unassignedBy: by, ...roleLabel };
  return { task, assignedBy: by, assignees: people.map((p) => ({ ...person(p.id), label: p.label })) };
}

const STATUS = { pass: 'PASSED', fail: 'REVISE' };
const cycleSections = (cycle) => (cycle?.sections ?? []).map((s) => ({ ...s, status: STATUS[s.verdict] ?? 'PENDING' }));

/** A new submission → { event, key }, or null (archive task, or the cycle is closed / withdrawn). */
export function submissionCard(task, cycle) {
  if (!task || isArchived(task) || cycle?.status !== 'open') return null;
  return { event: cycle.cycleNo >= 2 ? 'REVIEW_RESUBMITTED' : 'REVIEW_REQUESTED', key: `review_request:${idOf(cycle._id)}` };
}

/**
 * A verdict → { event, key } once EVERY section has one, else null. The action has already
 * closed a decided cycle (revision / passed) when this runs, so only "withdrawn" is left out.
 */
export function resultCard(task, cycle) {
  if (!task || isArchived(task) || !cycleOutcome(cycle).decided) return null;
  return { event: resultEventFor(cycleSections(cycle)), key: `review_result:${idOf(cycle._id)}` };
}

/** A cycle → the data of any of the four review cards. `person`: id → { id, name, avatarUrl }. */
export function reviewData(cycle, { task, type, person }) {
  const submitter = person(cycle.submittedBy);
  return {
    task,
    submittedBy: submitter,
    assignee: submitter, // result cards: the one who acts on a revision
    version: cycle.cycleNo,
    reviewLink: cycle.link, // ลิงก์รีวิว: Review Request and Review Resubmitted show it
    sections: cycleSections(cycle).map((s) => ({
      type: s.key.toUpperCase(),
      label: sectionLabel(type, s.key),
      reviewer: person(s.reviewerId),
      status: s.status,
    })),
  };
}

/** A task document → the `task` of every card. */
export function cardTask(task, projectName) {
  return {
    id: idOf(task._id),
    name: task.title,
    type: (getTaskType(task.type)?.label ?? task.type).toUpperCase(),
    projectName: projectName || STANDALONE_LABEL,
    dueDate: task.dueAt ?? null,
  };
}
