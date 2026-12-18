// Workflow events → LINE cards: who is on which card, the keys, and what stays silent.
// No network, no database.   npm test

import assert from 'node:assert/strict';
import { beforeEach, mock, test } from 'node:test';
import { buildMessage } from './build.js';
import { assignmentCards, resultCard, submissionCard } from './eventRules.js';
import { buildMention } from './mentions.js';
import { setLineEnv } from './test-hooks.mjs';

const { lineAfterReviewSubmitted, lineAfterTaskSave, lineAfterVerdict } = await import('./events.js');

const id = (n) => String(n).repeat(24);
const [ACTOR, A, B, C, D] = [1, 2, 3, 4, 5].map(id);
const T0 = new Date('2026-12-16T03:00:00Z');
const T1 = new Date('2026-12-16T04:00:00Z');

const make = (type, fields = {}) => ({ _id: id(9), type, title: 'My task', project: id(8), assignee: null, dueAt: null, updatedAt: T0, details: {}, ...fields });
const clip = (assignee, more) => make('clip', { assignee, ...more });
const production = (...videographers) => make('production', { assignee: videographers[0] ?? null, details: { videographers, presenters: [{ kind: 'user', id: D }], presentersSecondary: [{ kind: 'user', id: D }] } });
const photo = (assignee, editor) => make('photo', { assignee, details: { editor } });

/** "EVENT[role]: id/label, …" per card, to compare at a glance. */
const brief = (before, after) => assignmentCards(before, after).map((c) => [c.event, c.role ?? null, ...c.people.map((p) => `${p.id[0]} ${p.label}`)]);

beforeEach(() => {
  mock.restoreAll();
  setLineEnv();
});

// ── Assignment rules ───────────────────────────────────────────────────────

test('single assignee: create, add, swap, remove, unchanged', () => {
  for (const type of ['clip', 'graphic', 'post', 'article']) {
    const t = (assignee) => make(type, { assignee });
    assert.deepEqual(brief(null, t(A)), [['TASK_ASSIGNED', null, '2 Assignee']], type);
    assert.deepEqual(brief(t(null), t(A)), [['TASK_ASSIGNED', null, '2 Assignee']], type);
    assert.deepEqual(brief(t(A), t(B)), [['TASK_REASSIGNED', null, '2 Assignee', '3 Assignee']], type);
    assert.deepEqual(brief(t(A), t(null)), [['TASK_UNASSIGNED', null, '2 Assignee']], type);
    assert.deepEqual(brief(t(A), { ...t(A), title: 'New title', dueAt: T1 }), [], type);
    assert.deepEqual(brief(null, t(null)), [], type);
  }
});

test('Production: videographers only, added together, removed one by one', () => {
  assert.deepEqual(brief(null, production(A, B, C)), [['TASK_ASSIGNED', null, '2 Videographer', '3 Videographer', '4 Videographer']]);
  assert.deepEqual(brief(production(A), production(B, C)), [
    ['TASK_ASSIGNED', null, '3 Videographer', '4 Videographer'],
    ['TASK_UNASSIGNED', 'Videographer', '2 Videographer'],
  ]);
  assert.deepEqual(brief(production(A, B), production(B, A)), []); // only the order
  assert.deepEqual(brief(null, production()), []); // presenters alone
});

test('Photo: Camera Man and Editor are separate slots', () => {
  assert.deepEqual(brief(null, photo(A, B)), [['TASK_ASSIGNED', null, '2 Camera Man', '3 Editor']]);
  assert.deepEqual(brief(photo(A, B), photo(A, C)), [['TASK_REASSIGNED', 'Editor', '3 Editor', '4 Editor']]);
  assert.deepEqual(brief(photo(A, B), photo(A, null)), [['TASK_UNASSIGNED', 'Editor', '3 Editor']]);
});

test('archive → nothing', () => {
  assert.deepEqual(brief(null, clip(A, { archive: true })), []);
  assert.equal(submissionCard(clip(A, { archive: true }), { _id: id(7), cycleNo: 1, status: 'open' }), null);
  assert.equal(resultCard(clip(A, { archive: true }), { _id: id(7), status: 'passed', sections: [{ verdict: 'pass' }] }), null);
});

test('keys: the same for a double submit, new for the next save, distinct within one save', () => {
  const keys = (before, after) => assignmentCards(before, after).map((c) => c.key);
  assert.deepEqual(keys(clip(A), clip(B)), keys(clip(A), clip(B)));
  assert.deepEqual(keys(clip(A), clip(B)), [`task:${id(9)}:reassigned.assignee:${A},${B}:${T0.getTime()}`]);
  assert.notDeepEqual(keys(clip(A), clip(B)), keys(clip(A), clip(B, { updatedAt: T1 })));
  // Ids come as ObjectIds or strings, in any order.
  assert.deepEqual(keys(null, production(A, B)), keys(null, production({ toString: () => B }, A)));
  // The two Photo people swap roles: same two people, two cards.
  assert.equal(new Set(keys(photo(A, B), photo(B, A))).size, 2);
  // Camera Man at creation, then also Editor in the very next save.
  assert.notDeepEqual(keys(null, photo(A, null)), keys(photo(A, null), photo(A, A)));
});

// ── Review rules ───────────────────────────────────────────────────────────

const section = (key, reviewerId, verdict = 'pending', more = {}) => ({ key, reviewerId, verdict, carriedOver: false, ...more });
const cycle = (sections, more = {}) => ({ _id: id(7), task: id(9), cycleNo: 1, status: 'open', submittedBy: ACTOR, sections, ...more });

test('submission: cycle 1 → requested, later → resubmitted, closed or withdrawn → nothing', () => {
  const at = (more) => submissionCard(clip(A), cycle([section('present', B)], more));
  assert.deepEqual(at(), { event: 'REVIEW_REQUESTED', key: `review_request:${id(7)}` });
  assert.equal(at({ cycleNo: 2 }).event, 'REVIEW_RESUBMITTED');
  assert.equal(at({ cycleNo: 3 }).event, 'REVIEW_RESUBMITTED');
  for (const status of ['withdrawn', 'revision', 'passed']) assert.equal(at({ status }), null, status);
});

test('result: only once every section has a verdict; any fail → revision', () => {
  const of = (v1, v2, status = 'open') => resultCard(clip(A), cycle([section('present', B, v1), section('video', C, v2)], { status }));
  assert.equal(of('pass', 'pending'), null);
  assert.equal(of('fail', 'pending'), null);
  assert.deepEqual(of('fail', 'pass', 'revision'), { event: 'REVISION_REQUIRED', key: `review_result:${id(7)}` });
  assert.equal(of('pass', 'pass', 'passed').event, 'REVIEW_APPROVED');
  assert.equal(of('pass', 'fail', 'withdrawn'), null);
});

// ── Loading and sending (stand-ins) ────────────────────────────────────────

const query = (value) => ({ select: () => query(value), lean: async () => value });

/** Runs the real card builder on what would be sent. */
function studio({ task, review = null, projectName = 'Launch' } = {}) {
  const sent = [];
  const names = { [ACTOR]: 'Gus', [A]: 'Ann', [B]: 'Ben', [C]: 'Cat', [D]: 'Presenter Person' };
  return {
    sent,
    connect: async () => {},
    Task: { findById: () => query(task) },
    TaskReview: { findById: () => query(review), findOne: () => query(review) },
    Project: { findById: () => query({ name: projectName }) },
    loadCardPeople: async (ids) => new Map(ids.filter((x) => names[x]).map((x) => [String(x), { id: String(x), name: names[x], avatarUrl: null }])),
    loadLineLookup: async () => (memberId) => `U${memberId.slice(0, 1).repeat(32)}`,
    send: async ({ event, data, dedupeKey, lookup }) => {
      const { altText, contents } = buildMessage(event, data);
      sent.push({ event, altText, json: JSON.stringify(contents), key: dedupeKey, mention: buildMention(event, data, { lookup }).previewText });
    },
  };
}

test('a self-assigned task still sends the card and the mention', async () => {
  const task = clip(ACTOR);
  const s = studio({ task });
  await lineAfterTaskSave(null, task, ACTOR, s);
  assert.deepEqual(s.sent.map((m) => [m.event, m.altText, m.mention]), [['TASK_ASSIGNED', 'Task Assigned: My task → Gus', '@Gus New task for you']]);
  assert.ok(s.sent[0].json.includes('"CLIP"') && s.sent[0].json.includes('Project: Launch') && s.sent[0].json.includes('"Assignee"'));
});

test('Production create: one stacked card, everyone mentioned, no presenter', async () => {
  const task = production(A, B, C);
  const s = studio({ task });
  await lineAfterTaskSave(null, task, ACTOR, s);
  assert.equal(s.sent.length, 1);
  assert.equal(s.sent[0].altText, 'Task Assigned: My task → Ann, Ben, Cat');
  assert.equal(s.sent[0].mention, '@Ann @Ben @Cat New task for you');
  assert.ok(!s.sent[0].json.includes('Presenter Person'));
});

test('Photo: the changed role is named in the footnote; other types keep the plain one', async () => {
  const s = studio({ task: photo(A, C) });
  await lineAfterTaskSave(photo(A, B), photo(A, C), ACTOR, s);
  await lineAfterTaskSave(photo(A, B), photo(null, B), ACTOR, s);
  await lineAfterTaskSave(clip(A), clip(B), ACTOR, s);
  assert.ok(s.sent[0].json.includes('"Reassigned by Gus · Editor"'));
  assert.ok(s.sent[1].json.includes('"Unassigned by Gus · Camera Man"'));
  assert.ok(s.sent[2].json.includes('"Reassigned by Gus"'));
});

test('the project is the saved one; a standalone task says so; a deleted task sends nothing', async () => {
  const post = make('post', { assignee: A });
  const standalone = studio({ task: { project: null } });
  await lineAfterTaskSave(null, post, ACTOR, standalone); // `after` still names the old project
  assert.ok(standalone.sent[0].json.includes('ไม่สังกัดโปรเจกต์'));
  const gone = studio({ task: null });
  await lineAfterTaskSave(null, post, ACTOR, gone);
  assert.equal(gone.sent.length, 0);
});

test('Graphic review: Content + Design on the card, then one result for the submitter', async () => {
  const task = make('graphic', { assignee: A });
  const open = studio({ task, review: cycle([section('content', B), section('design', C)]) });
  await lineAfterReviewSubmitted(task._id, 1, open);
  assert.equal(open.sent[0].altText, 'Review Request: My task (V.01) → Ben, Cat');
  assert.ok(open.sent[0].json.includes('"Content"') && open.sent[0].json.includes('"Design"'));
  assert.ok(open.sent[0].json.includes(`/all-tasks?task=${id(9)}`));

  const half = studio({ task, review: cycle([section('content', B, 'fail'), section('design', C)]) });
  await lineAfterVerdict(id(7), half);
  assert.equal(half.sent.length, 0);

  const done = studio({ task, review: cycle([section('content', B, 'fail'), section('design', C, 'pass')], { status: 'revision' }) });
  await lineAfterVerdict(id(7), done);
  assert.deepEqual(done.sent.map((m) => [m.altText, m.mention]), [['Revision Required: My task (V.01) — Content', '@Gus Revision required']]);
});

test("the submission's own review link is on the request and resubmitted cards, and on no result card", async () => {
  const task = clip(A);
  const uris = (s) => [...s.sent[0].json.matchAll(/"uri":"([^"]+)"/g)].map((m) => m[1]);
  const taskUrl = `https://studio.9expert.app/all-tasks?task=${id(9)}`;
  const review = (verdict, more) => cycle([section('present', B, verdict), section('video', C, verdict)], { link: 'https://a.com/cut?v=2#t=5', ...more });

  const request = studio({ task, review: review('pending') });
  await lineAfterReviewSubmitted(task._id, 1, request);
  assert.deepEqual(uris(request), ['https://a.com/cut?v=2&openExternalBrowser=1#t=5', taskUrl]);

  const again = studio({ task, review: review('pending', { cycleNo: 2, link: 'https://a.com/cut?v=3' }) });
  await lineAfterReviewSubmitted(task._id, 2, again);
  assert.deepEqual(uris(again), ['https://a.com/cut?v=3&openExternalBrowser=1', taskUrl]);

  const result = studio({ task, review: review('pass', { status: 'passed' }) });
  await lineAfterVerdict(id(7), result);
  assert.deepEqual(uris(result), [taskUrl]);
});

test('resubmission: a carried-over pass is shown but its reviewer is not asked again', async () => {
  const review = cycle([section('content', B, 'pass', { carriedOver: true }), section('design', C)], { cycleNo: 2 });
  const s = studio({ task: make('graphic'), review });
  await lineAfterReviewSubmitted(id(9), 2, s);
  assert.equal(s.sent[0].altText, 'Review Resubmitted: My task (V.02) → Cat');
  assert.equal(s.sent[0].mention, '@Cat Review requested again');
  assert.ok(s.sent[0].json.includes('Approved') && s.sent[0].json.includes('Review Design'));
});

test('a deleted account keeps its place on the card, without a name', async () => {
  const task = clip(id(6));
  const s = studio({ task });
  await lineAfterTaskSave(null, task, ACTOR, s);
  assert.equal(s.sent[0].altText, 'Task Assigned: My task → Unknown user');
});

test('a failure is logged, never thrown', async () => {
  const logs = [];
  mock.method(console, 'error', (...a) => logs.push(a.join(' ')));
  const broken = { connect: async () => { throw new Error('db down'); } };
  await lineAfterTaskSave(null, clip(A), ACTOR, broken);
  await lineAfterReviewSubmitted(id(9), 1, broken);
  await lineAfterVerdict(id(7), broken);
  assert.equal(logs.length, 3);
  for (const line of logs) assert.match(line, /^\[line\] .* failed: Error db down$/);
});
