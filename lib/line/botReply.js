// Group bot answers (round LINE-06): what bot.js decided → one reply message, sent with the
// event's reply token (never a push, so it uses no message quota). Runs after the webhook's 200.
// Best effort: a failure is logged (masked), never thrown, and never retried. A redelivered
// event can't be answered twice: LINE accepts a reply token once.

import 'server-only';
import { loadTopPublished } from '../reports/topPublished.js';
import { helpMessage } from './bot.js';
import { replyMessage } from './client.js';
import { lineConfig } from './config.js';
import { buildYoutubeTop10 } from './templates/youtube-top10.js';
import { redact } from './util/mask.js';

const ANSWERS = {
  help: ({ botMention }) => helpMessage(botMention),
  async top10(_decision, { now, loadTop }) {
    const top = await loadTop(now);
    if (!top.videos.length) return { type: 'text', text: `No videos were published in ${top.monthLabel}.` };
    return buildYoutubeTop10(top, { appBaseUrl: lineConfig().appBaseUrl });
  },
};

/**
 * @param {string} replyToken
 * @param {object} decision from decideBotReply (bot.js), not null
 * @param {{ now?: Date, loadTop?: typeof loadTopPublished }} [deps] stand-ins for tests
 */
export async function sendBotReply(replyToken, decision, { now = new Date(), loadTop = loadTopPublished } = {}) {
  try {
    const message = await ANSWERS[decision.command](decision, { now, loadTop });
    const res = await replyMessage(replyToken, [message]);
    if (res.ok) console.info(`[line] bot reply sent: ${decision.command}`);
    else console.error(`[line] bot reply failed: ${decision.command}: ${redact(String(res.error?.message)).slice(0, 200)}`);
  } catch (err) {
    console.error(`[line] bot reply failed: ${decision.command}: ${redact(String(err?.message ?? 'error')).slice(0, 200)}`);
  }
}
