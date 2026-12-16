// A Studio account as a person in a LINE card (pure). Every person in a card comes through
// here, so the name, the photo and the mention (by `id`, lookup.js) are the same account's.
// Batch loader: loadCardPeople in lookup.js.

import { lineAvatarUrl } from './avatar-url.js';

/** @param {{ _id: unknown, name: string, avatar?: { url?: string } }} user */
export function personFromUser(user) {
  return { id: String(user._id), name: user.name, avatarUrl: lineAvatarUrl(user.avatar?.url) };
}
