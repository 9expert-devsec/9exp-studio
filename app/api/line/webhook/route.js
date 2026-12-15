// LINE webhook (round LINE-01). proxy.js skips this path (LINE has no Studio session), so
// the x-line-signature check is the only gate. The signature covers the exact bytes LINE
// sent: the body is read raw and verified BEFORE it is parsed.
// For now each event is only logged, masked: no replies, no user capture.

import { verifySignature } from "@/lib/line/client";
import { lineConfig } from "@/lib/line/config";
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
  const { channelSecret, testGroupId } = lineConfig();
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
  for (const event of Array.isArray(payload?.events) ? payload.events : []) logEvent(event, testGroupId);
  return Response.json({ ok: true });
}
