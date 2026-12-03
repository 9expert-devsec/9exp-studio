// Integration secrets (round 65) — pure (node:crypto only; no DB, no Next), so node
// checks import it directly.
//
// 1. Refresh tokens at rest: AES-256-GCM with INTEGRATION_ENC_KEY (32 bytes, given
//    as base64 / base64url or 64 hex chars). Stored as "v1.<iv>.<tag>.<ciphertext>"
//    (base64url parts, 12-byte random IV). A wrong key or any tampering → decrypt
//    throws. Never log the plaintext or send it to the client.
// 2. OAuth `state` (CSRF): "<payload>.<sig>", payload = base64url JSON
//    { uid, nonce, replace, exp }, sig = HMAC-SHA256 under a SUBKEY derived from the
//    same key (never the encryption key itself). Valid only when the signature
//    matches, it is not expired (STATE_TTL_MS), it belongs to the signed-in user,
//    and its nonce equals the httpOnly cookie set by the connect route.

import { createCipheriv, createDecipheriv, createHmac, randomBytes, timingSafeEqual } from "node:crypto";

export const STATE_TTL_MS = 10 * 60 * 1000;
const VERSION = "v1";

const b64u = (buf) => Buffer.from(buf).toString("base64url");
const unb64u = (s) => Buffer.from(String(s), "base64url");

/** INTEGRATION_ENC_KEY → 32-byte key; throws a clear error when missing / malformed. */
export function encryptionKey(raw = process.env.INTEGRATION_ENC_KEY) {
  const s = String(raw ?? "").trim();
  if (!s) throw new Error("INTEGRATION_ENC_KEY is not set.");
  const key = /^[0-9a-f]{64}$/i.test(s) ? Buffer.from(s, "hex") : Buffer.from(s.replace(/-/g, "+").replace(/_/g, "/"), "base64");
  if (key.length !== 32) throw new Error("INTEGRATION_ENC_KEY must be 32 bytes (base64 or 64 hex characters).");
  return key;
}

/** Plaintext → "v1.iv.tag.ct". */
export function encryptSecret(plain, raw) {
  const key = encryptionKey(raw);
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  const ct = Buffer.concat([cipher.update(String(plain), "utf8"), cipher.final()]);
  return [VERSION, b64u(iv), b64u(cipher.getAuthTag()), b64u(ct)].join(".");
}

/** "v1.iv.tag.ct" → plaintext; throws on a wrong key, a bad format or tampering. */
export function decryptSecret(blob, raw) {
  const parts = String(blob ?? "").split(".");
  if (parts.length !== 4 || parts[0] !== VERSION) throw new Error("Unreadable encrypted secret.");
  const [, iv, tag, ct] = parts.map((p, i) => (i ? unb64u(p) : p));
  const decipher = createDecipheriv("aes-256-gcm", encryptionKey(raw), iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(ct), decipher.final()]).toString("utf8");
}

const stateKey = (raw) => createHmac("sha256", encryptionKey(raw)).update("studio:oauth-state:v1").digest();
const sign = (payload, raw) => createHmac("sha256", stateKey(raw)).update(payload).digest();

/** A fresh random nonce (also stored in the httpOnly cookie). */
export const newNonce = () => b64u(randomBytes(24));

/** Signed `state` for the Google auth URL. */
export function signState({ uid, nonce, replace = false, now = Date.now() }, raw) {
  const payload = b64u(JSON.stringify({ uid: String(uid), nonce: String(nonce), replace: !!replace, exp: now + STATE_TTL_MS }));
  return `${payload}.${b64u(sign(payload, raw))}`;
}

/**
 * Check a returned `state`. `uid` = the signed-in user now, `nonce` = the cookie.
 * @returns {{ ok: true, replace: boolean } | { ok: false, reason: "malformed" | "signature" | "expired" | "user" | "nonce" }}
 */
export function verifyState(state, { uid, nonce, now = Date.now() }, raw) {
  const [payload, sig, extra] = String(state ?? "").split(".");
  if (!payload || !sig || extra !== undefined) return { ok: false, reason: "malformed" };
  const want = sign(payload, raw);
  const got = unb64u(sig);
  if (got.length !== want.length || !timingSafeEqual(got, want)) return { ok: false, reason: "signature" };
  let data;
  try {
    data = JSON.parse(unb64u(payload).toString("utf8"));
  } catch {
    return { ok: false, reason: "malformed" };
  }
  if (!(Number(data?.exp) > now)) return { ok: false, reason: "expired" };
  if (!uid || data.uid !== String(uid)) return { ok: false, reason: "user" };
  const a = Buffer.from(String(data.nonce ?? ""));
  const b = Buffer.from(String(nonce ?? ""));
  if (!nonce || a.length !== b.length || !timingSafeEqual(a, b)) return { ok: false, reason: "nonce" };
  return { ok: true, replace: !!data.replace };
}
