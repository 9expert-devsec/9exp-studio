"use client";

import { useSyncExternalStore } from "react";
import { Moon, Sun } from "lucide-react";
import IconButton from "@/components/ui/IconButton";

// Theme = `dark` class on <html> (set before paint by the script in app/layout.js).
// Default is dark. The choice is stored per device in localStorage under "theme"
// ("light" | "dark", written on every toggle); only a stored "light" opts out of dark.
// DEVIATION: not in the Figma header; added as a 4th round control (light/dark is required).

const EVENT = "themechange";

function subscribe(onChange) {
  window.addEventListener(EVENT, onChange);
  return () => window.removeEventListener(EVENT, onChange);
}
const getSnapshot = () => document.documentElement.classList.contains("dark");
// Server/hydration render matches the server-rendered `dark` class on <html>.
// A device that stored "light" re-renders right after hydration from getSnapshot.
const getServerSnapshot = () => true;

/**
 * Flip light / dark (remembered per device). Round 82: shared with Global Search's
 * "สลับธีม สว่าง / มืด" command — one mechanism.
 */
export function toggleTheme() {
  const next = !document.documentElement.classList.contains("dark");
  document.documentElement.classList.toggle("dark", next);
  try {
    localStorage.setItem("theme", next ? "dark" : "light");
  } catch {
    // Storage blocked (private mode etc.): theme still applies for this page view.
  }
  window.dispatchEvent(new Event(EVENT));
}

/** Round 86: the current theme (true = dark), for the mobile drawer's Dark mode switch. */
export const useIsDark = () => useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);

export default function ThemeToggle() {
  const isDark = useIsDark();
  const toggle = toggleTheme;

  return (
    <IconButton
      icon={isDark ? Sun : Moon}
      onClick={toggle}
      label={isDark ? "Switch to light theme" : "Switch to dark theme"}
      title={isDark ? "Light theme" : "Dark theme"}
    />
  );
}
