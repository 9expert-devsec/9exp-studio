// YouTube OAuth callback (round 65). GET /api/integrations/youtube/callback.
// Re-checks the session (Manager / superadmin, DB role → else 404), then the
// signed `state` against the signed-in user and the nonce cookie (CSRF), exchanges
// the code, requires both scopes and a refresh token, reads channels.list?mine=true
// and stores the channel + the ENCRYPTED refresh token. The access token is used
// once here and dropped. Always ends on /team/integrations?yt=<code>.

import { NextResponse } from "next/server";
import { DATA_API, exchangeCode, youtubeGet } from "@/lib/integrations/google";
import { createMeter } from "@/lib/integrations/quota";
import { flushUsage } from "@/lib/integrations/usageStore";
import { COOKIE_PATH, NONCE_COOKIE, backToSettings, notFoundResponse, redirectUriFor } from "@/lib/integrations/oauthRoute";
import { verifyState } from "@/lib/integrations/secrets";
import { saveYoutubeConnection } from "@/lib/integrations/youtubeConnection";
import { YT_SCOPES } from "@/lib/integrations/youtubeRules";
import { getFullAccessUser } from "@/lib/team";

export const maxDuration = 60;

export async function GET(request) {
  const me = await getFullAccessUser();
  if (!me) return notFoundResponse();

  const done = (code) => {
    const res = NextResponse.redirect(backToSettings(request, code));
    res.cookies.set(NONCE_COOKIE, "", { path: COOKIE_PATH, maxAge: 0 });
    return res;
  };

  const sp = request.nextUrl.searchParams;
  let checked;
  try {
    checked = verifyState(sp.get("state"), { uid: String(me._id), nonce: request.cookies.get(NONCE_COOKIE)?.value });
  } catch {
    return done("config"); // INTEGRATION_ENC_KEY missing / malformed
  }
  if (!checked.ok) return done("state");
  if (sp.get("error")) return done(sp.get("error") === "access_denied" ? "denied" : "failed");
  const code = sp.get("code");
  if (!code) return done("failed");

  try {
    const tokens = await exchangeCode({ code, redirectUri: redirectUriFor(request) });
    if (!YT_SCOPES.every((s) => tokens.scopes.includes(s))) return done("scopes");
    if (!tokens.refreshToken) return done("no_refresh");

    // Round 71: counted like every other YouTube call (source "connect").
    const meter = createMeter("youtube");
    let res;
    try {
      res = await youtubeGet(`${DATA_API}/channels`, { part: "snippet", mine: "true" }, { accessToken: tokens.accessToken, meter });
    } finally {
      await flushUsage(meter, "connect");
    }
    const ch = res.items?.[0];
    if (!ch) return done("no_channel");
    const t = ch.snippet?.thumbnails ?? {};
    const saved = await saveYoutubeConnection({
      channel: {
        id: ch.id,
        title: ch.snippet?.title ?? "",
        handle: ch.snippet?.customUrl ?? "",
        thumb: t.medium?.url ?? t.default?.url ?? null,
        createdAt: ch.snippet?.publishedAt ? new Date(ch.snippet.publishedAt) : null,
      },
      refreshToken: tokens.refreshToken,
      scopes: tokens.scopes,
      userId: me._id,
      replace: checked.replace,
    });
    return done(saved.ok ? "connected" : saved.code);
  } catch (err) {
    // Never log tokens: GoogleApiError messages carry only status / reason.
    console.error(`[youtube-oauth] callback failed: ${err?.name ?? "Error"} ${String(err?.message ?? "").slice(0, 200)}`);
    return done("failed");
  }
}
