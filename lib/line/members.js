// The ONE writer of line_group_members (models/LineGroupMember.js): remembers the LINE
// users seen in the team's group. Runs after the webhook has answered. Best effort: a
// failure is logged (masked), never thrown.

import 'server-only';
import LineGroupMember from '../../models/LineGroupMember.js';
import dbConnect from '../db.js';
import { getGroupMemberProfile } from './client.js';
import { redact } from './util/mask.js';

const NAME_MAX = 100;
const PROFILE_RETRY_MS = 7 * 86_400_000;

const logFailure = (err) => console.error(`[line] group member capture failed: ${redact(String(err?.message ?? 'error')).slice(0, 200)}`);

async function remember(lineUserId, model) {
  const now = new Date();
  const row = await model
    .findOneAndUpdate({ lineUserId }, { $setOnInsert: { firstSeenAt: now }, $set: { lastSeenAt: now } }, { upsert: true, returnDocument: 'after' })
    .lean();
  if (row.displayName || (row.profileFetchedAt && now - row.profileFetchedAt < PROFILE_RETRY_MS)) return;

  const res = await getGroupMemberProfile(lineUserId); // logs its own failures, never throws
  const name = res.ok && typeof res.data?.displayName === 'string' ? res.data.displayName.trim().slice(0, NAME_MAX) : '';
  await model.updateOne({ lineUserId }, { $set: { profileFetchedAt: new Date(), ...(name ? { displayName: name } : {}) } });
}

/**
 * @param {string[]} lineUserIds from usersToCapture (capture.js)
 * @param {{ model?: object, connect?: () => Promise<unknown> }} [deps] stand-ins for tests
 */
export async function rememberGroupMembers(lineUserIds, { model = LineGroupMember, connect = dbConnect } = {}) {
  try {
    await connect();
  } catch (err) {
    logFailure(err);
    return;
  }
  for (const id of lineUserIds) {
    try {
      await remember(id, model);
    } catch (err) {
      logFailure(err); // the others still go on
    }
  }
}
