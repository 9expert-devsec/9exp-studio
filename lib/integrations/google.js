// Google OAuth + YouTube API client (round 65). Server only.
//
// Tokens never leave this module except as return values to the sync / callback,
// are never logged, and error messages never include them. Access tokens live in
// memory only (one per sync run); the refresh token is stored encrypted
// (lib/integrations/secrets.js).
//
// Requests retry with exponential backoff (1 s, 2 s, 4 s, 8 s) on 429 / 5xx and on
// 403 rate-limit reasons. A daily-quota 403 (quotaExceeded) is NOT retried.

import "server-only";
import { YT_SCOPES } from "./youtubeRules";

const AUTH_URL = "https://accounts.google.com/o/oauth2/v2/auth";
const TOKEN_URL = "https://oauth2.googleapis.com/token";
const REVOKE_URL = "https://oauth2.googleapis.com/revoke";
export const DATA_API = "https://www.googleapis.com/youtube/v3";
export const ANALYTICS_API = "https://youtubeanalytics.googleapis.com/v2/reports";
const TIMEOUT_MS = 20_000;
const RETRIES = 4;
const RETRY_403 = new Set(["rateLimitExceeded", "userRateLimitExceeded", "backendError"]);

export class GoogleApiError extends Error {
  constructor(message, { status = 0, reason = "", invalidGrant = false, quota = false } = {}) {
    super(message);
    this.name = "GoogleApiError";
    this.status = status;
    this.reason = reason;
    this.invalidGrant = invalidGrant;
    this.quota = quota;
  }
}

/** Client id / secret, or null when either env var is missing. */
export function oauthClient() {
  const id = process.env.GOOGLE_YT_CLIENT_ID;
  const secret = process.env.GOOGLE_YT_CLIENT_SECRET;
  return id && secret ? { id, secret } : null;
}

/** The consent URL: offline access + consent prompt (so Google returns a refresh token). */
export function consentUrl({ redirectUri, state }) {
  const u = new URL(AUTH_URL);
  u.search = new URLSearchParams({
    client_id: oauthClient()?.id ?? "",
    redirect_uri: redirectUri,
    response_type: "code",
    scope: YT_SCOPES.join(" "),
    access_type: "offline",
    prompt: "consent",
    include_granted_scopes: "false",
    state,
  }).toString();
  return u.toString();
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function postForm(url, body) {
  const res = await fetch(url, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams(body),
    signal: AbortSignal.timeout(TIMEOUT_MS),
    cache: "no-store",
  });
  const data = await res.json().catch(() => ({}));
  return { res, data };
}

/** Authorization code → { accessToken, refreshToken, scopes[] }. */
export async function exchangeCode({ code, redirectUri }) {
  const c = oauthClient();
  const { res, data } = await postForm(TOKEN_URL, {
    code,
    client_id: c?.id ?? "",
    client_secret: c?.secret ?? "",
    redirect_uri: redirectUri,
    grant_type: "authorization_code",
  });
  if (!res.ok) throw new GoogleApiError(`Token exchange failed (${data?.error || res.status})`, { status: res.status, reason: data?.error });
  return {
    accessToken: data.access_token,
    refreshToken: data.refresh_token ?? null,
    scopes: String(data.scope ?? "").split(/\s+/).filter(Boolean),
  };
}

/** Refresh token → a fresh access token. invalid_grant (revoked / expired) → error.invalidGrant. */
export async function refreshAccessToken(refreshToken) {
  const c = oauthClient();
  if (!c) throw new GoogleApiError("GOOGLE_YT_CLIENT_ID / GOOGLE_YT_CLIENT_SECRET are not set.");
  for (let attempt = 0; ; attempt++) {
    const { res, data } = await postForm(TOKEN_URL, {
      client_id: c.id,
      client_secret: c.secret,
      refresh_token: refreshToken,
      grant_type: "refresh_token",
    });
    if (res.ok && data.access_token) return data.access_token;
    if (data?.error === "invalid_grant") throw new GoogleApiError("invalid_grant", { status: res.status, reason: "invalid_grant", invalidGrant: true });
    if ((res.status === 429 || res.status >= 500) && attempt < RETRIES) {
      await sleep(1000 * 2 ** attempt);
      continue;
    }
    throw new GoogleApiError(`Token refresh failed (${data?.error || res.status})`, { status: res.status, reason: data?.error });
  }
}

/** Revoke a token at Google (best effort: false when Google refused / unreachable). */
export async function revokeToken(token) {
  if (!token) return false;
  try {
    const { res } = await postForm(REVOKE_URL, { token });
    return res.ok;
  } catch {
    return false;
  }
}

/**
 * GET a YouTube Data / Analytics endpoint with backoff — THE only way Studio calls
 * a YouTube API (round 71). `meter` (lib/integrations/quota.js createMeter) is
 * REQUIRED: every request attempt (retries included — Google charges each one) is
 * recorded there: Data API units by method from the one cost table, Analytics
 * requests separately. The caller persists it (lib/integrations/usageStore.js).
 * @param {string} base  DATA_API path ("…/channels") or ANALYTICS_API
 * @param {Record<string, string | number>} params
 * @param {{ accessToken: string, meter: { record: (base: string) => void } }} ctx
 */
export async function youtubeGet(base, params, { accessToken, meter }) {
  if (typeof meter?.record !== "function") throw new Error("youtubeGet needs a usage meter (lib/integrations/quota.js createMeter)");
  const url = `${base}?${new URLSearchParams(Object.entries(params).map(([k, v]) => [k, String(v)]))}`;
  for (let attempt = 0; ; attempt++) {
    meter.record(base);
    let res;
    try {
      res = await fetch(url, { headers: { authorization: `Bearer ${accessToken}` }, signal: AbortSignal.timeout(TIMEOUT_MS), cache: "no-store" });
    } catch (err) {
      if (attempt < RETRIES) {
        await sleep(1000 * 2 ** attempt);
        continue;
      }
      throw new GoogleApiError(`Network error: ${err?.name || "fetch failed"}`);
    }
    if (res.ok) return res.json();
    const body = await res.json().catch(() => ({}));
    const reason = body?.error?.errors?.[0]?.reason ?? body?.error?.status ?? "";
    const retry = res.status === 429 || res.status >= 500 || (res.status === 403 && RETRY_403.has(reason));
    if (retry && attempt < RETRIES) {
      await sleep(1000 * 2 ** attempt);
      continue;
    }
    const where = base.replace(/^https:\/\/[^/]+/, "");
    throw new GoogleApiError(`${where} ${res.status}${reason ? ` ${reason}` : ""}: ${String(body?.error?.message ?? "").slice(0, 160)}`, {
      status: res.status,
      reason,
      quota: reason === "quotaExceeded" || reason === "dailyLimitExceeded",
    });
  }
}
