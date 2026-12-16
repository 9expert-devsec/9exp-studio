// LINE cards sent by the clock (round LINE-05), not by a user's action:
//   runShootNotices    hourly: the shoot card + the in-app "นัดถ่าย…", 24 h before each session
//   runDailyWorkPlan   08:30 Bangkok, Mon–Fri: everyone's plans of the day; no plans, no card
// plan…() shows what a run would do and writes nothing; test…() pushes one card to the group
// and records nothing. Rules: lib/tasks/shootNotice.js. Routes: app/api/cron/*.

import 'server-only';
import { randomUUID } from 'node:crypto';
import ExternalPerson from '../../models/ExternalPerson.js';
import Project from '../../models/Project.js';
import Task from '../../models/Task.js';
import TaskWorkEntry from '../../models/TaskWorkEntry.js';
import { liveFilter } from '../archive/scope.js';
import dbConnect from '../db.js';
import { notifyShoot } from '../notifications/store.js';
import { bkkDayKey } from '../tasks/allTasksFilters.js';
import { allPresenters } from '../tasks/production.js';
import {
  SHOOT_OPEN_STATUSES, dueSessions, isNotified, isWeekday, sessionStart, sessionsInWindow, shootDateLabel, shootDayLabel, windowDays,
} from '../tasks/shootNotice.js';
import { productionStudioPeople, sessionTimeLabel, sessionsFromDetails } from '../tasks/shootSessions.js';
import { statusStage } from '../tasks/types.js';
import { buildMessage } from './build.js';
import { cardTask } from './eventRules.js';
import { loadCardPeople, loadLineLookup } from './lookup.js';
import { buildMention } from './mentions.js';
import { sendLineNotification, sendLineTest } from './send.js';
import { redact } from './util/mask.js';

const idOf = (v) => (v ? String(v) : '');
const UNKNOWN = 'Unknown user';
const logError = (label, err) => console.error(`[line] ${label} failed: ${redact(`${err?.name ?? 'Error'} ${err?.message ?? ''}`).slice(0, 200)}`);

/** What would be sent, without LINE user IDs. */
function preview(event, data, lookup) {
  return { altText: buildMessage(event, data).altText, mentions: buildMention(event, data, { lookup }).targets };
}

// ── Shoot notice ───────────────────────────────────────────────────────────

const SHOOT_FIELDS = 'type status title project details archive shootNotices';

/** Open Production tasks with a session on either day the window touches. */
function loadShootTasks(now) {
  const days = { $in: windowDays(now) };
  return Task.find({
    $and: [{ type: 'production', status: { $in: SHOOT_OPEN_STATUSES } }, liveFilter(), { $or: [{ 'details.shootSessions.date': days }, { 'details.shoot.date': days }] }],
  }).select(SHOOT_FIELDS).lean();
}

/** One session → the card's data, its mention lookup, and the in-app recipients. */
async function shootCard(task, session, now) {
  const recipients = productionStudioPeople(task.details);
  const presenters = allPresenters(task.details);
  const externalIds = presenters.filter((p) => p.kind === 'external').map((p) => p.id);
  const [project, people, lookup, externals] = await Promise.all([
    task.project ? Project.findById(task.project).select('name').lean() : null,
    loadCardPeople(recipients),
    loadLineLookup(recipients),
    externalIds.length ? ExternalPerson.find({ _id: { $in: externalIds } }).select('name').lean() : [],
  ]);
  const person = (id) => people.get(idOf(id)) ?? { id: idOf(id), name: UNKNOWN, avatarUrl: null };
  const externalName = new Map(externals.map((p) => [idOf(p._id), p.name]));
  const locations = (task.details?.locations ?? []).filter(Boolean);

  const data = {
    task: cardTask(task, project?.name),
    dayLabel: shootDayLabel(session.date, bkkDayKey(now)),
    dateLabel: shootDateLabel(session.date),
    timeLabel: sessionTimeLabel(session),
    locations: locations.length ? locations : [session.location].filter(Boolean),
    videographers: (task.details?.videographers ?? []).map(person),
    presenters: presenters.map((p) => (p.kind === 'user' ? person(p.id) : { id: null, name: externalName.get(idOf(p.id)) ?? 'Unknown' })),
  };
  return { data, lookup, recipients: recipients.map((id) => ({ id, name: person(id).name })) };
}

const noticePath = (session) => `shootNotices.${session._id}`;

/**
 * Take this session's notice for the start it has now. One atomic update: it only matches
 * while the task is open, the session still has this date and time, and no run took it yet.
 * timestamps: false — a notice is not an edit of the task.
 * @returns {Promise<string | null>} the claim id, or null (another run has it, or it changed)
 */
async function claimSession(task, session) {
  const claimId = randomUUID();
  const startAt = sessionStart(session);
  const res = await Task.updateOne(
    {
      _id: task._id,
      status: { $in: SHOOT_OPEN_STATUSES },
      ...liveFilter(),
      [`${noticePath(session)}.startAt`]: { $ne: startAt },
      $or: [
        { 'details.shootSessions': { $elemMatch: { date: session.date, startTime: session.startTime } } },
        { 'details.shoot.date': session.date, 'details.shoot.time': session.startTime },
      ],
    },
    { $set: { [noticePath(session)]: { startAt, claimId, claimedAt: new Date() } } },
    { timestamps: false }
  );
  return res.modifiedCount > 0 ? claimId : null;
}

/** Give the notice back so the next hourly run tries again. */
const releaseSession = (task, session, claimId) =>
  Task.updateOne({ _id: task._id, [`${noticePath(session)}.claimId`]: claimId }, { $unset: { [noticePath(session)]: 1 } }, { timestamps: false });

/**
 * Claim → in-app → LINE. In-app goes first because repeating it is harmless (one row per
 * person), so a retry after a LINE failure only adds the card. LINE switched off ("skipped")
 * is not a failure: the claim stays.
 */
async function notifySession(task, session, now) {
  const claimId = await claimSession(task, session);
  if (!claimId) return { status: 'taken', inApp: 0 };
  let inApp = 0;
  let status = 'failed';
  try {
    const { data, lookup } = await shootCard(task, session, now);
    inApp = await notifyShoot(task, session, { locations: data.locations.join(', '), projectName: data.task.projectName });
    // The claim id makes the key new on a retry; the claim itself is what prevents a second card.
    ({ status } = await sendLineNotification({ event: 'SHOOT_NOTICE', data, lookup, dedupeKey: `shoot:${idOf(task._id)}:${session._id}:${claimId}` }));
  } catch (err) {
    logError('shoot notice', err);
  }
  if (status !== 'sent' && status !== 'skipped') {
    await releaseSession(task, session, claimId);
    console.error(`[line] shoot notice ${status}, will retry next hour: task ${idOf(task._id)} session ${session._id}`);
  }
  return { status, inApp };
}

/** The hourly run. */
export async function runShootNotices(now = new Date()) {
  await dbConnect();
  const out = { due: 0, sent: 0, skipped: 0, failed: 0, inApp: 0 };
  for (const task of await loadShootTasks(now)) {
    for (const session of dueSessions(task, now)) {
      out.due += 1;
      try {
        const res = await notifySession(task, session, now);
        out.inApp += res.inApp;
        if (res.status === 'sent' || res.status === 'skipped') out[res.status] += 1;
        else if (res.status !== 'taken') out.failed += 1;
      } catch (err) {
        out.failed += 1; // the other sessions still go on
        logError('shoot notice', err);
      }
    }
  }
  return out;
}

/** Dry run: every session in the window; alreadyNotified ones would not be sent. */
export async function planShootNotices(now = new Date()) {
  await dbConnect();
  const sessions = [];
  for (const task of await loadShootTasks(now)) {
    for (const session of sessionsInWindow(task, now)) {
      const { data, lookup, recipients } = await shootCard(task, session, now);
      sessions.push({
        sessionId: session._id,
        taskId: idOf(task._id),
        task: data.task.name,
        project: data.task.projectName,
        startAt: sessionStart(session).toISOString(),
        date: data.dateLabel,
        time: data.timeLabel,
        dayLabel: data.dayLabel,
        locations: data.locations,
        alreadyNotified: isNotified(task, session),
        inAppRecipients: recipients,
        ...preview('SHOOT_NOTICE', data, lookup),
      });
    }
  }
  return { now: new Date(now).toISOString(), count: sessions.length, sessions };
}

/** Push one session's card now, whatever its date. No marker, no in-app notification. */
export async function testShootNotice(sessionId, now = new Date()) {
  await dbConnect();
  const task = await Task.findOne({ type: 'production', 'details.shootSessions._id': sessionId, ...liveFilter() }).select(SHOOT_FIELDS).lean();
  const session = task && sessionsFromDetails(task.details).find((s) => s._id === sessionId);
  if (!session) return { status: 'not_found', error: 'No shoot session with this id' };
  if (!statusStage(task.type, task.status)) return { status: 'invalid', error: 'This task is cancelled' };
  const { data, lookup } = await shootCard(task, session, now);
  return sendLineTest({ event: 'SHOOT_NOTICE', data, lookup });
}

// ── Daily Work Plan ────────────────────────────────────────────────────────

/** Everyone's plans of one Bangkok day. Left out: Photo (no Work Plan), paused / cancelled and archive tasks. */
async function workPlanData(date) {
  const entries = await TaskWorkEntry.find({ kind: 'plan', date }).lean();
  const [tasks, people] = await Promise.all([
    Task.find({ _id: { $in: entries.map((e) => e.task) }, type: { $ne: 'photo' }, ...liveFilter() }).select('title type status').lean(),
    loadCardPeople(entries.map((e) => e.person)),
  ]);
  const titles = new Map(tasks.filter((t) => statusStage(t.type, t.status)).map((t) => [idOf(t._id), t.title]));
  const plans = entries
    .filter((e) => titles.has(idOf(e.task)))
    .map((e) => ({
      memberId: idOf(e.person),
      memberName: people.get(idOf(e.person))?.name ?? UNKNOWN,
      taskName: titles.get(idOf(e.task)),
      ...(e.mode === 'range' ? { startTime: e.start, endTime: e.end } : { minutes: e.minutes }),
    }))
    .sort((a, b) => a.memberName.localeCompare(b.memberName, 'th'));
  return { date, plans };
}

const nobody = () => null; // this card mentions nobody
const NO_PLANS = { skipped: 'no-plans' };
const WORK_PLAN_DEPS = { connect: dbConnect, load: workPlanData, send: sendLineNotification, test: sendLineTest };

/**
 * The 08:30 run. One card per Bangkok date: sendLineNotification claims the dated key in
 * line_deliveries before it pushes, and never frees it. A day without plans takes no key.
 * @param {object} [deps] stand-ins for tests (the two functions below too)
 */
export async function runDailyWorkPlan(now = new Date(), deps) {
  const d = { ...WORK_PLAN_DEPS, ...deps };
  const date = bkkDayKey(now);
  if (!isWeekday(date)) return { date, status: 'weekend' };
  await d.connect();
  const data = await d.load(date);
  if (!data.plans.length) return { date, ...NO_PLANS };
  const { status } = await d.send({ event: 'DAILY_WORK_PLAN', data, dedupeKey: `daily_work_plan:${date}`, lookup: nobody });
  return { date, status, plans: data.plans.length };
}

export async function planDailyWorkPlan(now = new Date(), deps) {
  const d = { ...WORK_PLAN_DEPS, ...deps };
  await d.connect();
  const date = bkkDayKey(now);
  const data = await d.load(date);
  const base = { now: new Date(now).toISOString(), date, plans: data.plans };
  if (!data.plans.length) return { ...base, wouldSend: false, ...NO_PLANS };
  return { ...base, wouldSend: isWeekday(date), ...preview('DAILY_WORK_PLAN', data, nobody) };
}

/** Push today's card now, on any day of the week. No run record. */
export async function testDailyWorkPlan(now = new Date(), deps) {
  const d = { ...WORK_PLAN_DEPS, ...deps };
  await d.connect();
  const data = await d.load(bkkDayKey(now));
  if (!data.plans.length) return { ...NO_PLANS };
  return d.test({ event: 'DAILY_WORK_PLAN', data, lookup: nobody });
}
