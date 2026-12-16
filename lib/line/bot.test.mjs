// Group bot (LINE-06): when it answers, what it answers, the previous-month window, the card, and
// the webhook wiring. Stubbed fetch, no network, no database.   npm test

import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { beforeEach, mock, test } from 'node:test';
import { decideBotReply, helpMessage, stripMentions } from './bot.js';
import { setLineEnv, takeAfter } from './test-hooks.mjs';

const { sendBotReply } = await import('./botReply.js');
const { buildYoutubeTop10 } = await import('./templates/youtube-top10.js');
const { loadTopPublished, previousBangkokMonth } = await import('../reports/topPublished.js');
const { POST } = await import('../../app/api/line/webhook/route.js');

const GROUP = `C${'0'.repeat(32)}`;
const SECRET = 'test-secret-value';
const ENV = { LINE_CHANNEL_ACCESS_TOKEN: 'test-token-value', LINE_CHANNEL_SECRET: SECRET, LINE_TEST_GROUP_ID: GROUP, LINE_NOTIFICATION_MODE: 'test' };
const CONFIG = { testGroupId: GROUP, notificationMode: 'test' };
const BOT = '@9Expert Studio';

const self = (index = 0) => ({ index, length: BOT.length, type: 'user', isSelf: true });
const base = { replyToken: 'reply-1', source: { type: 'group', groupId: GROUP } };
const textEvent = (text, mentionees, more = {}) => ({ ...base, type: 'message', message: { type: 'text', text, ...(mentionees ? { mention: { mentionees } } : {}) }, ...more });
const tap = (data, more = {}) => ({ ...base, type: 'postback', postback: { data }, ...more });
const decide = (event, config = CONFIG) => decideBotReply(event, config);

const fixture = JSON.parse(readFileSync(new URL('./__fixtures__/bot/YOUTUBE_TOP10.json', import.meta.url), 'utf8'));

let calls;
beforeEach(() => {
  mock.restoreAll();
  calls = [];
  mock.method(globalThis, 'fetch', async (url, init) => {
    calls.push({ path: new URL(url).pathname, body: JSON.parse(init.body) });
    return new Response('{}', { status: 200 });
  });
  for (const level of ['info', 'warn', 'error']) mock.method(console, level, () => {});
  setLineEnv(ENV);
  takeAfter();
});

// ── When it answers ────────────────────────────────────────────────────────

test('answers only when the bot itself is mentioned', () => {
  assert.deepEqual(decide(textEvent(`${BOT} top10`, [self()])), { command: 'top10' });
  assert.equal(decide(textEvent('top10')), null);
  assert.equal(decide(textEvent('@Somebody top10', [{ index: 0, length: 9, type: 'user', isSelf: false }])), null);
  assert.equal(decide(textEvent('@All top10', [{ index: 0, length: 4, type: 'all' }])), null);
});

test('command: any case, extra spaces, the mention anywhere, other people mentioned too', () => {
  for (const typed of ['top10', 'TOP10', '  Top10  ', 'top 10', 'top   10', '\ntop10']) {
    assert.deepEqual(decide(textEvent(`${BOT}${typed}`, [self()])), { command: 'top10' }, JSON.stringify(typed));
  }
  assert.deepEqual(decide(textEvent(`top10 ${BOT}`, [self(6)])), { command: 'top10' });
  assert.deepEqual(decide(textEvent(`${BOT} @A top10`, [self(), { index: BOT.length + 1, length: 2, isSelf: false }])), { command: 'top10' });
  assert.deepEqual(stripMentions(`${BOT} hi`, [self()]), { commandText: '  hi', botMention: BOT });
});

test('mention alone, or an unknown command → help', () => {
  for (const typed of ['', ' ', ' hello', ' top100', ' top10 this year']) {
    assert.deepEqual(decide(textEvent(`${BOT}${typed}`, [self()])), { command: 'help', botMention: BOT }, typed);
  }
});

test('the help button needs no mention; an unknown postback is ignored', () => {
  assert.deepEqual(decide(tap('cmd=top10')), { command: 'top10' });
  for (const data of ['cmd=other', 'cmd=top10&period=this-year', '', undefined]) assert.equal(decide(tap(data)), null);
});

test('mode off, another group, 1:1, other events → no answer', () => {
  const events = [textEvent(`${BOT} top10`, [self()]), textEvent(BOT, [self()]), tap('cmd=top10')];
  for (const event of events) {
    assert.ok(decide(event));
    for (const notificationMode of ['off', 'live']) assert.equal(decide(event, { ...CONFIG, notificationMode }), null);
    assert.equal(decide(event, { ...CONFIG, testGroupId: '' }), null);
    assert.equal(decide({ ...event, source: { type: 'group', groupId: `C${'1'.repeat(32)}` } }), null);
    assert.equal(decide({ ...event, source: { type: 'user', userId: `U${'a'.repeat(32)}` } }), null);
    assert.equal(decide({ ...event, replyToken: undefined }), null);
    assert.equal(decide({ ...event, mode: 'standby' }), null);
  }
  for (const event of [null, { ...base, type: 'unsend' }, { ...base, type: 'message', message: { type: 'sticker' } }]) assert.equal(decide(event), null);
});

// ── Previous month ─────────────────────────────────────────────────────────

test('previous month: Bangkok boundaries, and January → December of last year', () => {
  const month = (now) => {
    const { start, end, from, to, monthLabel } = previousBangkokMonth(new Date(now));
    return [start, end, from.toISOString(), to.toISOString(), monthLabel];
  };
  const november = ['2026-11-01', '2026-11-30', '2026-10-31T17:00:00.000Z', '2026-11-30T17:00:00.000Z', 'November 2026'];
  assert.deepEqual(month('2026-12-16T09:00:00Z'), november);
  assert.deepEqual(month('2026-11-30T17:00:00Z'), november); // 1 Dec 00:00 in Bangkok
  assert.equal(month('2026-11-30T16:59:59Z')[4], 'October 2026'); // still 30 Nov
  assert.deepEqual(month('2027-01-05T03:00:00Z'), ['2026-12-01', '2026-12-31', '2026-11-30T17:00:00.000Z', '2026-12-31T17:00:00.000Z', 'December 2026']);
  assert.equal(month('2028-03-31T03:00:00Z')[1], '2028-02-29');
});

test('query: public videos of that month, most views first, 10 at most', async () => {
  const asked = {};
  const docs = [{ videoId: 'abcdefghijk', title: '', lifetime: { views: 5 }, lifetimeFetchedAt: new Date('2026-12-15T18:00:00Z') }];
  const chain = { sort: (v) => ((asked.sort = v), chain), limit: (v) => ((asked.limit = v), chain), select: () => chain, lean: async () => docs };
  const model = { find: (v) => ((asked.filter = v), chain) };
  const top = await loadTopPublished(new Date('2026-12-16T09:00:00Z'), { model, connect: async () => {} });
  assert.deepEqual(asked.filter, { publishedAt: { $gte: new Date('2026-10-31T17:00:00Z'), $lt: new Date('2026-11-30T17:00:00Z') }, privacyStatus: 'public' });
  assert.equal(asked.sort['lifetime.views'], -1);
  assert.equal(asked.limit, 10);
  assert.equal(top.syncedOn, '2026-12-16'); // the Bangkok day
  assert.deepEqual(top.videos, [{ title: 'abcdefghijk', views: 5, url: 'https://www.youtube.com/watch?v=abcdefghijk' }]);
});

// ── Messages ───────────────────────────────────────────────────────────────

test('help: one line and one button per command', () => {
  const help = helpMessage(BOT);
  assert.equal(help.text, `Commands:\n${BOT} top10 — YouTube Top 10 of last month's videos, by views`);
  assert.deepEqual(help.quickReply.items.map((i) => [i.action.type, i.action.data]), [['postback', 'cmd=top10']]);
  for (const { action } of help.quickReply.items) assert.ok(action.label.length <= 20);
});

test('top10 card = fixture, inside the LINE limits, without quick replies', () => {
  const card = buildYoutubeTop10(fixture.data);
  assert.deepStrictEqual(card, fixture.message);
  assert.ok(Buffer.byteLength(JSON.stringify(card.contents), 'utf8') <= 30_000);
  assert.ok(!JSON.stringify(card).includes('quickReply'));
});

test('top10 card: header, thousands separators, report link, fewer than 10', () => {
  const data = { monthLabel: 'November 2026', start: '2026-11-01', end: '2026-11-30', syncedOn: '2026-12-16', videos: [{ title: 'A', views: 1254300, url: 'https://www.youtube.com/watch?v=abcdefghijk' }] };
  const { contents } = buildYoutubeTop10(data, { appBaseUrl: 'https://studio.example.com' });
  assert.deepEqual(contents.header.contents.map((t) => t.text), ['YouTube Top 10 · November 2026', 'Videos published in November 2026, ranked by views · Synced Wed 16 Dec']);
  const rows = contents.body.contents[0].contents;
  assert.equal(rows.length, 1);
  assert.equal(rows[0].contents[2].contents[0].text, '1,254,300');
  assert.equal(rows[0].action.uri, data.videos[0].url);
  assert.equal(contents.footer.contents[0].action.uri, 'https://studio.example.com/reports?platform=youtube&period=custom&from=2026-11-01&to=2026-11-30&top=published');
  assert.throws(() => buildYoutubeTop10({ ...data, videos: [] }, { appBaseUrl: 'https://studio.example.com' }), /videos/);
});

// ── Sending ────────────────────────────────────────────────────────────────

const replies = () => calls.filter((c) => c.path === '/v2/bot/message/reply').map((c) => c.body);

test('top10 goes out as one reply, never a push; an empty month is a short text', async () => {
  await sendBotReply('reply-1', { command: 'top10' }, { loadTop: async () => fixture.data });
  assert.deepEqual(replies(), [{ replyToken: 'reply-1', messages: [fixture.message] }]);
  calls = [];
  await sendBotReply('reply-2', { command: 'top10' }, { loadTop: async () => ({ monthLabel: 'November 2026', videos: [] }) });
  assert.deepEqual(replies()[0].messages, [{ type: 'text', text: 'No videos were published in November 2026.' }]);
  assert.ok(calls.every((c) => !c.path.endsWith('/push')));
});

test('a database failure is logged, not thrown, and nothing is sent', async () => {
  await sendBotReply('reply-1', { command: 'top10' }, { loadTop: async () => { throw new Error('db down'); } });
  assert.equal(calls.length, 0);
});

test('webhook: a mention is answered after the 200; mode off is silent', async () => {
  const body = JSON.stringify({ events: [textEvent(BOT, [self()]), textEvent('top10')] });
  const signature = createHmac('sha256', SECRET).update(body).digest('base64');
  const post = () => POST(new Request('https://studio.example.com/api/line/webhook', { method: 'POST', body, headers: { 'x-line-signature': signature } }));
  assert.equal((await post()).status, 200);
  assert.equal(calls.length, 0);
  const queued = takeAfter();
  assert.equal(queued.length, 1);
  await queued[0]();
  assert.deepEqual(replies(), [{ replyToken: 'reply-1', messages: [helpMessage(BOT)] }]);

  setLineEnv({ ...ENV, LINE_NOTIFICATION_MODE: 'off' });
  assert.equal((await post()).status, 200);
  assert.equal(takeAfter().length, 0);
});
