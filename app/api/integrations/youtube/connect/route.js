// Start the YouTube OAuth flow (round 65). GET /api/integrations/youtube/connect
// [?replace=1 — the "เชื่อมต่อช่องอื่นแทน" confirm]. Manager / superadmin only
// (session + DB role re-read; anyone else → 404). Sets a short-lived httpOnly
// nonce cookie and sends the browser to Google with a signed `state`
// (lib/integrations/secrets.js) carrying that nonce, the user id and `replace`.

import { NextResponse } from "next/server";
import { consentUrl, oauthClient } from "@/lib/integrations/google";
import { COOKIE_PATH, NONCE_COOKIE, backToSettings, notFoundResponse, redirectUriFor } from "@/lib/integrations/oauthRoute";
import { STATE_TTL_MS, encryptionKey, newNonce, signState } from "@/lib/integrations/secrets";
import { getFullAccessUser } from "@/lib/team";

export async function GET(request) {
  const me = await getFullAccessUser();
  if (!me) return notFoundResponse();
  try {
    encryptionKey();
  } catch {
    return NextResponse.redirect(backToSettings(request, "config"));
  }
  if (!oauthClient()) return NextResponse.redirect(backToSettings(request, "config"));

  const nonce = newNonce();
  const state = signState({ uid: String(me._id), nonce, replace: request.nextUrl.searchParams.get("replace") === "1" });
  const res = NextResponse.redirect(consentUrl({ redirectUri: redirectUriFor(request), state }));
  res.cookies.set(NONCE_COOKIE, nonce, {
    httpOnly: true,
    secure: request.nextUrl.protocol === "https:",
    sameSite: "lax", // sent on Google's top-level redirect back to the callback
    path: COOKIE_PATH,
    maxAge: Math.floor(STATE_TTL_MS / 1000),
  });
  return res;
}
