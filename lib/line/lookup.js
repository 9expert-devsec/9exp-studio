// Studio account → LINE user, for real mentions. Read the accounts once, then hand the
// returned function to sendLineNotification / buildMention, which need a synchronous lookup.

import 'server-only';
import User from '../../models/User.js';
import dbConnect from '../db.js';

const isId = (v) => /^[a-f0-9]{24}$/i.test(v);

/**
 * @param {unknown[]} userIds the Studio user _ids the event may mention
 * @param {{ model?: object, connect?: () => Promise<unknown> }} [deps] stand-ins for tests
 * @returns {Promise<(memberId: string) => string | null>} null = unbound, inactive, unknown, or not in userIds
 */
export async function loadLineLookup(userIds, { model = User, connect = dbConnect } = {}) {
  const ids = [...new Set((userIds ?? []).map((id) => String(id ?? '').toLowerCase()).filter(isId))];
  const bound = new Map();
  if (ids.length) {
    await connect();
    const users = await model.find({ _id: { $in: ids } }).select('lineUserId isActive').lean();
    for (const u of users) if (u.isActive && u.lineUserId) bound.set(String(u._id), u.lineUserId);
  }
  return (memberId) => bound.get(String(memberId ?? '').toLowerCase()) ?? null;
}
