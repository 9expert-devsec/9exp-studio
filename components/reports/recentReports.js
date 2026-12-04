"use client";

// "เปิดล่าสุด" on the Reports hub (round 78): the last reports THIS user opened on
// THIS device, newest first — localStorage per user id, every access in try/catch
// (private mode / storage full / disabled → simply no row). Report pages call
// <RememberReport id="…" />; the hub reads with useRecentReports(userId).

import { useEffect, useSyncExternalStore } from "react";

export const RECENT_MAX = 4;
const EVENT = "studio:recent-reports";
const keyFor = (userId) => `studio.reports.recent.${userId || "anon"}`;

function read(userId) {
  try {
    return window.localStorage.getItem(keyFor(userId)) ?? "";
  } catch {
    return "";
  }
}

function parse(raw) {
  try {
    const list = JSON.parse(raw || "[]");
    return Array.isArray(list) ? list.filter((x) => typeof x === "string").slice(0, RECENT_MAX) : [];
  } catch {
    return [];
  }
}

const subscribe = (cb) => {
  window.addEventListener("storage", cb);
  window.addEventListener(EVENT, cb);
  return () => {
    window.removeEventListener("storage", cb);
    window.removeEventListener(EVENT, cb);
  };
};

/** The remembered report keys (newest first); [] on the server / before hydration. */
export function useRecentReports(userId) {
  const raw = useSyncExternalStore(subscribe, () => read(userId), () => "");
  return parse(raw);
}

/** Remember `id` as just opened by `userId` (moves it to the front). */
export function rememberReport(userId, id) {
  try {
    const next = [id, ...parse(read(userId)).filter((x) => x !== id)].slice(0, RECENT_MAX);
    window.localStorage.setItem(keyFor(userId), JSON.stringify(next));
    window.dispatchEvent(new Event(EVENT));
  } catch {
    // storage unavailable — nothing to remember
  }
}

/** Renders nothing; remembers the report on mount. */
export function RememberReport({ userId, id }) {
  useEffect(() => {
    rememberReport(userId, id);
  }, [userId, id]);
  return null;
}
