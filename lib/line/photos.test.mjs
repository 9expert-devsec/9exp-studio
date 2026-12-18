// Account photos in the cards: the LINE-safe URL, the ring, who sits where.
// No network, no database.   npm test

import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { beforeEach, test } from 'node:test';
import { lineAvatarUrl } from './avatar-url.js';
import { buildMessage } from './build.js';
import { avatar } from './components/avatar.js';
import { buildMention } from './mentions.js';
import { personFromUser } from './people.js';
import { withFromPerson } from './sample.js';
import { setLineEnv } from './test-hooks.mjs';

const { loadCardPeople } = await import('./lookup.js');

const RAW = 'https://res.cloudinary.com/demo/image/upload/v1/9exp-studio/avatars/a.png';
const PHOTO = 'https://res.cloudinary.com/demo/image/upload/c_fill,g_face,w_192,h_192,f_jpg,q_auto/v1/9exp-studio/avatars/a.png';
const ID = '1'.repeat(24);

beforeEach(() => setLineEnv());

// ── URL and person ─────────────────────────────────────────────────────────

test('a Cloudinary photo gets the one fixed JPEG transformation', () => {
  assert.equal(lineAvatarUrl(RAW), PHOTO);
});

test('anything LINE could not show → null', () => {
  const bad = [null, undefined, '', 42, RAW.replace('https:', 'http:'), 'https://example.com/image/upload/a.png', 'https://res.cloudinary.com.evil.test/demo/image/upload/a.png', 'https://res.cloudinary.com/demo/video/upload/a.mp4', `${RAW}?${'x'.repeat(2000)}`];
  for (const url of bad) assert.equal(lineAvatarUrl(url), null, String(url).slice(0, 60));
});

test('personFromUser, with and without a photo', () => {
  assert.deepEqual(personFromUser({ _id: ID, name: 'A', avatar: { url: RAW } }), { id: ID, name: 'A', avatarUrl: PHOTO });
  assert.deepEqual(personFromUser({ _id: ID, name: 'A' }), { id: ID, name: 'A', avatarUrl: null });
});

test('loadCardPeople: one query, inactive accounts included, bad ids left out', async () => {
  let queries = 0;
  const model = {
    find: (q) => {
      queries += 1;
      assert.deepEqual(q, { _id: { $in: [ID] } }); // no isActive filter
      return { select: () => ({ lean: async () => [{ _id: ID, name: 'Left', isActive: false, avatar: { url: RAW } }] }) };
    },
  };
  const people = await loadCardPeople([ID, ID, 'member-001', null], { model, connect: async () => {} });
  assert.equal(queries, 1);
  assert.deepEqual([...people], [[ID, { id: ID, name: 'Left', avatarUrl: PHOTO }]]);
  assert.equal((await loadCardPeople([], { connect: async () => assert.fail('connected') })).size, 0);
});

// ── Ring ───────────────────────────────────────────────────────────────────

test('photo + highlight → an orange ring, at both sizes, without growing the circle', () => {
  for (const size of [44, 32]) {
    const box = avatar({ name: 'A', avatarUrl: PHOTO, tone: 'highlight', size });
    assert.equal(box.borderWidth, '2px');
    assert.equal(box.borderColor, '#EA580C');
    assert.deepEqual([box.width, box.height, box.cornerRadius], [`${size}px`, `${size}px`, `${size / 2}px`]);
    assert.equal(box.contents[0].url, PHOTO);
  }
});

test('photo + neutral / muted → no ring', () => {
  for (const tone of ['neutral', 'muted']) {
    const box = avatar({ name: 'A', avatarUrl: PHOTO, tone });
    assert.ok(!('borderWidth' in box) && !('borderColor' in box), tone);
  }
});

test('no photo → exactly the initials circle of before, highlight included', () => {
  const expected = {
    type: 'box',
    layout: 'vertical',
    width: '44px',
    height: '44px',
    cornerRadius: '22px',
    backgroundColor: '#FFEDD5',
    justifyContent: 'center',
    alignItems: 'center',
    contents: [{ type: 'text', text: 'EA', color: '#EA580C', size: 'md', align: 'center', gravity: 'center' }],
  };
  assert.equal(JSON.stringify(avatar({ name: 'Editor A', avatarUrl: null, tone: 'highlight' })), JSON.stringify(expected));
});

// ── Cards with photos (made by scripts/line-make-photo-fixtures.mjs) ───────

const DIR = new URL('./__fixtures__/studio/', import.meta.url);
const read = (url) => JSON.parse(readFileSync(url, 'utf8'));
const count = (text, part) => text.split(part).length - 1;
const RINGS = { 'TASK_ASSIGNED.photos.json': 1, 'TASK_ASSIGNED.production.json': 2, 'REVIEW_REQUESTED.photos.json': 2, 'REVIEW_REQUESTED.link.json': 2, 'REVIEW_RESUBMITTED.link.json': 1 };

test('every photo fixture is checked', () => assert.deepEqual(readdirSync(DIR).sort(), Object.keys(RINGS).sort()));

for (const [file, rings] of Object.entries(RINGS)) {
  test(`card with photos: ${file}`, () => {
    const { event, data, message } = read(new URL(file, DIR));
    const built = buildMessage(event, data);
    assert.deepStrictEqual(built, message);
    const json = JSON.stringify(built.contents);
    assert.ok(Buffer.byteLength(json, 'utf8') <= 30_000);
    assert.equal(count(json, '"type":"image"'), rings + 1); // + the sender, who has no ring
    // the orange-outline "Open Review Link" (LINE-07B) has an orange border too
    assert.equal(count(json, '"borderColor":"#EA580C"') - count(json, '"label":"Open Review Link"'), rings);
  });
}

// ── --from ─────────────────────────────────────────────────────────────────

const BOSS = { id: ID, name: 'Boss Person', avatarUrl: PHOTO };
const sample = (event) => read(new URL(`./__fixtures__/${event}.json`, import.meta.url)).data;

test('--from fills the "by" seat, is on the card, and is never mentioned', () => {
  const seats = { TASK_ASSIGNED: 'assignedBy', TASK_REASSIGNED: 'reassignedBy', TASK_UNASSIGNED: 'unassignedBy', REVIEW_REQUESTED: 'submittedBy', REVIEW_RESUBMITTED: 'submittedBy' };
  for (const [event, seat] of Object.entries(seats)) {
    const original = sample(event);
    const data = withFromPerson(event, original, BOSS);
    assert.deepEqual(data, { ...original, [seat]: BOSS }, event);
    assert.ok(JSON.stringify(buildMessage(event, data)).includes(BOSS.name), event);
    const { message } = buildMention(event, data, { lookup: (id) => (id === BOSS.id ? `U${'a'.repeat(32)}` : null) });
    assert.equal(message, null, event);
  }
});

test('--from on a card that shows no sender → a clear error', () => {
  for (const event of ['DAILY_WORK_PLAN', 'REVIEW_APPROVED', 'REVISION_REQUIRED']) {
    assert.throws(() => withFromPerson(event, sample(event), BOSS), /shows nobody as the sender/, event);
  }
});
