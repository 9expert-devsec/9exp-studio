// Capturing LINE users, the account → LINE lookup, and the CLI's --mention data.
// No network, no database.   npm test

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { beforeEach, mock, test } from 'node:test';
import { buildMessage } from './build.js';
import { usersToCapture } from './capture.js';
import { buildMention } from './mentions.js';
import { withMentionedPeople } from './sample.js';
import { setLineEnv } from './test-hooks.mjs';

const { loadLineLookup } = await import('./lookup.js');
const { rememberGroupMembers } = await import('./members.js');

const GROUP = `C${'0'.repeat(32)}`;
const A = `U${'a'.repeat(32)}`;
const B = `U${'b'.repeat(32)}`;

beforeEach(() => {
  mock.restoreAll();
  setLineEnv();
});

// ── usersToCapture ─────────────────────────────────────────────────────────

const message = (source) => ({ type: 'message', source });

test('a message in the team group → its sender', () => {
  assert.deepEqual(usersToCapture(message({ type: 'group', groupId: GROUP, userId: A }), GROUP), [A]);
});

test('other groups, rooms, 1:1 chats, bad ids and no configured group → nobody', () => {
  const none = [
    message({ type: 'group', groupId: `C${'1'.repeat(32)}`, userId: A }),
    message({ type: 'room', roomId: GROUP, userId: A }),
    message({ type: 'user', userId: A }),
    message({ type: 'group', groupId: GROUP, userId: 'U123' }),
    message({ type: 'group', groupId: GROUP }),
    message(undefined),
    null,
  ];
  for (const event of none) assert.deepEqual(usersToCapture(event, GROUP), []);
  assert.deepEqual(usersToCapture(message({ type: 'group', groupId: '', userId: A }), ''), []);
});

test('memberJoined → everyone who joined, once, and only in the team group', () => {
  const joined = { members: [{ type: 'user', userId: A }, { type: 'user', userId: B }, { type: 'user', userId: A }, {}] };
  assert.deepEqual(usersToCapture({ type: 'memberJoined', source: { type: 'group', groupId: GROUP }, joined }, GROUP), [A, B]);
  assert.deepEqual(usersToCapture({ type: 'memberJoined', source: { type: 'group', groupId: 'C1' }, joined }, GROUP), []);
});

// ── rememberGroupMembers ───────────────────────────────────────────────────

test('the profile is fetched once; a nameless row is tried again after 7 days', async () => {
  setLineEnv({ LINE_CHANNEL_ACCESS_TOKEN: 'token', LINE_TEST_GROUP_ID: GROUP });
  const logs = [];
  for (const level of ['info', 'warn', 'error']) mock.method(console, level, (...args) => logs.push(args.join(' ')));
  let reply = () => Response.json({ message: 'Not found' }, { status: 404 });
  const fetched = mock.method(globalThis, 'fetch', async () => reply());
  const row = {};
  const model = {
    findOneAndUpdate: (_, u) => ({ lean: async () => ({ ...Object.assign(row, row.firstSeenAt ? {} : u.$setOnInsert, u.$set) }) }),
    updateOne: async (_, u) => Object.assign(row, u.$set),
  };
  const see = () => rememberGroupMembers([A], { model, connect: async () => {} });

  await see(); // the profile call fails
  assert.ok(row.firstSeenAt && row.lastSeenAt && row.profileFetchedAt);
  assert.equal(row.displayName, undefined);
  await see(); // too soon to try again
  assert.equal(fetched.mock.callCount(), 1);

  row.profileFetchedAt = new Date(Date.now() - 8 * 86_400_000);
  reply = () => Response.json({ displayName: ' Somchai ' });
  await see();
  assert.equal(row.displayName, 'Somchai');
  await see(); // has a name
  assert.equal(fetched.mock.callCount(), 2);

  await rememberGroupMembers([A], { model, connect: async () => { throw new Error(`down ${A}`); } }); // never throws
  assert.ok(logs.length > 0 && !logs.join().includes(A) && !logs.join().includes(GROUP));
});

// ── loadLineLookup ─────────────────────────────────────────────────────────

const id = (n) => String(n).repeat(24);

test('bound and active → the LINE user; inactive, unbound, unknown or invalid → null', async () => {
  const users = [
    { _id: id(1), isActive: true, lineUserId: A },
    { _id: id(2), isActive: false, lineUserId: B },
    { _id: id(3), isActive: true },
  ];
  let asked;
  const model = {
    find: (q) => {
      asked = q._id.$in;
      return { select: () => ({ lean: async () => users.filter((u) => asked.includes(u._id)) }) };
    },
  };
  const lookup = await loadLineLookup([id(1), id(2), id(3), id(4), 'member-001', null, id(1)], { model, connect: async () => {} });
  assert.deepEqual(asked, [id(1), id(2), id(3), id(4)]);
  assert.equal(lookup(id(1)), A);
  for (const other of [id(2), id(3), id(4), 'member-001', null, undefined]) assert.equal(lookup(other), null);
});

test('nobody to look up → no database call', async () => {
  const lookup = await loadLineLookup([], { connect: async () => assert.fail('connected') });
  assert.equal(lookup(id(1)), null);
});

// ── --mention ──────────────────────────────────────────────────────────────

const P = { id: id(1), name: 'Person One' };
const Q = { id: id(2), name: 'Person Two' };
const sample = (event) => JSON.parse(readFileSync(new URL(`./__fixtures__/${event}.json`, import.meta.url), 'utf8')).data;
const lineOf = (memberId) => ({ [P.id]: A, [Q.id]: B })[memberId] ?? null;

test('the given people are exactly the ones mentioned, and the card still builds', () => {
  const cases = [
    ['TASK_ASSIGNED', [P]],
    ['TASK_REASSIGNED', [P, Q]],
    ['REVIEW_REQUESTED', [P]],
    ['REVIEW_REQUESTED', [P, Q]],
    ['REVIEW_RESUBMITTED', [P]],
    ['REVIEW_APPROVED', [P]],
    ['REVISION_REQUIRED', [P]],
  ];
  for (const [event, people] of cases) {
    const original = sample(event);
    const data = withMentionedPeople(event, original, people);
    assert.deepEqual(original, sample(event), 'the sample itself is not changed');
    const { targets } = buildMention(event, data, { lookup: lineOf });
    assert.deepEqual(targets.filter((t) => t.bound).map((t) => t.name), people.map((p) => p.name), event);
    for (const p of people) assert.ok(JSON.stringify(buildMessage(event, data)).includes(p.name), event);
  }
});

test('TASK_REASSIGNED: previous, then new assignee', () => {
  const data = withMentionedPeople('TASK_REASSIGNED', sample('TASK_REASSIGNED'), [P, Q]);
  assert.equal(data.previousAssignee.id, P.id);
  assert.equal(data.newAssignee.id, Q.id);
});

test('a wrong number of people, or an event that mentions nobody → a clear error', () => {
  assert.throws(() => withMentionedPeople('TASK_REASSIGNED', sample('TASK_REASSIGNED'), [P]), /takes 2 email/);
  assert.throws(() => withMentionedPeople('TASK_ASSIGNED', sample('TASK_ASSIGNED'), [P, Q]), /takes 1 email/);
  for (const event of ['TASK_UNASSIGNED', 'DAILY_WORK_PLAN']) assert.throws(() => withMentionedPeople(event, sample(event), [P]), /mentions nobody/);
});
