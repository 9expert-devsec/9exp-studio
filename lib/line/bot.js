// Group bot (round LINE-06) — pure rules (no I/O): is this webhook event for the bot, and what
// should it answer? Ported from the sandbox's src/bot. The answer itself is in botReply.js.
//
// The bot answers ONLY in the team's group, ONLY when it is @-mentioned (or when one of its own
// help buttons is tapped: a postback needs no mention), and ONLY with LINE_NOTIFICATION_MODE=test.
// COMMANDS is the one registry: typed text, postbacks, the help lines and the quick-reply buttons
// all come from it, so a new command adds itself (and its answer in botReply.js).

export const COMMANDS = Object.freeze([
  {
    name: 'top10',
    pattern: /^top ?10$/, // after normalize()
    description: "YouTube Top 10 of last month's videos, by views",
    button: 'Top 10 · Last month', // LINE allows 20 characters
  },
]);

const postbackData = (command) => `cmd=${command.name}`;

/** Lower-case, single spaces, trimmed. */
const normalize = (s) => String(s ?? '').toLowerCase().replace(/\s+/g, ' ').trim();

/** The text without any @mention, and the bot's own mention as typed ("@Name"; null = not mentioned). */
export function stripMentions(text, mentionees) {
  const all = Array.isArray(mentionees) ? mentionees : [];
  const spans = all
    .filter((m) => Number.isInteger(m?.index) && Number.isInteger(m?.length) && m.length > 0)
    .sort((a, b) => b.index - a.index); // from the end, so earlier positions stay valid
  let out = String(text ?? '');
  const self = spans.find((m) => m.isSelf === true);
  const botMention = self ? out.slice(self.index, self.index + self.length).trim() : null;
  for (const m of spans) out = `${out.slice(0, m.index)} ${out.slice(m.index + m.length)}`;
  return { commandText: out, botMention };
}

/**
 * What to answer, or null for no answer.
 * @param {object} event a LINE webhook event
 * @param {{ testGroupId: string, notificationMode: string }} config lineConfig()
 * @returns {{ command: string } | { command: 'help', botMention: string } | null}
 */
export function decideBotReply(event, { testGroupId, notificationMode }) {
  if (notificationMode !== 'test' || !event || event.mode === 'standby') return null;
  const source = event.source;
  if (!testGroupId || source?.type !== 'group' || source.groupId !== testGroupId) return null;
  if (typeof event.replyToken !== 'string' || !event.replyToken) return null;

  if (event.type === 'postback') {
    const hit = COMMANDS.find((c) => postbackData(c) === event.postback?.data);
    return hit ? { command: hit.name } : null; // not one of ours: silent
  }
  if (event.type !== 'message' || event.message?.type !== 'text') return null;

  const { commandText, botMention } = stripMentions(event.message.text, event.message.mention?.mentionees);
  if (botMention === null) return null;
  const typed = normalize(commandText);
  const hit = COMMANDS.find((c) => c.pattern.test(typed));
  return hit ? { command: hit.name } : { command: 'help', botMention };
}

/** The command list. The ONLY message with quick-reply buttons; result cards never have them. */
export function helpMessage(botMention) {
  return {
    type: 'text',
    text: ['Commands:', ...COMMANDS.map((c) => `${botMention || '@bot'} ${c.name} — ${c.description}`)].join('\n'),
    quickReply: {
      items: COMMANDS.map((c) => ({
        type: 'action',
        action: { type: 'postback', label: c.button, data: postbackData(c), displayText: c.button },
      })),
    },
  };
}
