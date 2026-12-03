// Present-mode control (round 74) — pure, client-safe, node-checked.
//   slideUrl   the current URL with ?s= (slide) and ?top= (Top 10 mode) mirrored —
//              written with history.replaceState: no router navigation, no fetch.
//   createExit THE exit path. Button, Esc, F-then-Esc and the browser leaving full
//              screen all call the same function: leave full screen if active
//              (awaited), then navigate ONCE to the report with the same filters.
//              A single `exiting` flag stops the fullscreenchange listener and the
//              button from racing into a double navigation.

/** `href` with s / top set (s = 0 and top = "gained" are the defaults → removed). */
export function slideUrl(href, { s = 0, top = "gained" } = {}) {
  const u = new URL(href, "http://x");
  if (s > 0) u.searchParams.set("s", String(s));
  else u.searchParams.delete("s");
  if (top && top !== "gained") u.searchParams.set("top", top);
  else u.searchParams.delete("top");
  const q = u.searchParams.toString();
  return `${u.pathname}${q ? `?${q}` : ""}${u.hash}`;
}

/**
 * @param {{ isFullscreen: () => boolean, exitFullscreen: () => Promise<void>, navigate: (url: string) => void, url: () => string }} env
 * @returns {{ exit: () => Promise<boolean>, exiting: () => boolean }}  exit() → true only for the call that navigated
 */
export function createExit(env) {
  let exiting = false;
  return {
    exiting: () => exiting,
    async exit() {
      if (exiting) return false;
      exiting = true;
      if (env.isFullscreen()) {
        try {
          await env.exitFullscreen();
        } catch {
          // already left / refused: navigate anyway
        }
      }
      env.navigate(env.url());
      return true;
    },
  };
}

/** Clamp a slide index. */
export const clampSlide = (i, n) => Math.min(Math.max(0, Number(i) || 0), Math.max(0, n - 1));
