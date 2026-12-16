// Which LINE users a webhook event lets us remember (pure; the writes are in members.js).
// Only the team's group counts: other groups, rooms and 1:1 chats are ignored.

const USER_ID_RE = /^U[0-9a-f]{32}$/;

/** @returns {string[]} the event's LINE user IDs to remember, without duplicates */
export function usersToCapture(event, testGroupId) {
  const source = event?.source;
  if (!testGroupId || source?.type !== 'group' || source.groupId !== testGroupId) return [];
  const joined = event.type === 'memberJoined' && Array.isArray(event.joined?.members) ? event.joined.members.map((m) => m?.userId) : [];
  return [...new Set([source.userId, ...joined])].filter((id) => typeof id === 'string' && USER_ID_RE.test(id));
}
