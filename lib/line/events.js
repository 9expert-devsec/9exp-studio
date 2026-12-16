// LINE cards from real workflow events. The server actions call these inside after(), beside
// the in-app notification (lib/notifications/store.js). Best effort: nothing here throws, a
// failure is only logged. Which card / who / which key: eventRules.js.

import 'server-only';
import Project from '../../models/Project.js';
import Task from '../../models/Task.js';
import TaskReview from '../../models/TaskReview.js';
import dbConnect from '../db.js';
import { assignmentCards, assignmentData, cardTask, resultCard, reviewData, submissionCard } from './eventRules.js';
import { loadCardPeople, loadLineLookup } from './lookup.js';
import { sendLineNotification } from './send.js';
import { redact } from './util/mask.js';

const DEPS = { Project, Task, TaskReview, connect: dbConnect, loadCardPeople, loadLineLookup, send: sendLineNotification };

async function safe(label, deps, fn) {
  try {
    const d = { ...DEPS, ...deps };
    await d.connect();
    await fn(d);
  } catch (err) {
    console.error(`[line] ${label} failed: ${redact(`${err?.name ?? 'Error'} ${err?.message ?? ''}`).slice(0, 200)}`);
  }
}

async function projectNameOf(d, projectId) {
  if (!projectId) return null;
  return (await d.Project.findById(projectId).select('name').lean())?.name ?? null;
}

/** Everyone on the card(s): `person` (id → card person) and the mention lookup. */
async function loadPeople(d, ids) {
  const [people, lookup] = await Promise.all([d.loadCardPeople(ids), d.loadLineLookup(ids)]);
  // A deleted account still needs a name on the card; it has no photo and no mention.
  return { lookup, person: (id) => people.get(String(id)) ?? { id: String(id ?? ''), name: 'Unknown user', avatarUrl: null } };
}

/**
 * After a task was created / duplicated (before = null) or edited.
 * @param {object | null} before
 * @param {object} after
 * @param {unknown} actorId who saved
 * @param {object} [deps] stand-ins for tests
 */
export function lineAfterTaskSave(before, after, actorId, deps) {
  return safe('task save', deps, async (d) => {
    const cards = assignmentCards(before, after);
    if (!cards.length) return;
    // The project is read again: an edit may have just moved a Post / Article to another one.
    const saved = await d.Task.findById(after._id).select('project').lean();
    if (!saved) return; // deleted meanwhile
    const [projectName, { person, lookup }] = await Promise.all([
      projectNameOf(d, saved.project),
      loadPeople(d, [actorId, ...cards.flatMap((c) => c.people.map((p) => p.id))]),
    ]);
    const task = cardTask(after, projectName);
    for (const card of cards) {
      await d.send({ event: card.event, data: assignmentData(card, { task, actorId, person }), dedupeKey: card.key, lookup });
    }
  });
}

async function sendReview(d, card, task, cycle) {
  const [projectName, { person, lookup }] = await Promise.all([
    projectNameOf(d, task.project),
    loadPeople(d, [cycle.submittedBy, ...cycle.sections.map((s) => s.reviewerId)]),
  ]);
  const data = reviewData(cycle, { task: cardTask(task, projectName), type: task.type, person });
  await d.send({ event: card.event, data, dedupeKey: card.key, lookup });
}

const loadTask = (d, id) => d.Task.findById(id).select('type title project dueAt archive').lean();

/** After a submission: Review Request (cycle 1) or Review Resubmitted. */
export function lineAfterReviewSubmitted(taskId, cycleNo, deps) {
  return safe('review submitted', deps, async (d) => {
    const [task, cycle] = await Promise.all([loadTask(d, taskId), d.TaskReview.findOne({ task: taskId, cycleNo }).lean()]);
    const card = submissionCard(task, cycle);
    if (card) await sendReview(d, card, task, cycle);
  });
}

/** After any verdict: one result card per cycle, once every section is decided. */
export function lineAfterVerdict(cycleId, deps) {
  return safe('review verdict', deps, async (d) => {
    const cycle = await d.TaskReview.findById(cycleId).lean();
    const task = cycle && (await loadTask(d, cycle.task));
    const card = resultCard(task, cycle);
    if (card) await sendReview(d, card, task, cycle);
  });
}
