"use client";

import { Suspense, useCallback, useRef, useState } from "react";
import Link from "next/link";
import { Menu, Settings } from "lucide-react";
import StudioLogo from "@/components/brand/StudioLogo";
import GlobalSearch from "@/components/search/GlobalSearch";
import NotificationBell from "@/components/notifications/NotificationBell";
import IconButton from "@/components/ui/IconButton";
import MobileMenu, { MOBILE_MENU_ID } from "./MobileMenu";
import { ActiveNavItems, NavItems, RouteChangeEffect, RouteMarker } from "./PathnameBits";
import ThemeToggle from "./ThemeToggle";
import { ACCOUNT_ITEM, NAV_ITEMS } from "./nav";

// App shell from the confirmed Figma frames (Projects · Light 40:6 / · Dark 39:6).
//
// Desktop (lg+): floating navy panel, fixed 16px from top/left/bottom, 260 wide,
// radius 22, nav-border + nav-shadow. The main column starts at 16+260+16 = 292px.
// Round 86 — below lg (mobile + tablet): a 56px sticky top bar (☰ · logo | search ·
// bell · avatar) and the full-screen menu drawer (MobileMenu.jsx). No bottom nav.
// Nested pages swap the top bar for PageHeader's sub-page header.
// Round 87: project pages pin the shell below lg too — the page's own top
// (sub-page header, project card, tabs) stays put and its content scrolls inside
// #project-scroll; every other page keeps window scrolling on mobile. Round 91:
// pinned + sub-page modes come from the route (RouteMarker), see lib/shell/routeMode.js.
//
// Session-dependent parts arrive as server-rendered slots wrapped in <Suspense>
// by app/(app)/layout.js: `teamSlot` (Reports + Team Management, full access only) and
// `userMenuSlot` (account pill + dropdown).
//
// The pathname is read only inside <Suspense> (components/shell/PathnameBits.jsx):
// on dynamic routes like /projects/[id] it is request-time data under cacheComponents.
//
// Pinned pages (round 52): a page whose content carries `data-pinned-shell` (the
// project layout) turns the shell into a full-height column on lg+ — the window
// never scrolls, the top bar and the page's own header stay put, and the page
// scrolls inside its own container (lg:has-[[data-pinned-shell]]:… below). Every other page keeps
// normal window scrolling; below lg everything scrolls the window as before.

const ACCOUNT_ITEMS = [ACCOUNT_ITEM];

export default function AppShell({ children, teamSlot, userMenuSlot, mobileAvatarSlot, mobileUserSlot, signOutAction }) {
  const [open, setOpen] = useState(false);
  const close = useCallback(() => setOpen(false), []);
  const hamburgerRef = useRef(null);

  return (
    // Round 54: max-h-dvh caps the pinned shell. It is a flex-1 item (basis 0) of the
    // auto-height <body class="flex flex-col">, so h-dvh alone lost to the flex
    // basis and the shell grew to its content (window scrolled, #project-scroll didn't).
    <div className="group/shell flex min-h-dvh flex-1 bg-page text-fg dark:[color-scheme:dark] lg:has-[[data-pinned-shell]]:h-dvh lg:has-[[data-pinned-shell]]:max-h-dvh lg:has-[[data-pinned-shell]]:overflow-hidden max-lg:has-[[data-route-pinned]]:h-dvh max-lg:has-[[data-route-pinned]]:max-h-dvh max-lg:has-[[data-route-pinned]]:overflow-hidden">
      {/* Close the drawer on any route change (link, back/forward). */}
      <Suspense fallback={null}>
        <RouteChangeEffect onRouteChange={close} />
      </Suspense>

      {/* Floating navbar (lg+): navy in both themes. Below lg: MobileMenu. */}
      <aside
        id="app-sidebar"
        aria-label="Main navigation"
        className="fixed bottom-4 left-4 top-4 z-40 hidden w-[260px] flex-col overflow-hidden rounded-[22px] border border-nav-border bg-nav-bg shadow-nav lg:flex"
      >
        <div className="relative flex shrink-0 justify-center px-5 py-2.5">
          <StudioLogo size="nav" />
        </div>

        <nav className="min-h-0 flex-1 overflow-y-auto px-3 pb-4">
          <ul className="flex flex-col gap-1 [@media(max-height:860px)]:gap-0.5">
            <Suspense fallback={<NavItems items={NAV_ITEMS} />}>
              <ActiveNavItems items={NAV_ITEMS} />
            </Suspense>
            {teamSlot}
          </ul>
          <hr className="mt-3 border-0 border-t border-nav-divider" />
          <ul className="mt-3 flex flex-col gap-1">
            <Suspense fallback={<NavItems items={ACCOUNT_ITEMS} />}>
              <ActiveNavItems items={ACCOUNT_ITEMS} />
            </Suspense>
          </ul>
        </nav>
      </aside>

      <MobileMenu open={open} setOpen={setOpen} openerRef={hamburgerRef} teamSlot={teamSlot} userCardSlot={mobileUserSlot} signOutAction={signOutAction} />

      <div className="flex min-w-0 flex-1 flex-col lg:pl-[292px] lg:has-[[data-pinned-shell]]:min-h-0 max-lg:has-[[data-route-pinned]]:min-h-0">
        {/* lg+: the desktop header row. < lg: the mobile top bar (☰ · logo | search ·
            bell · avatar), hidden on a nested page — its PageHeader renders the
            sub-page header instead. Round 91: which pages that are comes from the
            ROUTE (RouteMarker in <main>), not from a page's markup. */}
        <header className="sticky top-0 z-20 border-b border-line bg-page/90 px-4 backdrop-blur group-has-[[data-route-subpage]]/shell:max-lg:hidden md:px-[26px] lg:border-b-0 lg:pt-4">
          <div className="flex h-14 items-center gap-2 lg:h-10 lg:gap-3">
            <button
              ref={hamburgerRef}
              type="button"
              onClick={() => setOpen(true)}
              aria-label="Open menu"
              aria-controls={MOBILE_MENU_ID}
              aria-expanded={open}
              className="-ml-1 flex size-10 shrink-0 items-center justify-center rounded-full text-fg hover:bg-control focus-visible:outline-2 focus-visible:outline-brand-500 lg:hidden"
            >
              <Menu className="size-6" aria-hidden="true" />
            </button>
            <Link href="/" aria-label="9Expert studio — Dashboard" className="shrink-0 rounded focus-visible:outline-2 focus-visible:outline-brand-500 lg:hidden">
              <StudioLogo size="sm" tone="auto" />
            </Link>

            <div className="ml-auto flex items-center gap-2 lg:gap-1.5">
              {/* Round 82: Global Search (command palette) replaced the disabled Search button. */}
              <GlobalSearch />
              {/* Round 83: notifications (bell + panel, real-time via the live marker). */}
              <NotificationBell />
              <span className="hidden items-center gap-1.5 lg:flex">
                <IconButton icon={Settings} label="Account settings" href="/account" />
                <ThemeToggle />
                {userMenuSlot}
              </span>
              <span className="flex lg:hidden">{mobileAvatarSlot}</span>
            </div>
          </div>
        </header>

        <main className="flex-1 px-4 pb-[26px] pt-4 md:px-[26px] lg:pt-[22px] lg:has-[[data-pinned-shell]]:flex lg:has-[[data-pinned-shell]]:min-h-0 lg:has-[[data-pinned-shell]]:flex-col lg:has-[[data-pinned-shell]]:pb-0 max-lg:has-[[data-route-pinned]]:flex max-lg:has-[[data-route-pinned]]:min-h-0 max-lg:has-[[data-route-pinned]]:flex-col max-lg:has-[[data-route-pinned]]:pb-0">
          <Suspense fallback={null}>
            <RouteMarker />
          </Suspense>
          {children}
        </main>
      </div>
    </div>
  );
}
