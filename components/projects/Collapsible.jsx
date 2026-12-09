"use client";

// Round 87: a content card that folds below lg (Figma 580:662). Desktop (lg+)
// always shows the body, as before. The state is pure UI (not URL); the chevron
// is a real button (aria-expanded / aria-controls).

import { createContext, useContext, useId, useState } from "react";
import { ChevronRight } from "lucide-react";

const Ctx = createContext({ open: true, toggle: () => {}, id: "" });

export function Collapsible({ defaultOpen = true, children }) {
  const [open, setOpen] = useState(defaultOpen);
  const id = useId();
  return <Ctx.Provider value={{ open, toggle: () => setOpen((v) => !v), id }}>{children}</Ctx.Provider>;
}

/** The chevron (› folded / ⌄ open), mobile / tablet only. */
export function CollapseToggle({ label }) {
  const { open, toggle, id } = useContext(Ctx);
  return (
    <button
      type="button"
      onClick={toggle}
      aria-expanded={open}
      aria-controls={id}
      aria-label={`${open ? "Collapse" : "Expand"} ${label}`}
      className="-ml-1.5 flex size-9 shrink-0 items-center justify-center rounded-[10px] text-fg-muted hover:bg-card focus-visible:outline-2 focus-visible:outline-brand-500 lg:hidden"
    >
      <ChevronRight className={`size-5 transition-transform ${open ? "rotate-90" : ""}`} aria-hidden="true" />
    </button>
  );
}

/** The body: hidden below lg while folded; always shown on desktop. */
export function CollapseBody({ children }) {
  const { open, id } = useContext(Ctx);
  return (
    <div id={id} className={open ? "" : "max-lg:hidden"}>
      {children}
    </div>
  );
}
