"use client";

// Round 86 — the mobile / tablet menu drawer (< lg; Figma 578:343). Opened by the
// ☰ of the mobile top bar (AppShell). Full screen, slides in from the left, the
// sidebar's navy surface in both themes.
//   header     logo · × (rounded square)
//   user card  avatar · name · role (server slot)
//   menu       the sidebar items + the full-access slot (same visibility rules),
//              46px rows; Review Queue shows "waiting for me" (shellCountsAction)
//   bottom     Account · Dark mode switch (the same per-device theme) · ออกจากระบบ
// Native <dialog> + showModal(): focus trap + inert page; Esc → cancel. Body scroll
// is locked while open; focus returns to ☰ (the opener) on close.
// History: opening pushes one entry (Next's own state copied, so Next ignores it);
// Back pops it and closes the drawer; × / Esc go back too. A menu choice navigates
// with `replace`, which takes that entry over — no dead history entry is left.

import { Suspense, useEffect, useRef, useState } from "react";
import { LogOut, Moon, X } from "lucide-react";
import StudioLogo from "@/components/brand/StudioLogo";
import { isOwnDialogEvent, lockPageScroll, useCloseWhenHidden } from "@/components/ui/dialogLifecycle";
import { shellCountsAction } from "@/app/(app)/shell-actions";
import { ActiveNavItems, NavItems } from "./PathnameBits";
import { NavModeContext } from "./navMode";
import { toggleTheme, useIsDark } from "./ThemeToggle";
import { ACCOUNT_ITEM, NAV_ITEMS } from "./nav";

export const MOBILE_MENU_ID = "mobile-menu";
const ACCOUNT_ITEMS = [ACCOUNT_ITEM];
const MARK = "studioMenu";

/**
 * @param {{ open: boolean, setOpen: (v: boolean) => void, openerRef: React.RefObject<HTMLElement>,
 *           teamSlot: React.ReactNode, userCardSlot: React.ReactNode, signOutAction: () => Promise<void> }} props
 */
export default function MobileMenu({ open, setOpen, openerRef, teamSlot, userCardSlot, signOutAction }) {
  const ref = useRef(null);
  const pushed = useRef(false);
  const silentRef = useCloseWhenHidden(ref);
  const [reviews, setReviews] = useState(0);
  const isDark = useIsDark();

  // Open / close the native dialog, history entry, scroll lock, counts.
  useEffect(() => {
    const d = ref.current;
    const opener = openerRef.current;
    if (!d || !open) return undefined;
    if (!d.open) d.showModal();
    d.querySelector("[data-autofocus]")?.focus();
    if (!history.state?.[MARK]) {
      history.pushState({ ...history.state, [MARK]: true }, "");
      pushed.current = true;
    }
    const onPop = () => {
      pushed.current = false;
      setOpen(false);
    };
    window.addEventListener("popstate", onPop);
    const release = lockPageScroll();
    let live = true;
    shellCountsAction().then((r) => live && r?.ok && setReviews(r.reviews));
    return () => {
      live = false;
      window.removeEventListener("popstate", onPop);
      release();
      if (d.open) {
        silentRef.current = true;
        d.close();
      }
      opener?.focus();
    };
  }, [open, setOpen, openerRef, silentRef]);

  /** ×, Esc: pop our history entry (its popstate closes the drawer). */
  const requestClose = () => {
    if (pushed.current && history.state?.[MARK]) history.back();
    else setOpen(false);
  };
  /** A menu choice: the link's `replace` navigation takes over our history entry. */
  const closeForNav = () => {
    pushed.current = false;
    setOpen(false);
  };

  const row = "flex h-[46px] w-full items-center gap-3 rounded-xl px-3 text-sm font-medium text-nav-fg transition-colors hover:bg-white/[0.04] focus-visible:outline-2 focus-visible:outline-brand-500";

  return (
    <dialog
      ref={ref}
      id={MOBILE_MENU_ID}
      aria-label="เมนูหลัก"
      onCancel={(e) => {
        e.preventDefault();
        requestClose();
      }}
      onClose={(e) => {
        if (!isOwnDialogEvent(e)) return;
        if (silentRef.current) silentRef.current = false;
      }}
      className="m-0 h-dvh max-h-none w-full max-w-none bg-nav-bg p-0 text-nav-fg transition-transform duration-200 ease-out backdrop:bg-black/50 starting:open:-translate-x-full lg:hidden"
    >
      {open && (
        <div className="flex h-full flex-col">
          <div className="flex h-14 shrink-0 items-center justify-between gap-3 px-4">
            <StudioLogo size="sm" />
            <button
              type="button"
              data-autofocus
              onClick={requestClose}
              aria-label="ปิดเมนู"
              className="flex size-10 items-center justify-center rounded-[12px] border border-nav-border text-nav-fg-active hover:bg-white/[0.06] focus-visible:outline-2 focus-visible:outline-brand-500"
            >
              <X className="size-5" aria-hidden="true" />
            </button>
          </div>
          <div className="shrink-0 px-4 pb-3">{userCardSlot}</div>

          <NavModeContext.Provider value={{ replace: true, tall: true, badges: { "/review-queue": reviews }, onNavigate: closeForNav }}>
            <nav aria-label="Main navigation" className="app-scrollbar min-h-0 flex-1 overflow-y-auto px-3 pb-6">
              <ul className="flex flex-col gap-0.5">
                <Suspense fallback={<NavItems items={NAV_ITEMS} onNavigate={closeForNav} />}>
                  <ActiveNavItems items={NAV_ITEMS} onNavigate={closeForNav} />
                </Suspense>
                {teamSlot}
              </ul>
              <hr className="my-3 border-0 border-t border-nav-divider" />
              <ul className="flex flex-col gap-0.5">
                <Suspense fallback={<NavItems items={ACCOUNT_ITEMS} onNavigate={closeForNav} />}>
                  <ActiveNavItems items={ACCOUNT_ITEMS} onNavigate={closeForNav} />
                </Suspense>
                <li>
                  <button type="button" role="switch" aria-checked={isDark} onClick={toggleTheme} className={row}>
                    <Moon className="size-5 shrink-0" aria-hidden="true" />
                    <span className="min-w-0 flex-1 truncate text-left">Dark mode</span>
                    <span aria-hidden="true" className={`relative h-6 w-11 shrink-0 rounded-full transition-colors ${isDark ? "bg-brand-500" : "bg-white/20"}`}>
                      <span className={`absolute top-0.5 size-5 rounded-full bg-white shadow transition-[left] ${isDark ? "left-[22px]" : "left-0.5"}`} />
                    </span>
                  </button>
                </li>
                <li>
                  <form action={signOutAction}>
                    <button type="submit" className={row}>
                      <LogOut className="size-5 shrink-0" aria-hidden="true" />
                      <span className="min-w-0 flex-1 truncate text-left">ออกจากระบบ</span>
                    </button>
                  </form>
                </li>
              </ul>
            </nav>
          </NavModeContext.Provider>
        </div>
      )}
    </dialog>
  );
}
