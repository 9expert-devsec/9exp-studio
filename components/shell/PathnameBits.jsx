"use client";

import { useEffect } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import { routeMode } from "@/lib/shell/routeMode";
import NavItem from "./NavItem";
import { useNavMode } from "./navMode";

// The ONLY places the shell reads the pathname. Under cacheComponents, usePathname()
// suspends on routes with unknown dynamic params (e.g. /projects/[id]), so AppShell
// renders these inside <Suspense> and the rest of the shell stays prerendered.

const isActive = (pathname, href) => (href === "/" ? pathname === "/" : pathname.startsWith(href));

/** Static fallback / building block: nav items with an explicit (or no) active path. */
export function NavItems({ items, pathname = "", onNavigate }) {
  const mode = useNavMode();
  return items.map((item) => (
    <NavItem
      key={item.label}
      item={item}
      active={!!pathname && !!item.href && isActive(pathname, item.href)}
      onNavigate={onNavigate}
      replace={mode.replace}
      tall={mode.tall}
      badge={mode.badges?.[item.href] ?? 0}
    />
  ));
}

/** Nav items with the current route highlighted. */
export function ActiveNavItems({ items, onNavigate }) {
  const pathname = usePathname();
  return <NavItems items={items} pathname={pathname} onNavigate={onNavigate} />;
}

/** Calls `onRouteChange` whenever the pathname changes (closes the mobile drawer). */
export function RouteChangeEffect({ onRouteChange }) {
  const pathname = usePathname();
  useEffect(() => {
    onRouteChange();
  }, [pathname, onRouteChange]);
  return null;
}

/**
 * Round 91: the shell's mobile mode for the CURRENT route (lib/shell/routeMode.js),
 * as hidden marker elements the shell's CSS reads (has-[[data-route-…]]). Rendered
 * by the shell — never by a page — so a page Next keeps hidden after Back can't
 * leave a stale marker behind (the old [data-subpage-header] rule did).
 */
export function RouteMarker() {
  const { subpage, pinned } = routeMode(usePathname(), useSearchParams());
  return (
    <>
      {subpage && <span hidden data-route-subpage="" />}
      {pinned && <span hidden data-route-pinned="" />}
    </>
  );
}
