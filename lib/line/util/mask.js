import { lineConfig } from '../config.js';

const SENSITIVE_KEYS = new Set([
  'authorization',
  'x-api-key',
  'x-line-signature',
  'channelaccesstoken',
  'channelsecret',
  'line_channel_access_token',
  'line_channel_secret',
]);

const REDACTED = '[REDACTED]';

function secrets() {
  const { channelAccessToken, channelSecret } = lineConfig();
  return [channelAccessToken, channelSecret].filter(
    (s) => s && s.length >= 4,
  );
}

function redactString(str) {
  let out = str;
  for (const s of secrets()) {
    if (out.includes(s)) out = out.split(s).join(REDACTED);
  }
  // Bearer tokens that may not match config (e.g. partial strings)
  out = out.replace(/Bearer\s+[A-Za-z0-9+/=._-]+/g, `Bearer ${REDACTED}`);
  // LINE user / group / room IDs (U, C, R + 32 hex) never reach logs in full
  out = out.replace(/[UCR][0-9a-f]{32}/g, (id) => maskId(id));
  const { testGroupId } = lineConfig();
  if (testGroupId) out = out.split(testGroupId).join(maskId(testGroupId));
  return out;
}

/**
 * Deep-copies a value with secrets removed: known secret values are replaced
 * anywhere in strings, and sensitive keys (headers etc.) are blanked out.
 */
export function redact(value, seen = new WeakSet()) {
  if (typeof value === 'string') return redactString(value);
  if (value === null || typeof value !== 'object') return value;
  if (seen.has(value)) return '[Circular]';
  seen.add(value);

  if (value instanceof Error) {
    return { name: value.name, message: redactString(value.message || '') };
  }
  if (Buffer.isBuffer(value)) return `[Buffer ${value.length} bytes]`;
  if (Array.isArray(value)) return value.map((v) => redact(v, seen));
  if (typeof Headers !== 'undefined' && value instanceof Headers) {
    return redact(Object.fromEntries(value.entries()), seen);
  }

  const out = {};
  for (const [k, v] of Object.entries(value)) {
    out[k] = SENSITIVE_KEYS.has(k.toLowerCase()) ? REDACTED : redact(v, seen);
  }
  return out;
}

/** Keep the first 4 and last 4 characters, e.g. C1a2…9f0e */
export function maskId(id) {
  if (!id || typeof id !== 'string') return null;
  if (id.length <= 8) return `${id.slice(0, 2)}…`;
  return `${id.slice(0, 4)}…${id.slice(-4)}`;
}
