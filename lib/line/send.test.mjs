// I/O side with a stubbed fetch and an in-memory delivery log: no network, no database.
//   npm test

import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { beforeEach, mock, test } from 'node:test';
import { setLineEnv, takeAfter } from './test-hooks.mjs';

const { pushMessage, replyMessage, verifySignature } = await import('./client.js');
const { sendLineNotification } = await import('./send.js');
const { POST } = await import('../../app/api/line/webhook/route.js');

const TOKEN = 'test-token-value';
const SECRET = 'test-secret-value';
const GROUP = `C${'0'.repeat(32)}`;
const USER = `U${'a'.repeat(32)}`;
const ENV = { LINE_CHANNEL_ACCESS_TOKEN: TOKEN, LINE_CHANNEL_SECRET: SECRET, LINE_TEST_GROUP_ID: GROUP, LINE_NOTIFICATION_MODE: 'test' };

const { data } = JSON.parse(readFileSync(new URL('./__fixtures__/TASK_ASSIGNED.json', import.meta.url), 'utf8'));

/** Stand-in for models/LineDelivery.js: just the calls send.js makes. */
function memoryModel() {
  const rows = new Map();
  return {
    rows,
    init: async () => {},
    async updateOne({ key }, update, { upsert } = {}) {
      if (rows.has(key)) {
        Object.assign(rows.get(key), update.$set);
        return { upsertedCount: 0 };
      }
      if (!upsert) return { upsertedCount: 0 };
      rows.set(key, { ...update.$setOnInsert });
      return { upsertedCount: 1 };
    },
  };
}

let calls;
let logs;
let respond;
let model;
const send = (input = {}) => sendLineNotification({ event: 'TASK_ASSIGNED', data, dedupeKey: 'k1', lookup: () => null, ...input }, { model, connect: async () => {} });

beforeEach(() => {
  mock.restoreAll();
  calls = [];
  logs = [];
  model = memoryModel();
  respond = () => new Response('{}', { status: 200, headers: { 'x-line-request-id': 'req-1' } });
  mock.method(globalThis, 'fetch', async (url, init) => {
    calls.push({ path: new URL(url).pathname, headers: init.headers, body: JSON.parse(init.body) });
    return respond(calls.at(-1));
  });
  for (const level of ['info', 'warn', 'error']) mock.method(console, level, (...args) => logs.push(args.join(' ')));
  setLineEnv(ENV);
});

// ── Guards ─────────────────────────────────────────────────────────────────

test('mode off, unset or unknown → skipped, LINE is never called', async () => {
  for (const mode of ['off', '', 'live']) {
    setLineEnv({ ...ENV, LINE_NOTIFICATION_MODE: mode });
    assert.equal((await send({ dedupeKey: `k-${mode}` })).status, 'skipped');
    assert.equal(model.rows.get(`k-${mode}`).status, 'skipped');
    assert.equal((await pushMessage([])).local, true);
    assert.equal((await replyMessage('token', [])).local, true);
  }
  assert.equal(calls.length, 0);
});

test('missing token or group → refused, LINE is never called', async () => {
  for (const name of ['LINE_CHANNEL_ACCESS_TOKEN', 'LINE_TEST_GROUP_ID']) {
    setLineEnv({ ...ENV, [name]: '' });
    const res = await send({ dedupeKey: name });
    assert.equal(res.status, 'failed');
    assert.match(res.error, new RegExp(name));
  }
  assert.equal(calls.length, 0);
});

// ── Sending ────────────────────────────────────────────────────────────────

test('sent: validate, then ONE push of card + mention to the test group', async () => {
  const res = await send({ lookup: () => USER });
  assert.deepEqual(res, { status: 'sent', httpStatus: 200, requestId: 'req-1', error: null, mentionCount: 1 });
  assert.deepEqual(calls.map((c) => c.path), ['/v2/bot/message/validate/push', '/v2/bot/message/push']);
  const push = calls[1];
  assert.equal(push.body.to, GROUP);
  assert.deepEqual(push.body.messages.map((m) => m.type), ['flex', 'textV2']);
  assert.ok(push.headers['X-Line-Retry-Key']);
  assert.deepEqual(model.rows.get('k1'), { event: 'TASK_ASSIGNED', meta: { taskId: 'task-001' }, ...res });
});

test('the same dedupeKey twice → the second is a duplicate and sends nothing', async () => {
  assert.equal((await send()).status, 'sent');
  const before = calls.length;
  assert.deepEqual(await send(), { status: 'duplicate' });
  assert.equal(calls.length, before);
});

test('two parallel sends with one key push once', async () => {
  const results = await Promise.all([send(), send()]);
  assert.deepEqual(results.map((r) => r.status).sort(), ['duplicate', 'sent']);
  assert.equal(calls.filter((c) => c.path === '/v2/bot/message/push').length, 1);
});

test('bad data, an unknown event or no dedupeKey → invalid, no push', async () => {
  assert.equal((await send({ data: {}, dedupeKey: 'a' })).status, 'invalid');
  assert.equal(model.rows.get('a').status, 'invalid');
  assert.equal((await send({ event: 'NOPE', dedupeKey: 'b' })).status, 'invalid');
  assert.equal((await send({ dedupeKey: '' })).status, 'invalid');
  assert.equal(calls.length, 0);
});

test('a validate error → failed with its HTTP status, no push and no retry', async () => {
  respond = () => Response.json({ message: 'Bad request', details: [{ property: 'messages[0]', message: 'invalid' }] }, { status: 400 });
  const res = await send();
  assert.equal(res.status, 'failed');
  assert.equal(res.httpStatus, 400);
  assert.equal(res.error, 'Bad request — messages[0]: invalid');
  assert.equal(calls.length, 1);
});

test('never throws: network error, delivery log down', async () => {
  respond = () => { throw new Error('socket closed'); };
  assert.equal((await send()).status, 'failed');
  calls.length = 0;
  const down = await sendLineNotification({ event: 'TASK_ASSIGNED', data, dedupeKey: 'k2', lookup: () => null }, { model, connect: async () => { throw new Error('no db'); } });
  assert.equal(down.status, 'failed');
  assert.equal(calls.length, 0);
  assert.equal((await sendLineNotification()).status, 'invalid');
});

test('tokens and raw LINE IDs never reach the log or the row', async () => {
  respond = () => Response.json({ message: `bad ${TOKEN} ${GROUP} ${USER}` }, { status: 400 });
  await send({ lookup: () => USER });
  const text = JSON.stringify([logs, [...model.rows]]);
  assert.ok(logs.length > 0);
  for (const secret of [TOKEN, GROUP, USER]) assert.ok(!text.includes(secret));
});

// ── Signature and webhook ──────────────────────────────────────────────────

const sign = (body) => createHmac('sha256', SECRET).update(body).digest('base64');
const post = (body, signature) => POST(new Request('https://studio.test/api/line/webhook', { method: 'POST', body, headers: signature ? { 'x-line-signature': signature } : {} }));

test('signature: a correct HMAC passes; a changed body or a wrong signature fails', () => {
  const body = '{"events":[],"note":"ไทย"}';
  assert.equal(verifySignature(body, sign(body)), true);
  assert.equal(verifySignature(`${body} `, sign(body)), false);
  assert.equal(verifySignature(body, sign('other')), false);
  assert.equal(verifySignature(body, 'short'), false);
  assert.equal(verifySignature(body, null), false);
});

test('webhook: 503 without a secret, 401, 400, and 200 for events and for "Verify"', async () => {
  const body = JSON.stringify({ events: [{ type: 'message', source: { type: 'group', groupId: GROUP, userId: USER }, message: { text: 'ลับ' } }, null] });
  assert.equal((await post(body)).status, 401);
  assert.equal((await post(body, sign('other'))).status, 401);
  assert.equal((await post('not json', sign('not json'))).status, 400);
  logs.length = 0;
  const ok = await post(body, sign(body));
  assert.equal(ok.status, 200);
  assert.deepEqual(await ok.json(), { ok: true });
  assert.equal(takeAfter().length, 1); // the capture waits until after the response
  assert.match(logs[0], /"isTestGroup":true/);
  for (const raw of [GROUP, USER, 'ลับ']) assert.ok(!logs.join().includes(raw));
  const verify = '{"events":[]}';
  assert.equal((await post(verify, sign(verify))).status, 200);
  assert.equal(takeAfter().length, 0);
  setLineEnv({ ...ENV, LINE_CHANNEL_SECRET: '' });
  assert.equal((await post(body, sign(body))).status, 503);
});
