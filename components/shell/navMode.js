"use client";

// Round 86 — how nav items behave inside the mobile menu drawer:
//   replace  navigate with history.replace: the drawer pushed one history entry
//            while open (Back closes it), so a menu choice REPLACES that entry
//            instead of leaving a dead one behind
//   badges   { [href]: count } — e.g. Review Queue "waiting for me"
//   tall     46px rows (drawer) instead of the sidebar's 44 / 40px
// Read by the client nav components (ActiveNavItems, TeamNavLink); NavItem itself
// stays hook-free.

import { createContext, useContext } from "react";

export const NavModeContext = createContext({ replace: false, badges: {}, tall: false });
export const useNavMode = () => useContext(NavModeContext);
