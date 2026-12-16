// LINE notifications — the ONE entry point that sends a card. Best effort like
// lib/notifications/store.js: it never throws; a failure is logged and returned as a status.
//
// One `line_deliveries` row per dedupeKey (models/LineDelivery.js) is claimed BEFORE the
// push, so a key is sent at most once, across parallel serverless instances too. The key
// stays used whatever the outcome (skipped and failed included): a deliberate resend needs
// a new key. If the claim can't be written, nothing is sent.
// sendLineTest is the exception: a hand-made test push, with no claim and no row.

import 'server-only';
import LineDelivery from '../../models/LineDelivery.js';
import dbConnect from '../db.js';
import { buildMessage } from './build.js';
import { pushMessage } from './client.js';
import { lineConfig } from './config.js';
import { buildMention, mentionCount } from './mentions.js';
import { redact } from './util/mask.js';

const MAX_ERROR_LENGTH = 300;

/** Short, secret-free error text: the message + up to 3 LINE details. */
function shortError(error) {
  const details = (Array.isArray(error?.details) ? error.details : [])
    .slice(0, 3)
    .map((d) => (d && typeof d === 'object' ? [d.property, d.message].filter(Boolean).join(': ') : String(d)))
    .filter(Boolean)
    .join('; ');
  const text = redact(`${error?.message ?? 'Error'}${details ? ` — ${details}` : ''}`);
  return text.length > MAX_ERROR_LENGTH ? `${text.slice(0, MAX_ERROR_LENGTH - 1)}…` : text;
}

/** Small reference back to the source; never the whole payload. */
function metaOf(data) {
  if (data?.task?.id) return { taskId: String(data.task.id) };
  if (data?.date) return { date: String(data.date).slice(0, 10) };
  return {};
}

/** Insert once per key. true = this call owns the key. */
async function claim(model, key, fields) {
  try {
    const res = await model.updateOne({ key }, { $setOnInsert: fields }, { upsert: true });
    return res.upsertedCount > 0;
  } catch (err) {
    if (err?.code === 11000) return false; // a parallel request claimed it first
    throw err;
  }
}

/** Card + mention, as pushed together. Throws when the data breaks a card rule. */
function compose(event, data, lookup) {
  const card = buildMessage(event, data);
  const mention = buildMention(event, data, { lookup }).message;
  return { messages: mention ? [card, mention] : [card], mentionCount: mentionCount(mention) };
}
// Rule errors carry an HTTP-like status (errors.js); anything else is a bug, not bad data.
const composeFailure = (err) => ({ status: err?.status ? 'invalid' : 'failed', error: shortError(err) });

/** Push, and read the answer as an outcome. */
async function push(messages) {
  const res = await pushMessage(messages);
  const off = res.local && lineConfig().notificationMode !== 'test';
  return {
    status: res.ok ? 'sent' : off ? 'skipped' : 'failed',
    httpStatus: res.local ? null : res.status || null, // null = no HTTP answer from LINE
    requestId: res.requestId ?? null,
    error: res.ok ? null : shortError(res.error),
  };
}

/** Push one card now and record nothing, so no later real send is affected. Never throws. */
export async function sendLineTest({ event, data, lookup }) {
  let composed;
  try {
    composed = compose(event, data, lookup);
  } catch (err) {
    return composeFailure(err);
  }
  try {
    return { ...(await push(composed.messages)), mentionCount: composed.mentionCount };
  } catch (err) {
    return { status: 'failed', error: shortError(err) };
  }
}

/**
 * Build the card (+ mention), dedupe on `dedupeKey`, push both in one call, record the outcome.
 * @param {{ event: string, data: object, dedupeKey: string, lookup: (memberId: string) => string | null }} input
 * @param {{ model?: object, connect?: () => Promise<unknown> }} [deps] stand-ins for tests
 * @returns {Promise<{ status: 'sent'|'failed'|'skipped'|'invalid'|'duplicate', httpStatus?: number|null, requestId?: string|null, error?: string|null, mentionCount?: number }>}
 */
export async function sendLineNotification({ event, data, dedupeKey, lookup } = {}, { model = LineDelivery, connect = dbConnect } = {}) {
  const label = redact(String(event)).slice(0, 64);
  const outcome = { status: 'failed', httpStatus: null, requestId: null, error: null, mentionCount: 0 };
  const report = () => {
    if (outcome.error) console[outcome.status === 'skipped' ? 'info' : 'error'](`[line] ${label} ${outcome.status}: ${outcome.error}`);
    return { ...outcome };
  };

  if (typeof dedupeKey !== 'string' || !dedupeKey.trim()) {
    return report(Object.assign(outcome, { status: 'invalid', error: 'dedupeKey is required' }));
  }

  let messages = null;
  try {
    ({ messages, mentionCount: outcome.mentionCount } = compose(event, data, lookup));
  } catch (err) {
    Object.assign(outcome, composeFailure(err));
  }

  try {
    await connect();
    // Wait for the unique index (it settles parallel claims). Mongoose caches a failure for the
    // life of the instance, so one is only logged: the upsert still dedupes on its own.
    await model.init().catch((err) => console.warn(`[line] line_deliveries index check failed: ${shortError(err)}`));
    const claimed = await claim(model, dedupeKey, { event: label, status: 'pending', mentionCount: outcome.mentionCount, meta: metaOf(data) });
    if (!claimed) return { status: 'duplicate' };
  } catch (err) {
    return report(Object.assign(outcome, { status: 'failed', error: `delivery log unavailable, not sent: ${shortError(err)}` }));
  }

  if (messages) {
    try {
      Object.assign(outcome, await push(messages));
    } catch (err) {
      Object.assign(outcome, { status: 'failed', error: shortError(err) });
    }
  }

  try {
    await model.updateOne({ key: dedupeKey }, { $set: outcome });
  } catch (err) {
    console.error(`[line] ${label} ${outcome.status}, but the outcome was not recorded: ${shortError(err)}`);
  }
  return report();
}
