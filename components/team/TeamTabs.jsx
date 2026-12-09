"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const TABS = [
  { label: "Accounts", href: "/team/accounts" },
  { label: "Roles", href: "/team/roles" },
  { label: "Task Options", href: "/team/task-options" },
  { label: "Folder ID", href: "/team/folder-ids" }, // round 84
  { label: "การเชื่อมต่อ", href: "/team/integrations" }, // round 65
];

// Figma view-switcher style: `control` pill track; the selected tab is brand-500 with navy text.
export default function TeamTabs() {
  const pathname = usePathname();

  return (
    // Round 86: the pill row scrolls inside itself on a narrow screen (no page overflow at 390px).
    <nav aria-label="Team Management sections" className="no-scrollbar max-w-full overflow-x-auto">
      {/* Round 90: below lg separate pills (outlined; active = solid orange, white text). */}
      <ul className="inline-flex gap-1 rounded-full border border-control-line bg-control p-1 max-lg:gap-2 max-lg:border-0 max-lg:bg-transparent max-lg:p-0">
        {TABS.map((tab) => {
          const active = pathname.startsWith(tab.href);
          return (
            <li key={tab.href}>
              <Link
                href={tab.href}
                aria-current={active ? "page" : undefined}
                className={`inline-flex min-h-9 items-center whitespace-nowrap rounded-full px-4 text-sm font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-500 ${
                  active ? "bg-brand-500 text-navy max-lg:text-white" : "text-fg-muted hover:text-fg max-lg:border max-lg:border-line max-lg:bg-card max-lg:text-fg"
                }`}
              >
                {tab.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
