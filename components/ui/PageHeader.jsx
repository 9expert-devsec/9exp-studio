import { Fragment } from "react";
import Link from "next/link";
import { ChevronLeft } from "lucide-react";

/**
 * Page header used by every (app) page.
 *
 * Top-level menu pages (Dashboard, Account, Team Management and its tabs) pass NO
 * breadcrumb: only the title row renders. Nested pages pass a trail that starts at
 * the MENU name (linked) and ends with the current page (not linked); a back
 * chevron then appears, linking to the parent crumb.
 *
 * Back target (round 52) — derived from the trail itself, always a real link
 * (never history back): the nearest LINKED crumb above the current page. A last
 * crumb marked `tab: true` (e.g. "Content" / "Overview" / "Timeline" on a project)
 * is a tab OF the crumb before it, so the current page is that crumb and back
 * goes one level higher (Projects / <project> / Content → /projects).
 *
 * @example
 * // A future project detail page: "Projects / JavaScript Essentials"
 * <PageHeader
 *   breadcrumb={[
 *     { label: "Projects", href: "/projects" },
 *     { label: project.name },
 *   ]}
 *   title={project.name}
 *   actions={<Button icon={Plus}>Create content</Button>}
 * />
 *
 * Round 86 — below lg a page WITH a trail gets the mobile sub-page header instead
 * of the app top bar (round 91: AppShell hides its bar by the ROUTE, see
 * lib/shell/routeMode.js — add a new breadcrumb page there; `[data-subpage-header]`
 * is only a hook for tests now): ‹ back (same parent rule, a real link) · muted crumb line + bold page
 * title (ellipsis) · the page's "⋯" actions menu (`menu`, when it has one). The
 * desktop breadcrumb row and back chevron are lg+ only; the <h1> stays for screen
 * readers below lg (the header shows the title).
 *
 * @param {{
 *   title?: React.ReactNode,  // omit when the page renders its own <h1> (detail header card)
 *   breadcrumb?: { label: string, href?: string, tab?: boolean }[],
 *   actions?: React.ReactNode,
 *   menu?: React.ReactNode,   // round 86: the "⋯" menu for the mobile sub-page header
 *   inlineActions?: boolean,  // round 87: keep `actions` beside the title on mobile (small icon toggles)
 *   children?: React.ReactNode,
 * }} props
 */
export default function PageHeader({ title, breadcrumb, actions, menu, inlineActions = false, children }) {
  const trail = Array.isArray(breadcrumb) && breadcrumb.length > 0 ? breadcrumb : null;
  // Back goes to the nearest linked crumb above the current page (a trailing tab
  // crumb belongs to the page before it).
  const pageIndex = trail ? trail.length - 1 - (trail.at(-1)?.tab ? 1 : 0) : 0;
  const parentHref = trail
    ? trail
        .slice(0, pageIndex)
        .reverse()
        .find((c) => c.href)?.href
    : undefined;

  const backLink = parentHref && (
    <Link
      href={parentHref}
      aria-label="Back"
      className="-ml-1 flex size-8 shrink-0 items-center justify-center rounded-full text-fg hover:bg-control focus-visible:outline-2 focus-visible:outline-brand-500"
    >
      <ChevronLeft className="size-[17px]" aria-hidden="true" />
    </Link>
  );
  const mobileHeader = trail && (
    <SubPageHeader
      parentHref={parentHref}
      line={trail
        .slice(0, pageIndex)
        .map((c) => c.label)
        .join(" / ")}
      title={typeof title === "string" && title ? title : trail[pageIndex]?.label}
      menu={menu}
    />
  );
  // No title (e.g. a detail page whose own header card holds the <h1>): render just
  // the breadcrumb line, with the back chevron inline before it.
  const hasTitleRow = !!title || !!actions;

  return (
    <div className="flex flex-col gap-2.5">
      {mobileHeader}
      {trail && (
        <nav aria-label="Breadcrumb" className={`max-lg:hidden ${hasTitleRow ? "h-6" : "h-6 flex items-center gap-2"}`}>
          {!hasTitleRow && backLink}
          <ol className="flex min-w-0 flex-nowrap items-center gap-1 text-xs text-fg-muted">
            {trail.map((crumb, i) => {
              const last = i === trail.length - 1;
              return (
                <Fragment key={`${i}-${crumb.label}`}>
                  {i > 0 && <li aria-hidden="true">/</li>}
                  <li aria-current={last ? "page" : undefined}>
                    {!last && crumb.href ? (
                      <Link
                        href={crumb.href}
                        className="rounded hover:text-fg focus-visible:outline-2 focus-visible:outline-brand-500"
                      >
                        {crumb.label}
                      </Link>
                    ) : (
                      crumb.label
                    )}
                  </li>
                </Fragment>
              );
            })}
          </ol>
        </nav>
      )}

      {hasTitleRow && (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-3">
          {backLink && <span className="max-lg:hidden">{backLink}</span>}
          {title && (
            <h1 className={`min-w-0 flex-1 text-h1 text-fg ${inlineActions ? "" : "max-md:basis-full"} ${trail ? "max-lg:sr-only" : ""}`}>{title}</h1>
          )}
          {actions && <div className="ml-auto flex shrink-0 flex-wrap items-center gap-2">{actions}</div>}
        </div>
      )}

      {children}
    </div>
  );
}

/** Round 86: the mobile / tablet sub-page header (< lg), sticky, full bleed. */
function SubPageHeader({ parentHref, line, title, menu }) {
  return (
    <div
      data-subpage-header=""
      className="sticky top-0 z-20 -mx-4 -mt-4 flex h-14 shrink-0 items-center gap-2.5 border-b border-line bg-page/90 px-4 backdrop-blur md:-mx-[26px] md:px-[26px] lg:hidden"
    >
      {parentHref && (
        <Link
          href={parentHref}
          aria-label="Back"
          className="flex size-10 shrink-0 items-center justify-center rounded-[12px] border border-line bg-card text-fg hover:bg-card-inset focus-visible:outline-2 focus-visible:outline-brand-500"
        >
          <ChevronLeft className="size-5" aria-hidden="true" />
        </Link>
      )}
      <div className="min-w-0 flex-1">
        {line && <p className="truncate text-meta text-fg-muted">{line}</p>}
        <p className="truncate text-h3 text-fg" aria-hidden="true">
          {title}
        </p>
      </div>
      {menu && <div className="flex shrink-0 items-center">{menu}</div>}
    </div>
  );
}
