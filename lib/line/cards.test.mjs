// Pure card core: parity with the sandbox (the approved design), default links, mentions.
//   npm test

import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { beforeEach, test } from 'node:test';
import { buildMessage } from './build.js';
import { buildMention, mentionCount } from './mentions.js';
import { listEvents } from './templates/index.js';
import { setLineEnv } from './test-hooks.mjs';
import { externalBrowserUrl } from './util/url.js';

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

// ── Review link (LINE-07) ──────────────────────────────────────────────────

const X = 'openExternalBrowser=1';

test('externalBrowserUrl: the parameter goes into the query, once, before the fragment', () => {
  const cases = {
    'https://a.com/x': `https://a.com/x?${X}`,
    'http://a.com/x': `http://a.com/x?${X}`,
    'https://a.com': `https://a.com/?${X}`,
    'https://a.com/x?': `https://a.com/x?${X}`,
    'https://a.com/x?a=1&b=2': `https://a.com/x?a=1&b=2&${X}`,
    'https://a.com/x#t=10': `https://a.com/x?${X}#t=10`,
    'https://a.com/x?a=1#/p?q=2': `https://a.com/x?a=1&${X}#/p?q=2`,
    [`https://a.com/x?${X}`]: `https://a.com/x?${X}`,
    [`https://a.com/x?${X}&a=1#t`]: `https://a.com/x?${X}&a=1#t`,
    [`https://a.com/x#${X}`]: `https://a.com/x?${X}#${X}`, // in the fragment LINE doesn't see it
  };
  for (const [link, want] of Object.entries(cases)) assert.equal(externalBrowserUrl(link), want, link);
});

test('externalBrowserUrl: what LINE refuses is percent-encoded; what is encoded stays', () => {
  assert.equal(externalBrowserUrl('https://a.com/งาน 1?f[]=a|b&p=100%#ก#ข'), `https://a.com/%E0%B8%87%E0%B8%B2%E0%B8%99%201?f%5B%5D=a%7Cb&p=100%25&${X}#%E0%B8%81%23%E0%B8%82`);
  assert.equal(externalBrowserUrl('https://a.com/a%20b?u=https%3A%2F%2Fb.com'), `https://a.com/a%20b?u=https%3A%2F%2Fb.com&${X}`);
});

test('externalBrowserUrl: no usable link → null', () => {
  for (const bad of [undefined, null, '', '   ', 42, 'drive link', 'www.a.com/x', 'javascript:alert(1)', 'ftp://a.com/x', 'https://']) assert.equal(externalBrowserUrl(bad), null, String(bad));
});

test('externalBrowserUrl: 1000 characters is the limit, counted with the parameter', () => {
  const fits = `https://a.com/${'x'.repeat(1000 - 14 - X.length - 1)}`;
  assert.equal(externalBrowserUrl(fits).length, 1000);
  assert.equal(externalBrowserUrl(`${fits}x`), null);
});

const REVIEW_LINK = 'https://drive.example.com/file?id=7#t=10';

const outline = (label, uri) => ({
  type: 'box',
  layout: 'vertical',
  height: '40px',
  justifyContent: 'center',
  backgroundColor: '#FFFFFF',
  borderColor: '#EA580C',
  borderWidth: '1px',
  cornerRadius: '8px',
  action: { type: 'uri', label, uri },
  contents: [{ type: 'text', text: label, color: '#EA580C', size: 'md', weight: 'bold', align: 'center' }],
});
const LINKED = {
  REVIEW_REQUESTED: ['REVIEW_REQUESTED', 'REVIEW_REQUESTED.graphic', 'studio/REVIEW_REQUESTED.photos'],
  REVIEW_RESUBMITTED: ['REVIEW_RESUBMITTED', 'REVIEW_RESUBMITTED.both-sections', 'REVIEW_RESUBMITTED.graphic-v2'],
};

test('Request and Resubmitted with a link: the outline review link above the solid orange View Task, nothing else changes', () => {
  for (const [event, name] of Object.entries(LINKED).flatMap(([e, list]) => list.map((n) => [e, n]))) {
    const { data, message } = fixture(name);
    const built = buildMessage(event, { ...data, reviewLink: REVIEW_LINK });
    const { footer, ...rest } = built.contents;
    const { footer: plainFooter, ...plainRest } = message.contents;
    assert.deepEqual(rest, plainRest, name);
    assert.equal(built.altText, message.altText, name);
    const button = { type: 'button', height: 'sm' };
    assert.deepEqual(footer, {
      ...plainFooter,
      spacing: 'sm',
      contents: [
        outline('Open Review Link', `https://drive.example.com/file?id=7&${X}#t=10`),
        { ...button, style: 'primary', color: '#EA580C', action: { type: 'uri', label: 'View Task', uri: data.actionUrl } },
      ],
    }, name);
    assert.ok(!JSON.stringify(built).includes('secondary'), `${name}: no gray button`);
  }
});

test('Request and Resubmitted without a usable link: exactly the card of before', () => {
  for (const name of Object.values(LINKED).flat()) {
    const { event, data, message } = fixture(name);
    for (const reviewLink of [undefined, null, '', 'not a url', 'ftp://a.com/x', `https://a.com/${'x'.repeat(1000)}`]) {
      assert.deepStrictEqual(buildMessage(event, { ...data, reviewLink }), message, `${name} ${String(reviewLink).slice(0, 40)}`);
    }
  }
});

test('the review result cards ignore the link', () => {
  for (const event of ['REVIEW_APPROVED', 'REVISION_REQUIRED']) {
    const { data, message } = fixture(event);
    assert.deepStrictEqual(buildMessage(event, { ...data, reviewLink: REVIEW_LINK }), message, event);
  }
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
