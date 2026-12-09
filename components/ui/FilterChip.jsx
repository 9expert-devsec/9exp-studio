// Filter chip (round 86, Figma component sheet 574:5): a pill with a label and a
// small count pill ("ทั้งหมด 1"). Inactive = neutral border / surface; active =
// light brand-orange tint + orange border + orange text + orange-tinted count.
// No hooks: renders from server and client components. Pass `href` for a link
// (URL-state filters) or `onClick` for a button (client state, aria-pressed).

import Link from "next/link";

/** Class string for a chip (for a caller that renders its own element). */
export function filterChipClass(active, className = "") {
  return `inline-flex min-h-9 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border px-3.5 text-btn transition-colors focus-visible:outline-2 focus-visible:outline-brand-500 ${
    active ? "border-[#ff7a33] bg-[#fff1e8] text-[#c2410c] dark:bg-brand-500/15 dark:text-brand-300" : "border-line bg-card text-fg-muted hover:text-fg"
  } ${className}`;
}

/** The count pill inside a chip. */
export function ChipCount({ n, active }) {
  if (n == null) return null;
  return (
    <span
      className={`rounded-full px-1.5 text-caption font-semibold tabular-nums ${active ? "bg-brand-500/15 text-[#c2410c] dark:text-brand-300" : "bg-track text-fg-muted"}`}
    >
      {typeof n === "number" ? n.toLocaleString("en-US") : n}
    </span>
  );
}

/**
 * @param {{ active?: boolean, count?: number|null, href?: string, onClick?: () => void,
 *           children: React.ReactNode, className?: string }} props
 */
export default function FilterChip({ active = false, count = null, href, onClick, children, className = "", ...rest }) {
  const body = (
    <>
      {children}
      <ChipCount n={count} active={active} />
    </>
  );
  if (href) {
    return (
      <Link href={href} scroll={false} aria-current={active ? "true" : undefined} className={filterChipClass(active, className)} {...rest}>
        {body}
      </Link>
    );
  }
  return (
    <button type="button" aria-pressed={active} onClick={onClick} className={filterChipClass(active, className)} {...rest}>
      {body}
    </button>
  );
}
