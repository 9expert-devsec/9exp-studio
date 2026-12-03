// Share-link rules (round 68) — no DB, no Next imports (node checks load it
// directly). Uses node:crypto, so server only in practice.
//
// Token: 32 random bytes, base64url (43 chars). Only sha256(token) is stored, so a
// DB leak can't open links; a malformed token never reaches the DB.
// PIN: 6 random digits, stored as scrypt (N=16384, r=8, p=1, 16-byte salt) —
// "scrypt$N$r$p$salt$hash"; compared in constant time.
// PIN lockout: 5 wrong → locked 15 minutes (the attempt counter restarts).
// Unlock cookie: HMAC-SHA256(AUTH_SECRET, "unlock|linkId|tokenHash|pinHash") — tied
// to this link AND its PIN, so it can't be minted without the secret.

import { createHash, createHmac, randomBytes, randomInt, scryptSync, timingSafeEqual } from "node:crypto";
import { DEFAULT_EXPIRY, EXPIRY_PRESETS, MAX_CUSTOM_DAYS } from "./constants.js";

const TOKEN_RE = /^[A-Za-z0-9_-]{43}$/;
export const PIN_RE = /^\d{6}$/;
export const MAX_PIN_ATTEMPTS = 5;
export const PIN_LOCK_MS = 15 * 60 * 1000;
const HOUR = 3_600_000;
const DAY = 24 * HOUR;
export { DEFAULT_EXPIRY, EXPIRY_PRESETS, MAX_CUSTOM_DAYS };

/** A new raw token (shown once; never stored or logged). */
export const newToken = () => randomBytes(32).toString("base64url");

/** sha256 hex of a well-formed token, or null (malformed → no DB lookup at all). */
export function hashToken(token) {
  const t = String(token ?? "");
  if (!TOKEN_RE.test(t)) return null;
  return createHash("sha256").update(t).digest("hex");
}

/** Usable = exists, not revoked, not expired. Every failure looks the same to the visitor. */
export const linkUsable = (link, now = new Date()) => !!link && !link.revokedAt && !!link.expiresAt && new Date(link.expiresAt) > new Date(now);

export const generatePin = () => String(randomInt(0, 1_000_000)).padStart(6, "0");

const SCRYPT = { N: 16384, r: 8, p: 1 };
export function hashPin(pin) {
  const salt = randomBytes(16);
  const hash = scryptSync(String(pin), salt, 32, SCRYPT);
  return `scrypt$${SCRYPT.N}$${SCRYPT.r}$${SCRYPT.p}$${salt.toString("base64url")}$${hash.toString("base64url")}`;
}

export function verifyPin(pin, stored) {
  if (!PIN_RE.test(String(pin ?? "")) || typeof stored !== "string") return false;
  const [algo, N, r, p, salt, hash] = stored.split("$");
  if (algo !== "scrypt" || !salt || !hash) return false;
  const want = Buffer.from(hash, "base64url");
  const got = scryptSync(String(pin), Buffer.from(salt, "base64url"), want.length, { N: Number(N), r: Number(r), p: Number(p) });
  return got.length === want.length && timingSafeEqual(got, want);
}

/**
 * The outcome of one PIN attempt (pure). `set` = the fields to write.
 * Locked → nothing is counted until the lock expires.
 * @returns {{ result: "ok" | "wrong" | "locked", set: object | null, left?: number, until?: Date }}
 */
export function pinAttempt(link, correct, now = new Date()) {
  const t = new Date(now).getTime();
  if (link?.lockedUntil && new Date(link.lockedUntil).getTime() > t) return { result: "locked", set: null, until: new Date(link.lockedUntil) };
  if (correct) return { result: "ok", set: { failedPinAttempts: 0, lockedUntil: null } };
  const n = (Number(link?.failedPinAttempts) || 0) + 1;
  if (n >= MAX_PIN_ATTEMPTS) {
    const until = new Date(t + PIN_LOCK_MS);
    return { result: "locked", set: { failedPinAttempts: 0, lockedUntil: until }, until };
  }
  return { result: "wrong", set: { failedPinAttempts: n, lockedUntil: null }, left: MAX_PIN_ATTEMPTS - n };
}

const secret = (s) => {
  const v = s ?? process.env.AUTH_SECRET ?? process.env.NEXTAUTH_SECRET;
  if (!v) throw new Error("AUTH_SECRET is not set");
  return v;
};
/** The value of the PIN-unlock cookie for a link. */
export const unlockValue = (link, s) =>
  createHmac("sha256", secret(s)).update(`unlock|${link._id}|${link.tokenHash}|${link.pinHash ?? ""}`).digest("base64url");
export function unlockOk(link, value, s) {
  if (!value) return false;
  const a = Buffer.from(String(value));
  const b = Buffer.from(unlockValue(link, s));
  return a.length === b.length && timingSafeEqual(a, b);
}

/**
 * Expiry from the dialog: a preset, or a custom instant (must be in the future and
 * at most 90 days ahead). null = invalid.
 */
export function resolveExpiry({ preset = DEFAULT_EXPIRY, custom = null } = {}, now = new Date()) {
  const t = new Date(now).getTime();
  const p = EXPIRY_PRESETS.find((x) => x.key === preset);
  if (!p) return null;
  if (p.ms) return new Date(t + p.ms);
  const c = custom ? new Date(custom).getTime() : NaN;
  if (Number.isNaN(c) || c <= t + 60_000 || c > t + MAX_CUSTOM_DAYS * DAY) return null;
  return new Date(c);
}

/** "6 วัน 23 ชม." · "5 ชม. 10 นาที" · "12 นาที"; soon = under 24 h. */
export function expiresIn(expiresAt, now = new Date()) {
  const ms = Math.max(0, new Date(expiresAt).getTime() - new Date(now).getTime());
  const d = Math.floor(ms / DAY);
  const h = Math.floor((ms % DAY) / HOUR);
  const m = Math.floor((ms % HOUR) / 60_000);
  const text = d ? `${d} วัน${h ? ` ${h} ชม.` : ""}` : h ? `${h} ชม.${m ? ` ${m} นาที` : ""}` : `${Math.max(1, m)} นาที`;
  return { text, soon: ms < DAY };
}

/** Cookie paths / names for /s/{token}. */
export const sharePath = (token) => `/s/${token}`;
export const UNLOCK_COOKIE = "s_unlock";
export const SEEN_COOKIE = "s_seen";
