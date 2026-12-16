// Pure card core: parity with the sandbox (the approved design), default links, mentions.
//   npm test

import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { beforeEach, test } from 'node:test';
import { buildMessage } from './build.js';
import { buildMention, mentionCount } from './mentions.js';
import { listEvents } from './templates/index.js';
import { setLineEnv } from './test-hooks.mjs';

const DIR = new URL('./__fixtures__/', import.meta.url);
const fixture = (name) => JSON.parse(readFileSync(new URL(`${name}.json`, DIR), 'utf8'));
const names = readdirSync(DIR).filter((f) => f.endsWith('.json')).map((f) => f.replace(/\.json$/, ''));
const EVENTS = listEvents().map((e) => e.key);

const USER_A = `U${'a'.repeat(32)}`;
const USER_B = `U${'b'.repeat(32)}`;

beforeEach(() => setLineEnv());

// ── Parity ─────────────────────────────────────────────────────────────────

// SHOOT_NOTICE (LINE-05) is Studio's own; the sandbox has the other 8.
test('9 events, each with a fixture', () => {
  assert.equal(EVENTS.length, 9);
  for (const key of EVENTS) assert.ok(names.includes(key), key);
});

for (const name of names) {
  test(`card = fixture: ${name}`, () => {
    const { event, data, message } = fixture(name);
    const built = buildMessage(event, data);
    assert.deepStrictEqual(built, message);
    assert.ok(Buffer.byteLength(JSON.stringify(built.contents), 'utf8') <= 30_000);
    assert.ok(built.altText.length <= 400);
  });
}

test('a long Thai name wraps on the card and the alt text ends with "…"', () => {
  const { message } = fixture('TASK_ASSIGNED.long-thai-name');
  const name = message.contents.body.contents[1].contents[1];
  assert.equal(name.wrap, true);
  assert.equal(name.maxLines, 3);
  assert.ok(message.altText.endsWith('…'));
});

// ── Default links ──────────────────────────────────────────────────────────

const links = (event, base) => {
  const { data } = fixture(event);
  delete data.actionUrl;
  return buildMessage(event, data, base).contents.footer.contents.map((b) => b.action.uri);
};

test('no actionUrl: every task card opens Task Detail, the work plan opens My Workspace', () => {
  for (const event of EVENTS) {
    const path = event === 'DAILY_WORK_PLAN' ? '/my-workspace' : '/all-tasks?task=task-001';
    assert.deepEqual(links(event), [`https://studio.9expert.app${path}`], event);
  }
});

test('LINE_APP_BASE_URL replaces the default base', () => {
  setLineEnv({ LINE_APP_BASE_URL: 'https://preview.example.com/' });
  assert.deepEqual(links('TASK_ASSIGNED'), ['https://preview.example.com/all-tasks?task=task-001']);
  assert.deepEqual(links('DAILY_WORK_PLAN'), ['https://preview.example.com/my-workspace']);
});

// ── Mentions ───────────────────────────────────────────────────────────────

const lookupIn = (map) => (id) => map[id] ?? null;

test('bound people are mentioned in a textV2', () => {
  const { data } = fixture('REVIEW_REQUESTED');
  const { message } = buildMention('REVIEW_REQUESTED', data, { lookup: lookupIn({ 'member-003': USER_A, 'member-004': USER_B }) });
  assert.deepEqual(message, {
    type: 'textV2',
    text: '{m1} {m2} Review requested',
    substitution: {
      m1: { type: 'mention', mentionee: { type: 'user', userId: USER_A } },
      m2: { type: 'mention', mentionee: { type: 'user', userId: USER_B } },
    },
  });
  assert.equal(mentionCount(message), 2);
});

test('nobody bound → no mention message', () => {
  const { message, targets } = buildMention('TASK_ASSIGNED', fixture('TASK_ASSIGNED').data, { lookup: () => null });
  assert.equal(message, null);
  assert.deepEqual(targets, [{ memberId: 'member-001', name: 'Editor A', bound: false }]);
});

test('the same member, or the same LINE user, is mentioned once', () => {
  const { data } = fixture('REVIEW_REQUESTED');
  const sameUser = buildMention('REVIEW_REQUESTED', data, { lookup: () => USER_A });
  assert.equal(mentionCount(sameUser.message), 1);
  data.sections[1].reviewer = { ...data.sections[0].reviewer };
  const sameMember = buildMention('REVIEW_REQUESTED', data, { lookup: () => USER_A });
  assert.equal(sameMember.targets.length, 1);
  assert.equal(mentionCount(sameMember.message), 1);
});

test('a resubmission mentions only the reviewers who must look again', () => {
  const { message } = buildMention('REVIEW_RESUBMITTED', fixture('REVIEW_RESUBMITTED').data, { lookup: lookupIn({ 'member-003': USER_A, 'member-004': USER_B }) });
  assert.equal(mentionCount(message), 1);
  assert.equal(message.substitution.m1.mentionee.userId, USER_B);
});

test('TASK_UNASSIGNED and DAILY_WORK_PLAN mention nobody', () => {
  for (const event of ['TASK_UNASSIGNED', 'DAILY_WORK_PLAN']) {
    assert.equal(buildMention(event, fixture(event).data, { lookup: () => USER_A }).message, null, event);
  }
});

test('the lookup is required', () => {
  assert.throws(() => buildMention('TASK_ASSIGNED', fixture('TASK_ASSIGNED').data), TypeError);
});
