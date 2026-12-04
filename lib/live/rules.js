// Live refresh rules (round 75) — pure, client-safe, node-checked. Same polling rule
// as the HRMS off-site screens (useVisibilityPoll): every ~12 s while the tab is
// visible, nothing while hidden, once on return / focus, back off after errors,
// stop for good on 401 / 403 / 404.

export const POLL_MS = 12_000;
export const BACKOFF_MS = 60_000;
export const BACKOFF_AFTER = 3;
export const MIN_GAP_MS = 1_000;

/**
 * What to do with a new marker.
 * @param {{ known: string | null, version: string, editing: boolean }} s
 * @returns {"baseline" | "none" | "refresh" | "hold"}
 *   baseline  first answer: remember it, don't refresh
 *   hold      changed while someone is editing (a modal / form drawer is open or a
 *             field has focus): keep the old marker, try again next tick
 */
export function liveDecision({ known, version, editing }) {
  if (known == null) return "baseline";
  if (version === known) return "none";
  return editing ? "hold" : "refresh";
}

/** Poll outcome for an HTTP status (the hook's backoff / stop). */
export const pollOutcome = (status) => (status === 401 || status === 403 || status === 404 ? "stop" : status >= 200 && status < 300 ? "ok" : "error");

/** The delay before the next poll. */
export const nextDelay = (errors, interval = POLL_MS) => (errors >= BACKOFF_AFTER ? BACKOFF_MS : interval);
