"use client";

// Drag to reorder (Asana-style) for content cards (project Content tab), task
// cards (one content) and the viewer's pinned projects (/projects featured row).
// The WHOLE card is the drag target; every link, button and menu inside keeps working on a normal click:
//   - mouse/pen: a drag starts only after moving 6px (a click never drags);
//   - touch: long-press 200ms (5px tolerance), so swiping still scrolls;
//   - keyboard: focus the card itself, Space/Enter to lift, arrows, Space to drop.
// Events from inside dialogs, menus and form fields — and from portals (React
// bubbles portal events through the tree) — never start a drag, and the click that
// ends a drag is swallowed so it can't open a link.
//
// Saving: ONE server action per drop with the container's FULL ordered id list
// (`fullOrder`: on the Content tab a card shows 3 tasks but the list is all of
// them). Optimistic: the new order shows at once and rolls back with an error
// toast if the save fails. Server props win again after the refresh.
//
// Round 87 (mobile): `touchHandle` — on touch, a long-press starts a drag only on
// an element marked [data-drag-handle] inside the card (the content card header,
// the task card's ⠿), so scrolling, swiping and taps elsewhere never lift a card;
// with no handle in a card, touch never drags it. Mouse / pen / keyboard as before.
// `layout="swipe"`: a horizontal snap row below md (cards ~80% wide, the next one
// peeking), the 3-column grid from md. `layout="pins"`: one horizontal row that
// scrolls sideways (pinnedRowStyles.js); its scroll-snap is off while dragging, so
// dnd-kit's auto-scroll can reach the off-screen cards. DragHandle renders the ⠿
// only while the board is draggable (DragContext).
//
// Not draggable when `canReorder` is false (no permission), or `blockedReason` is
// set (search/status filter or a due-date sort shows a partial/other order) —
// then each card carries a tooltip saying why.

import { createContext, useContext, useRef, useState, useTransition } from "react";
import { GripVertical } from "lucide-react";
import {
  DndContext,
  DragOverlay,
  KeyboardSensor,
  PointerSensor,
  TouchSensor,
  closestCenter,
  useSensor,
  useSensors,
} from "@dnd-kit/core";
import {
  SortableContext,
  arrayMove,
  horizontalListSortingStrategy,
  rectSortingStrategy,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { reorderPinsAction } from "@/app/(app)/projects/actions";
import { reorderContentAction } from "@/app/(app)/projects/content-actions";
import { reorderTasksAction } from "@/app/(app)/projects/task-actions";
import { toast } from "@/components/ui/Toast";
import { PINNED_ITEM, PINNED_ROW } from "./pinnedRowStyles";

/** PointerSensor for mouse/pen only; touch is handled by TouchSensor (long-press). */
class MousePenSensor extends PointerSensor {
  static activators = [
    {
      eventName: "onPointerDown",
      handler: ({ nativeEvent: e }) => e.pointerType !== "touch" && e.isPrimary && e.button === 0,
    },
  ];
}

// Never start a drag from these (inside the card's DOM); [data-no-drag] marks a button that opts out.
const NO_DRAG = '[data-no-drag], dialog, [role="menu"], input, textarea, select, [contenteditable="true"]';

/** Wrap dnd-kit listeners so inner controls and portals keep their own events. */
function guard(listeners, touchHandle) {
  if (!listeners) return {};
  return Object.fromEntries(
    Object.entries(listeners).map(([name, fn]) => [
      name,
      (e) => {
        const t = e.target;
        if (!(t instanceof Element) || !e.currentTarget.contains(t)) return; // portal content
        if (t.closest(NO_DRAG)) return;
        if (touchHandle && e.type === "touchstart" && !t.closest("[data-drag-handle]")) return;
        if (e.type === "keydown" && t !== e.currentTarget) return; // Space/Enter on an inner button
        // Nested boards (task cards inside a draggable content card): the innermost wins.
        if (e.nativeEvent.studioSortableClaimed) return;
        e.nativeEvent.studioSortableClaimed = true;
        fn(e);
      },
    ])
  );
}

const LAYOUT = {
  list: { Outer: "ul", Item: "li", outer: "flex flex-col gap-4", strategy: verticalListSortingStrategy, radius: "rounded-[16px]", item: "" },
  grid: { Outer: "div", Item: "div", outer: "grid gap-3 md:grid-cols-3", strategy: rectSortingStrategy, radius: "rounded-[14px]", item: "" },
  swipe: {
    Outer: "div",
    Item: "div",
    outer: "max-md:swipe-row swipe-pad-card snap-x snap-mandatory gap-3 md:grid md:grid-cols-3",
    strategy: rectSortingStrategy,
    radius: "rounded-[14px]",
    item: "w-[80%] shrink-0 snap-start md:w-auto",
  },
  pins: {
    Outer: "div",
    Item: "div",
    outer: PINNED_ROW,
    snap: "snap-x snap-mandatory", // only while nothing is dragged
    strategy: horizontalListSortingStrategy,
    radius: "rounded-[24px]",
    item: PINNED_ITEM,
  },
};

/** Is the enclosing board draggable right now? (the ⠿ handle shows only then) */
const DragContext = createContext(false);

/** Round 87: the ⠿ handle (touch long-press target); nothing when the board isn't draggable. */
export function DragHandle({ className = "" }) {
  const on = useContext(DragContext);
  if (!on) return null;
  return (
    <span
      data-drag-handle=""
      aria-hidden="true"
      className={`-m-1 flex size-7 shrink-0 cursor-grab touch-none items-center justify-center rounded-[8px] text-fg-muted [-webkit-touch-callout:none] ${className}`}
    >
      <GripVertical className="size-4" />
    </span>
  );
}

function SortableItem({ id, Item, radius, itemClass, touchHandle, children }) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id });
  const style = { transform: CSS.Translate.toString(transform), transition };
  return (
    <Item
      ref={setNodeRef}
      style={style}
      {...attributes}
      role={undefined}
      aria-roledescription="draggable card"
      {...guard(listeners, touchHandle)}
      onDragStart={(e) => e.preventDefault() /* no native link/image drag */}
      className={`relative min-w-0 cursor-grab touch-manipulation outline-none ${itemClass} focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-500 ${radius}`}
    >
      {isDragging ? (
        // Placeholder gap where the card will land (keeps the card's size).
        <div className={`h-full border-2 border-dashed border-brand-500/60 bg-accent-soft/40 ${radius}`}>
          <div className="invisible" aria-hidden="true">
            {children}
          </div>
        </div>
      ) : (
        children
      )}
    </Item>
  );
}

/**
 * @param {{ items: { id: string, node: import("react").ReactNode }[],
 *           fullOrder?: string[], kind: "content" | "tasks" | "pins", projectId?: string, contentId?: string,
 *           canReorder: boolean, blockedReason?: string | null, layout?: "list" | "grid" | "swipe" | "pins", label: string,
 *           touchHandle?: boolean, outerRef?: import("react").Ref<HTMLElement> }} props
 *   projectId: not used by "pins" · outerRef: the row / list element
 */
export default function SortableBoard({
  items,
  fullOrder,
  kind,
  projectId,
  contentId,
  canReorder,
  blockedReason = null,
  layout = "grid",
  label,
  touchHandle = false,
  outerRef,
}) {
  const L = LAYOUT[layout];
  const serverIds = items.map((i) => i.id);
  const serverKey = `${serverIds.join(",")}|${(fullOrder ?? []).join(",")}`;
  const [state, setState] = useState({ key: serverKey, ids: null });
  // New server data (after a refresh) replaces any optimistic order.
  if (state.key !== serverKey) setState({ key: serverKey, ids: null });
  const ids = state.key === serverKey && state.ids ? state.ids : serverIds;

  const [activeId, setActiveId] = useState(null);
  const outerClass = L.snap && !activeId ? `${L.outer} ${L.snap}` : L.outer;
  const [, startTransition] = useTransition();
  const justDragged = useRef(false);
  const nodeById = new Map(items.map((i) => [i.id, i.node]));

  const sensors = useSensors(
    useSensor(MousePenSensor, { activationConstraint: { distance: 6 } }),
    // Round 87: 250ms long-press (5px tolerance) — a swipe / scroll moves first and wins.
    useSensor(TouchSensor, { activationConstraint: { delay: 250, tolerance: 5 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates })
  );

  const draggable = canReorder && !blockedReason && ids.length > 1;
  if (!draggable) {
    return (
      <L.Outer ref={outerRef} className={outerClass} aria-label={label}>
        {ids.map((id) => (
          <L.Item key={id} className={`min-w-0 ${L.item}`} title={canReorder && blockedReason ? blockedReason : undefined}>
            {nodeById.get(id)}
          </L.Item>
        ))}
      </L.Outer>
    );
  }

  const endDrag = () => {
    setActiveId(null);
    document.body.style.cursor = "";
    // The click that follows pointerup must not open a link inside the card.
    setTimeout(() => {
      justDragged.current = false;
    }, 0);
  };

  const onDragEnd = ({ active, over }) => {
    endDrag();
    if (!over || active.id === over.id) return;
    const before = ids;
    const next = arrayMove(ids, ids.indexOf(active.id), ids.indexOf(over.id));
    // Full list: the visible items take their new order in the slots they occupy.
    const all = fullOrder?.length ? fullOrder : before;
    const visible = new Set(next);
    let k = 0;
    const full = all.map((id) => (visible.has(id) ? next[k++] : id));

    setState({ key: serverKey, ids: next }); // optimistic
    startTransition(async () => {
      const res =
        kind === "pins"
          ? await reorderPinsAction(full)
          : kind === "content"
            ? await reorderContentAction(projectId, full)
            : await reorderTasksAction(projectId, contentId, full);
      if (!res?.ok) {
        setState({ key: serverKey, ids: before }); // roll back
        toast(res?.error ?? "Couldn't save the new order.", { tone: "error" });
      }
    });
  };

  return (
    <DragContext.Provider value>
    <DndContext
      sensors={sensors}
      collisionDetection={closestCenter}
      onDragStart={({ active }) => {
        justDragged.current = true;
        setActiveId(active.id);
        document.body.style.cursor = "grabbing";
      }}
      onDragEnd={onDragEnd}
      onDragCancel={endDrag}
    >
      <SortableContext items={ids} strategy={L.strategy}>
        <L.Outer
          ref={outerRef}
          className={outerClass}
          aria-label={label}
          onClickCapture={(e) => {
            if (justDragged.current) {
              e.preventDefault();
              e.stopPropagation();
            }
          }}
        >
          {ids.map((id) => (
            <SortableItem key={id} id={id} Item={L.Item} radius={L.radius} itemClass={L.item} touchHandle={touchHandle}>
              {nodeById.get(id)}
            </SortableItem>
          ))}
        </L.Outer>
      </SortableContext>
      <DragOverlay>
        {activeId ? (
          // The lifted card (a visual copy; not interactive, hidden from AT).
          <div aria-hidden="true" inert className={`cursor-grabbing opacity-95 shadow-2xl ring-1 ring-brand-500/40 rotate-1 ${L.radius}`}>
            {nodeById.get(activeId)}
          </div>
        ) : null}
      </DragOverlay>
    </DndContext>
    </DragContext.Provider>
  );
}
