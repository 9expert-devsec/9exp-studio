import { lineConfig } from './config.js';
import { getEvent } from './templates/index.js';
import { NotImplementedEventError, UnknownEventError } from './errors.js';

/** Look up an event, throwing 400 (unknown) or 501 (not implemented). */
export function resolveEvent(event) {
  const def = getEvent(event);
  if (!def) throw new UnknownEventError(event);
  if (!def.implemented) throw new NotImplementedEventError(event);
  return def;
}

/** event + data → LINE message object ({ type: "flex", altText, contents }). Pure: no I/O. */
export function buildMessage(event, data, { appBaseUrl = lineConfig().appBaseUrl } = {}) {
  const def = resolveEvent(event);
  return def.build(data, { appBaseUrl });
}
