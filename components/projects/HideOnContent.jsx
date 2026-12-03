"use client";

// Round 73: the project header card is not shown on a Content page (detail and its
// sub-views) — the breadcrumb and the tabs stay pinned and the content moves up.
// The card (and its first-entry skeleton) is rendered once by the project layout,
// so the decision follows the URL here, in the same render as the navigation: no
// extra request, no flicker in the pinned top (rounds 54/55).

import { usePathname } from "next/navigation";
import { isContentDetailPath } from "@/lib/projects/routes";

export default function HideOnContent({ children }) {
  const pathname = usePathname();
  return isContentDetailPath(pathname) ? null : children;
}
