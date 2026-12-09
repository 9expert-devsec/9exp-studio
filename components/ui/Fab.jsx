// Floating action button (round 87, Figma "Mobile UI"): the page's main "add"
// action as a brand-orange pill at the bottom-right on mobile / tablet (< lg).
// 16px from the right / bottom edges plus the iOS safe-area inset; above page
// content (z-30) but below the top bar's sheets and every dialog (top layer).
// The page hides its in-header add button below lg and leaves bottom padding
// (FAB_SPACE) so the last card is never covered. Render it only when the viewer
// may do the action (same rule as the desktop button). No hooks.

import Link from "next/link";
import { Plus } from "lucide-react";

/** Bottom padding a page adds below lg so the FAB never covers its last card. */
export const FAB_SPACE = "max-lg:pb-24";

const FAB_CLASS =
  "fixed bottom-[calc(1rem+env(safe-area-inset-bottom))] right-[calc(1rem+env(safe-area-inset-right))] z-30 inline-flex h-[50px] items-center gap-2 rounded-full bg-brand-500 pl-4 pr-5 text-btn text-white shadow-[0_8px_24px_rgba(249,115,22,0.35)] transition-colors hover:bg-brand-600 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-500 disabled:opacity-60 lg:hidden";

/**
 * @param {{ href?: string, onClick?: () => void, label: string, id?: string, scroll?: boolean, replace?: boolean, disabled?: boolean }} props
 *   Round 90: `onClick` (no href) renders a button — for an add action that opens a modal.
 */
export default function Fab({ href, onClick, label, id, scroll = true, replace = false, disabled = false }) {
  if (!href) {
    return (
      <button id={id} type="button" onClick={onClick} disabled={disabled} className={FAB_CLASS}>
        <Plus className="size-5" aria-hidden="true" />
        {label}
      </button>
    );
  }
  return (
    <Link
      id={id}
      href={href}
      scroll={scroll}
      replace={replace}
      className="fixed bottom-[calc(1rem+env(safe-area-inset-bottom))] right-[calc(1rem+env(safe-area-inset-right))] z-30 inline-flex h-[50px] items-center gap-2 rounded-full bg-brand-500 pl-4 pr-5 text-btn text-white shadow-[0_8px_24px_rgba(249,115,22,0.35)] transition-colors hover:bg-brand-600 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-500 lg:hidden"
    >
      <Plus className="size-5" aria-hidden="true" />
      {label}
    </Link>
  );
}
