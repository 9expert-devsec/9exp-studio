// Scheduled LINE sends (LINE-05), the pure parts: the 24 h window, the day label, the weekday
// guard, the route parameters, and the two cards. No network, no database.   npm test

import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';
import { textParts } from '../notifications/rules.js';
import { parseCronParams } from '../cronParams.js';
import { dueSessions, isWeekday, sessionStart, sessionsInWindow, shootDateLabel, shootDayLabel, windowDays } from '../tasks/shootNotice.js';
import { buildMessage } from './build.js';
import { buildMention } from './mentions.js';
import { setLineEnv } from './test-hooks.mjs';

beforeEach(() => setLineEnv());

const S1 = 'a'.repeat(24);
const S2 = 'b'.repeat(24);
const session = (_id, date, startTime) => ({ _id, date, startTime, endTime: null });
const task = (sessions, more = {}) => ({ _id: 'c'.repeat(24), type: 'production', status: 'scheduled', details: { shootSessions: sessions }, ...more });
const ids = (t, now) => dueSessions(t, new Date(now)).map((s) => s._id);

// ── Window ─────────────────────────────────────────────────────────────────

// Monday 21 Dec 2026, 09:00 Bangkok = 02:00 UTC
const MON_9 = task([session(S1, '2026-12-21', '09:00')]);

test('window: exactly 24 h is in, 24 h + 1 min is not', () => {
  assert.deepEqual(ids(MON_9, '2026-12-20T02:00:00Z'), [S1]);
  assert.deepEqual(ids(MON_9, '2026-12-20T01:59:00Z'), []);
});

test('window: until the start, not at it or after', () => {
  assert.deepEqual(ids(MON_9, '2026-12-21T01:59:00Z'), [S1]);
  assert.deepEqual(ids(MON_9, '2026-12-21T02:00:00Z'), []);
  assert.deepEqual(ids(MON_9, '2026-12-21T05:00:00Z'), []);
});

test('a notified session is silent, and armed again once its date or time moves', () => {
  const now = '2026-12-20T03:00:00Z';
  const shootNotices = { [S1]: { startAt: sessionStart({ date: '2026-12-21', startTime: '09:00' }), claimId: 'x' } };
  assert.deepEqual(ids({ ...MON_9, shootNotices }, now), []);
  assert.deepEqual(ids(task([session(S1, '2026-12-21', '08:30')], { shootNotices }), now), [S1]); // earlier, same day
  assert.deepEqual(ids(task([session(S1, '2026-12-20', '20:00')], { shootNotices }), now), [S1]); // other day
  assert.deepEqual(ids(task([session(S1, '2026-12-25', '09:00')], { shootNotices }), now), []); // not due yet
  assert.equal(sessionsInWindow({ ...MON_9, shootNotices }, now).length, 1); // a dry run still lists it
});

test('cancelled, finished and archive tasks, and other types, are left out', () => {
  const now = '2026-12-20T03:00:00Z';
  for (const more of [{ status: 'cancelled' }, { status: 'done' }, { archive: true }, { type: 'photo', status: 'not_started' }]) {
    assert.deepEqual(ids({ ...MON_9, ...more }, now), [], JSON.stringify(more));
  }
  for (const status of ['not_started', 'scheduled', 'shot']) assert.deepEqual(ids({ ...MON_9, status }, now), [S1], status);
});

test('a multi-day shoot: each session on its own', () => {
  const two = task([session(S1, '2026-12-21', '09:00'), session(S2, '2026-12-22', '09:00')]);
  assert.deepEqual(ids(two, '2026-12-20T03:00:00Z'), [S1]);
  assert.deepEqual(ids(two, '2026-12-21T02:00:00Z'), [S2]);
});

// ── Labels ─────────────────────────────────────────────────────────────────

test('วันนี้ / พรุ่งนี้ follow the Bangkok date across midnight', () => {
  const label = (now) => shootDayLabel('2026-12-21', windowDays(new Date(now))[0]);
  assert.equal(label('2026-12-20T16:59:00Z'), 'พรุ่งนี้'); // 23:59 on the 20th
  assert.equal(label('2026-12-20T17:00:00Z'), 'วันนี้'); // 00:00 on the 21st
  assert.equal(label('2026-12-21T17:00:00Z'), ''); // the day after
  assert.equal(shootDayLabel('2027-01-01', '2026-12-31'), 'พรุ่งนี้');
});

test('the window query covers both Bangkok days', () => {
  assert.deepEqual(windowDays(new Date('2026-12-20T16:59:00Z')), ['2026-12-20', '2026-12-21']);
  assert.deepEqual(windowDays(new Date('2026-12-20T17:00:00Z')), ['2026-12-21', '2026-12-22']);
});

test('"Mon 21 Dec"', () => {
  assert.equal(shootDateLabel('2026-12-21'), 'Mon 21 Dec');
  assert.equal(shootDateLabel('2027-01-03'), 'Sun 3 Jan');
});

test('in-app text: label, date, time, location, task, project', () => {
  const text = (todayKey) =>
    textParts({ type: 'shoot_tomorrow', title: 'Task A', payload: { date: '2026-12-21', time: '09:00', locations: 'Studio A', projectName: 'Project B' } }, todayKey).map((p) => p.text).join('');
  assert.equal(text('2026-12-20'), 'นัดถ่ายพรุ่งนี้ Mon 21 Dec 09:00 · Studio A — Task A · Project B');
  assert.equal(text('2026-12-21'), 'นัดถ่ายวันนี้ Mon 21 Dec 09:00 · Studio A — Task A · Project B');
  assert.equal(text('2026-12-22'), 'นัดถ่าย Mon 21 Dec 09:00 · Studio A — Task A · Project B');
});

test('weekday guard', () => {
  assert.deepEqual(['2026-12-18', '2026-12-19', '2026-12-20', '2026-12-21'].map(isWeekday), [true, false, false, true]);
});

// ── Route parameters ───────────────────────────────────────────────────────

test('route parameters: none = the real run; anything unclear is refused', () => {
  const clock = new Date('2026-12-16T00:00:00Z');
  const parse = (query) => parseCronParams(`https://x.test/api/cron/shoot-notice${query}`, clock);
  assert.deepEqual(parse(''), { now: clock, dryRun: false, testSend: null });
  assert.deepEqual(parse('?dryRun=1'), { now: clock, dryRun: true, testSend: null });
  assert.deepEqual(parse(`?testSend=${S1}`), { now: clock, dryRun: false, testSend: S1 });
  for (const now of ['2026-12-20T02:00:00Z', '2026-12-20T09:00:00+07:00', '2026-12-20T09:00%2B07:00']) {
    assert.equal(parse(`?dryRun=1&now=${now}`).now.toISOString(), '2026-12-20T02:00:00.000Z', now);
  }
  for (const bad of ['?dryrun=1', '?dryRun=true', '?now=2026-12-20T02:00:00Z', `?testSend=${S1}&now=2026-12-20T02:00:00Z`, '?dryRun=1&now=2026-12-20', '?dryRun=1&now=2026-12-20T09:00', `?dryRun=1&testSend=${S1}`, '?testSend=']) {
    assert.ok(parse(bad).error, bad);
  }
});

// ── Cards ──────────────────────────────────────────────────────────────────

const PHOTO = 'https://res.cloudinary.com/demo/image/upload/a.jpg';
const person = (id) => ({ id, name: `Person ${id}`, avatarUrl: PHOTO });
const shoot = { task: { id: 't', name: 'Task', type: 'PRODUCTION', projectName: 'Project' }, dayLabel: 'วันนี้', dateLabel: 'Mon 21 Dec', timeLabel: '09:00', locations: [], videographers: [], presenters: [] };

test('shoot card: the ring is on the first videographer only', () => {
  const json = JSON.stringify(buildMessage('SHOOT_NOTICE', { ...shoot, videographers: ['1', '2', '3'].map(person) }));
  assert.equal(json.split('"type":"image"').length - 1, 3);
  assert.equal(json.split('"borderColor"').length - 1, 1);
});

test('shoot card: nobody and nowhere yet is still a card', () => {
  const card = buildMessage('SHOOT_NOTICE', shoot);
  assert.equal(card.contents.header.contents[0].text, 'นัดถ่ายวันนี้');
  assert.equal(card.contents.body.contents.length, 2);
});

test('shoot mention: videographers and account presenters, once each; no outside presenter', () => {
  const data = { ...shoot, videographers: [person('1'), person('2')], presenters: [person('2'), person('3'), { id: null, name: 'Guest' }] };
  const { message, targets } = buildMention('SHOOT_NOTICE', data, { lookup: (id) => `U${id}` });
  assert.equal(message.text, '{m1} {m2} {m3} Upcoming shoot');
  assert.deepEqual(targets.map((t) => t.bound), [true, true, true, false]);
});

test('work plan card: hours-only plans come after the timed ones; 24:00 may end a plan', () => {
  const plan = (more) => ({ memberId: '1', memberName: 'A', taskName: 'T', ...more });
  const build = (...plans) => buildMessage('DAILY_WORK_PLAN', { date: '2026-12-16', plans }).contents.body.contents[0].contents[0];
  const times = (group) => group.contents.slice(1).map((row) => row.contents[0].contents[0].text);
  assert.deepEqual(times(build(plan({ minutes: 90 }), plan({ startTime: '22:00', endTime: '24:00' }), plan({ startTime: '09:00', endTime: '10:00' }))), ['09:00 - 10:00', '22:00 - 24:00', '1.5 h']);
  assert.throws(() => build(plan({})), /missing required fields: startTime, endTime/);
  assert.throws(() => build(plan({ startTime: '24:00', endTime: '24:00' })), /24-hour/);
});
