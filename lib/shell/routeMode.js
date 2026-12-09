// Round 91 — which shell mode a route uses below lg, DERIVED from the URL (never
// from markup a page leaves behind: Next keeps a route you leave mounted but
// hidden, so a hidden page's [data-subpage-header] used to keep hiding the top
// bar after Back). Pure; read by the shell's RouteMarker on every render.
//   subpage  the page renders PageHeader's sub-page header (it has a breadcrumb),
//            so the shell hides its top bar
//   pinned   the project (tabs) layout: the shell is a full-height column and the
//            page scrolls inside #project-scroll
// Keep in step with the pages that pass `breadcrumb` to PageHeader.

const PROJECT = /^\/projects\/([^/]+)(\/.*)?$/;

/**
 * @param {string} pathname
 * @param {{ get: (key: string) => string | null } | null} [search]
 * @returns {{ subpage: boolean, pinned: boolean }}
 */
export function routeMode(pathname, search = null) {
  const p = String(pathname ?? "");
  const m = PROJECT.exec(p);
  const projectId = m && m[1] !== "new" ? m[1] : null;
  const rest = m?.[2] ?? "";
  return {
    subpage: p === "/projects/new" || !!projectId || p === "/system/history" || (p === "/review-queue" && !!search?.get("item")),
    // /projects/[id]/edit sits outside the (tabs) layout — not pinned.
    pinned: !!projectId && rest !== "/edit",
  };
}
