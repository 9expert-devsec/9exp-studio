import {
  Briefcase,
  ChartColumn,
  ClipboardCheck,
  FolderKanban,
  LayoutGrid,
  Library,
  ListChecks,
  Megaphone,
  Newspaper,
  Server,
  Settings,
  Users,
} from "lucide-react";

// Sidebar menu, in Figma order. `href: null` = not built yet: rendered as a
// non-link item (aria-disabled, "Coming soon" tooltip), never a 404.
export const NAV_ITEMS = [
  { label: "Dashboard", href: "/", icon: LayoutGrid },
  { label: "My Workspace", href: "/my-workspace", icon: Briefcase },
  { label: "Projects", href: "/projects", icon: FolderKanban },
  { label: "All Tasks", href: "/all-tasks", icon: ListChecks },
  { label: "Review Queue", href: "/review-queue", icon: ClipboardCheck }, // round 70
  { label: "Content Library", href: "/library", icon: Library }, // round 69
  { label: "Post Management", href: "/posts", icon: Megaphone }, // round 63: placeholder page
  { label: "Article Management", href: "/articles", icon: Newspaper }, // round 63
];

// Round 65: Reports and Team Management are rendered only for full access
// (superadmin / manager — SessionSlots FullAccessNavItems), after NAV_ITEMS;
// each is active for any path under its prefix. Pages and data check on the server.
export const REPORTS_ITEM = {
  label: "Reports",
  href: "/reports",
  activePrefix: "/reports",
  icon: ChartColumn,
};

export const TEAM_ITEM = {
  label: "Team Management",
  href: "/team/accounts",
  activePrefix: "/team",
  icon: Users,
};

// Round 71: ระบบ & API — SUPERADMIN only (not Manager), after Team Management.
export const SYSTEM_ITEM = {
  label: "System & API", // round 74 (was "ระบบ & API")
  href: "/system",
  activePrefix: "/system",
  icon: Server,
};

export const FULL_ACCESS_ITEMS = { reports: REPORTS_ITEM, team: TEAM_ITEM, system: SYSTEM_ITEM };

export const ACCOUNT_ITEM = { label: "Account", href: "/account", icon: Settings };
