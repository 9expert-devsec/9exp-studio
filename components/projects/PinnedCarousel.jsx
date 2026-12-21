"use client";

// The featured (pinned) row on /projects: the drag-to-reorder board plus, from lg,
// round arrows on its left / right edge. An arrow shows only while there is more to
// scroll that way; each click moves one card.

import { useEffect, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import SortableBoard from "./SortableBoard";

const VISIBLE = 2; // cards visible from lg (pinnedRowStyles.js)
const EDGE_PX = 4; // sub-pixel widths: this close to an edge counts as the edge

function Arrow({ side, onClick }) {
  const Icon = side === "prev" ? ChevronLeft : ChevronRight;
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={side === "prev" ? "Previous pinned projects" : "Next pinned projects"}
      className={`absolute top-1/2 z-10 hidden size-10 -translate-y-1/2 items-center justify-center rounded-full border border-line bg-card text-fg shadow-lg transition-colors hover:bg-card-inset focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-500 lg:flex ${
        side === "prev" ? "left-0 -translate-x-1/2" : "right-0 translate-x-1/2"
      }`}
    >
      <Icon className="size-5" aria-hidden="true" />
    </button>
  );
}

/**
 * @param {{ items: { id: string, node: import("react").ReactNode }[], pinOrder: string[], canReorder: boolean }} props
 *   pinOrder = every pinned project id in order, also the ones not shown (fullOrder)
 */
export default function PinnedCarousel({ items, pinOrder, canReorder }) {
  const [row, setRow] = useState(null); // the scroll container
  const [more, setMore] = useState({ prev: false, next: false });
  const count = items.length;

  useEffect(() => {
    if (!row) return;
    const update = () => {
      const prev = row.scrollLeft > EDGE_PX;
      const next = row.scrollLeft + row.clientWidth < row.scrollWidth - EDGE_PX;
      setMore((m) => (m.prev === prev && m.next === next ? m : { prev, next }));
    };
    const observer = new ResizeObserver(update); // also fires once on observe
    observer.observe(row);
    row.addEventListener("scroll", update, { passive: true });
    return () => {
      observer.disconnect();
      row.removeEventListener("scroll", update);
    };
  }, [row, count]);

  const scrollByCard = (dir) => {
    const [a, b] = row.children;
    if (!a || !b) return;
    const smooth = !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    row.scrollBy({ left: dir * (b.offsetLeft - a.offsetLeft), behavior: smooth ? "smooth" : "auto" });
  };

  return (
    <div className="relative">
      <SortableBoard
        kind="pins"
        layout="pins"
        label="Pinned projects"
        items={items}
        fullOrder={pinOrder}
        canReorder={canReorder}
        touchHandle
        outerRef={setRow}
      />
      {count > VISIBLE && more.prev && <Arrow side="prev" onClick={() => scrollByCard(-1)} />}
      {count > VISIBLE && more.next && <Arrow side="next" onClick={() => scrollByCard(1)} />}
    </div>
  );
}
