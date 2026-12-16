// LINE webhook (round LINE-01). proxy.js skips this path (LINE has no Studio session), so
// the x-line-signature check is the only gate. The signature covers the exact bytes LINE
// sent: the body is read raw and verified BEFORE it is parsed.
// Each event is logged, masked. Round LINE-02: people who write in (or join) the team's
// group are also remembered, so Team Management can bind them to accounts; that work runs
// after the 200, which must not wait for LINE's profile API. Round LINE-06: the group bot
// answers @-mentions and its help buttons (lib/line/bot.js), also right after the 200.

import { after } from "next/server";
import { decideBotReply } from "@/lib/line/bot";
import { sendBotReply } from "@/lib/line/botReply";
import { usersToCapture } from "@/lib/line/capture";
import { verifySignature } from "@/lib/line/client";
import { lineConfig } from "@/lib/line/config";
import { rememberGroupMembers } from "@/lib/line/members";
import { maskId, redact } from "@/lib/line/util/mask";

const fail = (status, error) => Response.json({ ok: false, error }, { status });

function logEvent(event, testGroupId) {
  const source = event?.source ?? {};
  const info = {
    type: event?.type ?? null,
    sourceType: source.type ?? null,
    groupId: maskId(source.groupId),
    isTestGroup: Boolean(testGroupId) && source.groupId === testGroupId,
  };
  console.info("[line] webhook event", JSON.stringify(redact(info)));
}

export async function POST(request) {
  const config = lineConfig();
  const { channelSecret, testGroupId } = config;
  if (!channelSecret) {
    console.warn("[line] webhook received but LINE_CHANNEL_SECRET is not configured");
    return fail(503, "LINE_CHANNEL_SECRET not configured");
  }

  const raw = await request.text();
  if (!verifySignature(raw, request.headers.get("x-line-signature"))) {
    console.warn("[line] webhook rejected: missing or invalid x-line-signature");
    return fail(401, "Invalid signature");
  }

  let payload;
  try {
    payload = JSON.parse(raw);
  } catch {
    console.warn("[line] webhook rejected: body is not valid JSON");
    return fail(400, "Invalid JSON");
  }

  // LINE's "Verify" button sends an empty list.
  const events = Array.isArray(payload?.events) ? payload.events : [];
  for (const event of events) logEvent(event, testGroupId);

  for (const event of events) {
    const decision = decideBotReply(event, config);
    if (decision) after(() => sendBotReply(event.replyToken, decision));
  }

  const seen = [...new Set(events.flatMap((event) => usersToCapture(event, testGroupId)))];
  if (seen.length) after(() => rememberGroupMembers(seen));
  return Response.json({ ok: true });
}
