"use client";

import { usePathname } from "next/navigation";
import NavItem from "./NavItem";
import { FULL_ACCESS_ITEMS } from "./nav";

// Client wrapper so a full-access item (Team Management, round 65: Reports) shows
// its active state for any path under its prefix. Rendered by the server-side
// FullAccessNavItems only for superadmin / manager. `which`: "team" | "reports".
export default function TeamNavLink({ which = "team" }) {
  const pathname = usePathname();
  const item = FULL_ACCESS_ITEMS[which];
  const active = pathname === item.activePrefix || pathname.startsWith(`${item.activePrefix}/`);
  return <NavItem item={item} active={active} />;
}
