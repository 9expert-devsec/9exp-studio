// LINE Messaging API client (ported from the sandbox's services/line.service.js).
// Guards: pushMessage has NO `to` argument (the test group from the env only), every push /
// reply needs LINE_NOTIFICATION_MODE=test, messages are validated first, and nothing is ever
// retried automatically. Logs never hold tokens or raw group / user IDs.
// Every call returns { ok, status, data | error, durationMs, requestId, local? };
// local = refused here, LINE was not called.

import 'server-only';
import crypto from 'node:crypto';
import { lineConfig } from './config.js';
import { redact } from './util/mask.js';

const API_BASE = 'https://api.line.me';
const TIMEOUT_MS = 10_000;

const refuse = (status, message) => ({ ok: false, status, error: { message }, durationMs: 0, requestId: null, local: true });
const log = (level, message, meta) => console[level](`[line] ${redact(message)}`, JSON.stringify(redact(meta)));

async function parseBody(res) {
  const text = await res.text();
  if (!text) return null;
  try {
    return JSON.parse(text);
  } catch {
    return { raw: text.slice(0, 500) };
  }
}

/** Shared fetch wrapper. `logPath` replaces `path` in log lines when the path itself holds IDs. */
export async function lineRequest(method, path, { body, headers = {}, logPath = path } = {}) {
  const { channelAccessToken } = lineConfig();
  if (!channelAccessToken) return refuse(503, 'LINE_CHANNEL_ACCESS_TOKEN is not configured');

  const started = performance.now();
  const elapsed = () => Math.round(performance.now() - started);
  let res;
  let parsed;
  try {
    res = await fetch(`${API_BASE}${path}`, {
      method,
      headers: {
        Authorization: `Bearer ${channelAccessToken}`,
        ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
        ...headers,
      },
      body: body !== undefined ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    parsed = await parseBody(res);
  } catch (err) {
    const durationMs = elapsed();
    log('error', `LINE ${method} ${logPath} network error`, { durationMs, error: err.message });
    return { ok: false, status: 0, error: { message: `Network error: ${err.message}` }, durationMs, requestId: null };
  }

  const durationMs = elapsed();
  const requestId = res.headers.get('x-line-request-id');
  log(res.ok ? 'info' : 'warn', `LINE ${method} ${logPath}`, { status: res.status, durationMs, requestId });

  if (res.ok) return { ok: true, status: res.status, data: parsed ?? {}, durationMs, requestId };
  return {
    ok: false,
    status: res.status,
    error: {
      message: parsed?.message || `LINE API returned HTTP ${res.status}`,
      ...(parsed?.details ? { details: parsed.details } : {}),
    },
    durationMs,
    requestId,
  };
}

export function getBotInfo() {
  return lineRequest('GET', '/v2/bot/info');
}

/** HMAC-SHA256(rawBody, channelSecret) base64, compared timing-safely. */
export function verifySignature(rawBody, signature) {
  const { channelSecret } = lineConfig();
  if (!channelSecret || !signature || typeof signature !== 'string') return false;
  const body = Buffer.isBuffer(rawBody) ? rawBody : Buffer.from(rawBody ?? '', 'utf8');
  const expected = Buffer.from(crypto.createHmac('sha256', channelSecret).update(body).digest('base64'), 'utf8');
  const given = Buffer.from(signature, 'utf8');
  if (expected.length !== given.length) return false;
  return crypto.timingSafeEqual(expected, given);
}

/** Profile of a member of the TEST group (group id from the env only). */
export async function getGroupMemberProfile(userId) {
  const { testGroupId } = lineConfig();
  if (!testGroupId) return refuse(503, 'LINE_TEST_GROUP_ID is not configured');
  return lineRequest('GET', `/v2/bot/group/${encodeURIComponent(testGroupId)}/member/${encodeURIComponent(userId)}`, {
    logPath: '/v2/bot/group/{testGroupId}/member/{userId}',
  });
}

/** LINE's own check of a push payload: sends nothing, uses no quota, works in every mode. */
export function validateMessage(messages) {
  return lineRequest('POST', '/v2/bot/message/validate/push', { body: { messages } });
}

/**
 * Push to the configured TEST group only. No `to` argument by design.
 * Validates first; sends X-Line-Retry-Key; never auto-retries.
 */
export async function pushMessage(messages, { retryKey } = {}) {
  const { notificationMode, channelAccessToken, testGroupId } = lineConfig();
  if (notificationMode !== 'test') {
    return refuse(403, `pushMessage refused: LINE_NOTIFICATION_MODE is "${notificationMode}", must be "test"`);
  }
  if (!channelAccessToken) return refuse(503, 'LINE_CHANNEL_ACCESS_TOKEN is not configured');
  if (!testGroupId) return refuse(503, 'LINE_TEST_GROUP_ID is not configured');

  const validation = await validateMessage(messages);
  if (!validation.ok) return validation;

  return lineRequest('POST', '/v2/bot/message/push', {
    body: { to: testGroupId, messages },
    headers: { 'X-Line-Retry-Key': retryKey || crypto.randomUUID() },
  });
}

/**
 * Reply with a webhook event's reply token. Test mode only; validates first; never retries
 * (a reply token is single-use). The reply token never appears in logs (the path only).
 */
export async function replyMessage(replyToken, messages) {
  const { notificationMode, channelAccessToken } = lineConfig();
  if (notificationMode !== 'test') {
    return refuse(403, `replyMessage refused: LINE_NOTIFICATION_MODE is "${notificationMode}", must be "test"`);
  }
  if (!channelAccessToken) return refuse(503, 'LINE_CHANNEL_ACCESS_TOKEN is not configured');
  if (typeof replyToken !== 'string' || !replyToken) return refuse(400, 'replyToken is required');

  const validation = await lineRequest('POST', '/v2/bot/message/validate/reply', { body: { messages } });
  if (!validation.ok) return validation;

  return lineRequest('POST', '/v2/bot/message/reply', { body: { replyToken, messages } });
}
