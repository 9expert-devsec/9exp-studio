"use client";

// Live refresh (round 75) — ONE reusable hook. Polls the tiny change marker
// (/api/live?scope=…, lib/live/version.js) while the tab is visible; when it changes,
// refreshes what is on screen: router.refresh() (server components: lists, cards,
// Timeline) and, for a task scope, the open Task Detail panel (invalidateTaskPanel).
// Never resets an open form: while a modal / form drawer is open
// ([data-live-hold]) or a field has focus, the refresh waits for the next tick.
// Rules (pure): lib/live/rules.js — the same polling rule as the HRMS off-site screens.

import { useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import { invalidateTaskPanel } from "@/components/tasks/panelCache";
import { MIN_GAP_MS, POLL_MS, liveDecision, nextDelay, pollOutcome } from "@/lib/live/rules";

function isEditing() {
  if (typeof document === "undefined") return false;
  if (document.querySelector("dialog[open][data-live-hold]")) return true;
  const el = document.activeElement;
  return !!el && el.matches?.("input:not([type=checkbox]):not([type=radio]):not([type=button]), textarea, select, [contenteditable=''], [contenteditable='true']");
}

/**
 * @param {string | null} scope  "task:<id>" · "project:<id>" · "global" (null = off)
 * @param {{ interval?: number, onChange?: () => void, hold?: boolean }} [opts]  onChange replaces the
 *   default refresh; hold: false = never wait for an open form (round 83: the bell only
 *   re-reads its own small list, it can't reset anything on the page)
 */
export default function useLiveRefresh(scope, { interval = POLL_MS, onChange, hold = true } = {}) {
  const router = useRouter();
  const onChangeRef = useRef(onChange);
  useEffect(() => {
    onChangeRef.current = onChange;
  });

  useEffect(() => {
    if (!scope) return undefined;
    let timer = null;
    let known = null;
    let errors = 0;
    let stopped = false;
    let running = false;
    let lastRun = 0;
    const taskId = scope.startsWith("task:") ? scope.slice(5) : null;

    const refresh = () => {
      if (onChangeRef.current) return onChangeRef.current();
      if (taskId) invalidateTaskPanel(taskId);
      router.refresh();
    };
    const schedule = () => {
      clearTimeout(timer);
      if (stopped || document.hidden) return; // resumes on visibilitychange / focus
      timer = setTimeout(run, nextDelay(errors, interval));
    };
    const run = async () => {
      if (stopped || running || document.hidden) return schedule();
      running = true;
      lastRun = Date.now();
      let outcome = "error";
      try {
        const res = await fetch(`/api/live?scope=${encodeURIComponent(scope)}`, { cache: "no-store", headers: { accept: "application/json" } });
        // Signed out: the proxy redirects to /login — stop, like a 401.
        outcome = res.redirected && new URL(res.url).pathname === "/login" ? "stop" : pollOutcome(res.status);
        if (outcome === "ok") {
          const { version } = await res.json();
          const d = liveDecision({ known, version, editing: hold && isEditing() });
          if (d === "baseline") known = version;
          else if (d === "refresh") {
            known = version;
            refresh();
          }
        }
      } catch {
        outcome = "error";
      }
      running = false;
      if (outcome === "stop") {
        stopped = true;
        clearTimeout(timer);
        return undefined;
      }
      errors = outcome === "error" ? errors + 1 : 0;
      return schedule();
    };
    const onReturn = () => {
      if (document.hidden) return clearTimeout(timer);
      if (Date.now() - lastRun < MIN_GAP_MS) return schedule();
      return run();
    };

    run(); // baseline at once
    document.addEventListener("visibilitychange", onReturn);
    window.addEventListener("focus", onReturn);
    return () => {
      stopped = true;
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", onReturn);
      window.removeEventListener("focus", onReturn);
    };
  }, [scope, interval, hold, router]);
}

/** Drop-in: <LiveRefresh scope="project:…" /> in any page (renders nothing). */
export function LiveRefresh({ scope }) {
  useLiveRefresh(scope);
  return null;
}
