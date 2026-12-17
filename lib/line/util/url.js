import { NotificationRuleError } from '../errors.js';

const MAX_URL_LENGTH = 1000;
const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1']);

/** Throws NotificationRuleError unless url is https (or http on localhost) and ≤ 1000 chars. */
export function assertActionUrl(url) {
  if (typeof url !== 'string' || url.length === 0 || url.length > MAX_URL_LENGTH) {
    throw new NotificationRuleError('invalid action URL', { reason: `must be a non-empty string of at most ${MAX_URL_LENGTH} characters` });
  }
  let parsed;
  try {
    parsed = new URL(url);
  } catch {
    throw new NotificationRuleError('invalid action URL', { reason: 'not a valid URL' });
  }
  const ok = parsed.protocol === 'https:' || (parsed.protocol === 'http:' && LOCAL_HOSTS.has(parsed.hostname));
  if (!ok) {
    throw new NotificationRuleError('invalid action URL', { reason: 'must use https (http only for localhost/127.0.0.1)' });
  }
  return url;
}

/**
 * data.actionUrl if given, else `${appBaseUrl}${path}` (path starts with "/"); always validated.
 */
export function resolveActionUrl({ actionUrl, appBaseUrl, path }) {
  if (actionUrl !== undefined && actionUrl !== null && actionUrl !== '') return assertActionUrl(actionUrl);
  const base = String(appBaseUrl || '').replace(/\/+$/, '');
  return assertActionUrl(`${base}${path}`);
}

const EXTERNAL_BROWSER = 'openExternalBrowser=1';

/**
 * A link typed by a user → the same link, made to open in the phone's own browser (LINE reads
 * openExternalBrowser=1), or null when a button can't use it: empty, not http(s), or over 1000
 * characters in its final form. Never throws.
 * Characters LINE refuses (Thai, spaces, "[", "|", a lone "%") are percent-encoded: one of them
 * in a button makes LINE reject the whole card.
 */
export function externalBrowserUrl(link) {
  if (typeof link !== 'string' || !URL.canParse(link)) return null;
  const { protocol, href } = new URL(link);
  if (protocol !== 'https:' && protocol !== 'http:') return null;

  const encoded = href.replace(/%(?![0-9a-f]{2})/gi, '%25').replace(/[^\w\-.~:/?#@!$&'()*+,;=%]/gu, encodeURIComponent);
  const [, base, query = '', fragment] = /^([^?#]*)(?:\?([^#]*))?(?:#(.*))?$/.exec(encoded);
  const params = query.split('&').filter(Boolean);
  const search = params.includes(EXTERNAL_BROWSER) ? query : [...params, EXTERNAL_BROWSER].join('&');
  const url = `${base}?${search}${fragment === undefined ? '' : `#${fragment.replaceAll('#', '%23')}`}`;
  return url.length <= MAX_URL_LENGTH && URL.canParse(url) ? url : null;
}

/** Studio Task Detail path (the same link the in-app bell uses, lib/notifications/read.js). */
export const taskPath = (taskId) => `/all-tasks?task=${encodeURIComponent(String(taskId))}`;

/** Task links: default `${appBaseUrl}/all-tasks?task=<id>`. */
export function resolveTaskActionUrl({ actionUrl, appBaseUrl, taskId }) {
  return resolveActionUrl({ actionUrl, appBaseUrl, path: taskPath(taskId) });
}

/** Work plan links: default `${appBaseUrl}/my-workspace`. */
export function resolveWorkPlanActionUrl({ actionUrl, appBaseUrl }) {
  return resolveActionUrl({ actionUrl, appBaseUrl, path: '/my-workspace' });
}
