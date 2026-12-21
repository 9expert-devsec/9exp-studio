// Layout of the featured (pinned) row on /projects — shared by the board
// (SortableBoard layout "pins") and the page's loading skeleton, so they can't
// drift apart. No "use client": the server page reads these strings too.

/**
 * One horizontal row. Below lg: the swipe row. From lg: exactly 2 cards visible,
 * the rest by scrolling sideways. The 6px padding (cancelled by the negative
 * margin, so sizes don't change) keeps the cards' focus outlines from being clipped.
 */
export const PINNED_ROW =
  "flex gap-4 -my-1.5 py-1.5 max-lg:swipe-row swipe-pad-page lg:-mx-1.5 lg:overflow-x-auto lg:overscroll-x-contain lg:px-1.5 lg:scroll-px-1.5 lg:no-scrollbar";

/** One card's slot: 85% below lg, half of the row (minus the gap) from lg. */
export const PINNED_ITEM = "w-[85%] shrink-0 snap-start lg:w-[calc((100%-1rem)/2)]";
