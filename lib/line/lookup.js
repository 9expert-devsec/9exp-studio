// Studio accounts → what a LINE notification needs from the database, one query each:
//   loadLineLookup   who can be mentioned (account → LINE user)
//   loadCardPeople   who is shown on the card (name + photo)

import 'server-only';
import User from '../../models/User.js';
import dbConnect from '../db.js';
import { personFromUser } from './people.js';

const normalId = (id) => String(id ?? '').toLowerCase();
const validIds = (ids) => [...new Set((ids ?? []).map(normalId).filter((id) => /^[a-f0-9]{24}$/.test(id)))];

/**
 * Read the accounts once, then hand the returned function to sendLineNotification /
 * buildMention, which need a synchronous lookup.
 * @param {unknown[]} userIds the Studio user _ids the event may mention
 * @param {{ model?: object, connect?: () => Promise<unknown> }} [deps] stand-ins for tests
 * @returns {Promise<(memberId: string) => string | null>} null = unbound, inactive, unknown, or not in userIds
 */
export async function loadLineLookup(userIds, { model = User, connect = dbConnect } = {}) {
  const ids = validIds(userIds);
  const bound = new Map();
  if (ids.length) {
    await connect();
    const users = await model.find({ _id: { $in: ids } }).select('lineUserId isActive').lean();
    for (const u of users) if (u.isActive && u.lineUserId) bound.set(String(u._id), u.lineUserId);
  }
  return (memberId) => bound.get(normalId(memberId)) ?? null;
}

/**
 * The people of a card. Inactive accounts are included: a card may show someone who left
 * (only mentions skip them). Unknown and invalid ids are simply not in the Map.
 * @param {unknown[]} userIds
 * @param {{ model?: object, connect?: () => Promise<unknown> }} [deps] stand-ins for tests
 * @returns {Promise<Map<string, { id: string, name: string, avatarUrl: string | null }>>}
 */
export async function loadCardPeople(userIds, { model = User, connect = dbConnect } = {}) {
  const ids = validIds(userIds);
  if (!ids.length) return new Map();
  await connect();
  const users = await model.find({ _id: { $in: ids } }).select('name avatar.url').lean();
  return new Map(users.map((u) => [String(u._id), personFromUser(u)]));
}
