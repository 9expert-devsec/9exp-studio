// Real LINE mentions (spec §13). The Flex card never carries a mention: a mention is a
// separate text message v2 ("textV2") pushed together with the card.

const sections = (data) => (Array.isArray(data?.sections) ? data.sections : []);

/**
 * Who is mentioned per event, and the text after the placeholders. Edit wording here only.
 * Events not listed (TASK_UNASSIGNED, DAILY_WORK_PLAN) mention nobody.
 */
export const MENTIONS = Object.freeze({
  TASK_ASSIGNED: { text: 'New task for you', people: (d) => (d.assignees?.length ? d.assignees : [d.assignee]) },
  TASK_REASSIGNED: { text: 'Task reassigned', people: (d) => [d.previousAssignee, d.newAssignee] },
  REVIEW_REQUESTED: { text: 'Review requested', people: (d) => sections(d).map((s) => s?.reviewer) },
  REVIEW_RESUBMITTED: {
    text: 'Review requested again',
    people: (d) => sections(d).filter((s) => s?.status === 'PENDING').map((s) => s?.reviewer),
  },
  REVIEW_APPROVED: { text: 'Review approved', people: (d) => [d.assignee] },
  REVISION_REQUIRED: { text: 'Revision required', people: (d) => [d.assignee] },
  // An outside presenter has no account id, so is never mentioned.
  SHOOT_NOTICE: { text: 'Upcoming shoot', people: (d) => [...(d.videographers ?? []), ...(d.presenters ?? [])] },
});

const nameOf = (p) => String(p?.name ?? '').trim();

/**
 * event + data → { message: textV2 | null, targets: [{ memberId|null, name, bound }], previewText: string|null }.
 * Pure: `lookup` (memberId → lineUserId | null, synchronous) is required; there is no default.
 * Only bound people become {mN}; duplicates (same member, or same LINE user) are mentioned once.
 */
export function buildMention(event, data, { lookup } = {}) {
  if (typeof lookup !== 'function') throw new TypeError('buildMention needs a lookup function (memberId → lineUserId | null)');
  const rule = MENTIONS[event];
  if (!rule || !data || typeof data !== 'object') return { message: null, targets: [], previewText: null };

  const targets = [];
  const seenTargets = new Set();
  const mentioned = []; // { userId, name }
  const seenUsers = new Set();

  for (const person of rule.people(data)) {
    if (!person || typeof person !== 'object' || !nameOf(person)) continue;
    const memberId = typeof person.id === 'string' && person.id ? person.id : null;
    const targetKey = memberId ? `id:${memberId}` : `name:${nameOf(person)}`;
    if (seenTargets.has(targetKey)) continue;
    seenTargets.add(targetKey);

    const userId = memberId ? lookup(memberId) : null;
    targets.push({ memberId, name: nameOf(person), bound: Boolean(userId) });
    if (userId && !seenUsers.has(userId)) {
      seenUsers.add(userId);
      mentioned.push({ userId, name: nameOf(person) });
    }
  }

  if (!mentioned.length) return { message: null, targets, previewText: null };

  const placeholders = mentioned.map((_, i) => `{m${i + 1}}`);
  const substitution = Object.fromEntries(mentioned.map((m, i) => [
    `m${i + 1}`,
    { type: 'mention', mentionee: { type: 'user', userId: m.userId } },
  ]));
  return {
    message: { type: 'textV2', text: `${placeholders.join(' ')} ${rule.text}`, substitution },
    targets,
    previewText: `${mentioned.map((m) => `@${m.name}`).join(' ')} ${rule.text}`,
  };
}

/** Number of people a built mention message mentions (0 when none). */
export const mentionCount = (message) => (message?.substitution ? Object.keys(message.substitution).length : 0);
