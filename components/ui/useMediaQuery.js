"use client";

// Round 88: a CSS media query as React state (useSyncExternalStore; the server /
// hydration render says `false`). Used where a mobile layout is a DIFFERENT tree
// (Task Detail, Shoot Mode), so the two never both mount and fetch twice.

import { useSyncExternalStore } from "react";

export function useMediaQuery(query) {
  return useSyncExternalStore(
    (onChange) => {
      const m = window.matchMedia(query);
      m.addEventListener("change", onChange);
      return () => m.removeEventListener("change", onChange);
    },
    () => window.matchMedia(query).matches,
    () => false
  );
}

/** Below the desktop breakpoint (< 1024px): the mobile / tablet layouts. */
export const MOBILE_QUERY = "(max-width: 63.98rem)";
export const useIsMobile = () => useMediaQuery(MOBILE_QUERY);
