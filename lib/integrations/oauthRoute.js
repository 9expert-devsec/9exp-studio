// Shared bits of the YouTube OAuth route handlers (round 65). Server only.

import "server-only";

export const NONCE_COOKIE = "studio_yt_oauth";
export const COOKIE_PATH = "/api/integrations/youtube";
export const SETTINGS_PATH = "/team/integrations";

/**
 * The callback URL registered in Google Cloud: this request's origin +
 * /api/integrations/youtube/callback (connect and callback derive it the same way).
 */
export const redirectUriFor = (request) => `${request.nextUrl.origin}${COOKIE_PATH}/callback`;

/** Back to the settings page with ?yt=<code> (lib/integrations/youtubeRules.js CONNECT_MESSAGES). */
export const backToSettings = (request, code) => new URL(`${SETTINGS_PATH}?yt=${encodeURIComponent(code)}`, request.nextUrl.origin);

/** Manager / superadmin only: anyone else gets a plain 404 (never a hint the route exists). */
export const notFoundResponse = () => new Response("Not Found", { status: 404 });
