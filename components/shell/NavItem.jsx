import Link from "next/link";

// No hooks here, so this renders from both server and client components.
// Figma nav item: 44px tall, radius 12, padding 8/12, gap 12, 20px icon,
// 14px/20px medium label in nav-fg, truncating with an ellipsis.

// Round 74: 40px on short screens (≤ 860px tall) so the whole nav fits a 768px
// laptop without scrolling; it scrolls (thin app scrollbar) only below that.
const base =
  "flex h-11 items-center gap-3 rounded-xl px-3 py-2 text-sm font-medium leading-5 transition-colors [@media(max-height:860px)]:h-10";

// Round 86 (mobile drawer, components/shell/navMode.js): `replace` navigation,
// a `badge` count on the right (orange pill), `tall` 46px rows.
export default function NavItem({ item, active = false, onNavigate, replace = false, badge = 0, tall = false }) {
  const Icon = item.icon;
  const height = tall ? "h-[46px] [@media(max-height:860px)]:h-[46px]" : "";

  // Not built yet: same look as a normal item, but not a link (and never a 404).
  if (!item.href) {
    return (
      <li>
        <span
          aria-disabled="true"
          title="Coming soon"
          className={`${base} cursor-not-allowed text-nav-fg`}
        >
          <Icon className="size-5 shrink-0" aria-hidden="true" />
          <span className="min-w-0 flex-1 truncate">{item.label}</span>
        </span>
      </li>
    );
  }

  return (
    <li>
      <Link
        href={item.href}
        onClick={onNavigate}
        replace={replace}
        aria-current={active ? "page" : undefined}
        className={`${base} ${height} focus-visible:outline-2 focus-visible:outline-brand-500 ${
          active
            ? "rounded-[9px] bg-nav-active-bg text-nav-fg-active"
            : "text-nav-fg hover:bg-white/[0.04]"
        }`}
      >
        <Icon className={`size-5 shrink-0 ${active ? "text-brand-500" : ""}`} aria-hidden="true" />
        <span className="min-w-0 flex-1 truncate">{item.label}</span>
        {badge > 0 && (
          <span className="shrink-0 rounded-full bg-brand-500 px-2 py-0.5 text-caption font-semibold tabular-nums text-white">
            <span className="sr-only">รอ </span>
            {badge > 99 ? "99+" : badge}
          </span>
        )}
      </Link>
    </li>
  );
}
