// Clip length + purpose (round 60) — pure (no DB, no React). Shared by the
// details parser, the edit pre-fill, the Task Detail read model, the form and
// node checks.
//
// ความยาวคลิป  details.durationSec — total seconds (integer), or null.
//   Typed as "mm:ss" ("12:30"), a plain number = minutes ("12" → 12:00), or
//   "h:mm:ss" for clips over an hour. > 0 and ≤ 10 hours.
// วัตถุประสงค์  details.purpose — "pull" | "push" | "sell" | null (any Video Type).

export const DURATION_MAX_SEC = 10 * 3600;
export const DURATION_FORMAT_ERROR = "ใส่ความยาวเป็น นาที:วินาที เช่น 12:30 (หรือ ชม.:นาที:วินาที)";
export const DURATION_RANGE_ERROR = "ความยาวต้องมากกว่า 0 และไม่เกิน 10 ชั่วโมง";

/**
 * Parse the typed clip length.
 * @param {unknown} raw
 * @returns {{ value: number | null, error: string | null }} value = total seconds; "" → null
 */
export function parseDuration(raw) {
  const s = typeof raw === "string" ? raw.trim() : typeof raw === "number" ? String(raw) : "";
  if (!s) return { value: null, error: null };
  let sec;
  if (/^\d{1,4}$/.test(s)) {
    sec = Number(s) * 60; // plain number = minutes
  } else if (/^\d{1,4}:\d{2}$/.test(s)) {
    const [m, ss] = s.split(":").map(Number);
    if (ss > 59) return { value: null, error: DURATION_FORMAT_ERROR };
    sec = m * 60 + ss;
  } else if (/^\d{1,2}:\d{2}:\d{2}$/.test(s)) {
    const [h, m, ss] = s.split(":").map(Number);
    if (m > 59 || ss > 59) return { value: null, error: DURATION_FORMAT_ERROR };
    sec = h * 3600 + m * 60 + ss;
  } else {
    return { value: null, error: DURATION_FORMAT_ERROR };
  }
  if (sec <= 0 || sec > DURATION_MAX_SEC) return { value: null, error: DURATION_RANGE_ERROR };
  return { value: sec, error: null };
}

const pad = (n) => String(n).padStart(2, "0");

/** Seconds → "12:30" / "1:05:20" (the form's text); "" for none. */
export function durationText(sec) {
  if (!Number.isInteger(sec) || sec <= 0) return "";
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = sec % 60;
  return h ? `${h}:${pad(m)}:${pad(s)}` : `${m}:${pad(s)}`;
}

/** Seconds → "12:30 นาที" / "1:05:20 ชม." (Task Detail); null for none. */
export function durationLabel(sec) {
  const t = durationText(sec);
  if (!t) return null;
  return sec >= 3600 ? `${t} ชม.` : `${t} นาที`;
}

export const CLIP_PURPOSES = [
  { key: "pull", label: "Pull", hint: "คลิปหลักตามแผนการลงคลิป" },
  { key: "push", label: "Push", hint: "คลิป Viral ตาม Trend ในช่วงนั้นๆ" },
  { key: "sell", label: "Sell", hint: "คลิปสำหรับนำไปใช้ติด Ads" },
];
const PURPOSE_KEYS = CLIP_PURPOSES.map((p) => p.key);

/**
 * @param {unknown} raw "" / null = none (cleared)
 * @returns {{ value: "pull"|"push"|"sell"|null, error: string | null }}
 */
export function parsePurpose(raw) {
  if (raw == null || raw === "") return { value: null, error: null };
  return PURPOSE_KEYS.includes(raw) ? { value: raw, error: null } : { value: null, error: "เลือก Pull, Push หรือ Sell" };
}

/** Stored value → { key, label, hint } or null. */
export function purposeOption(key) {
  return CLIP_PURPOSES.find((p) => p.key === key) ?? null;
}
