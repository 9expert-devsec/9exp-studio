"use client";

// สถานที่ถ่ายทำ (round 59, Production · Figma 208:185 "Location"): an assign-style
// chip picker in the same style as MultiPersonPicker. Type a name + Enter, or pick
// a suggestion (locations already used on other Production tasks, most-used first:
// queries.js loadTaskDrawer `locationSuggestions`, lib/tasks/production.js
// rankLocations). Each chip has ×; Backspace on an empty box removes the last one.
// Names are de-duplicated case-insensitively. The save requires ≥ 1
// (lib/tasks/production.js readProductionLocations). Field label id: `${id}-label`.

import { useId, useRef, useState } from "react";
import { MapPin, Plus, X } from "lucide-react";
import { LOCATIONS_MAX, LOCATION_NAME_MAX, cleanLocation, locationKey } from "@/lib/tasks/production";

const OPTIONS_MAX = 30;

/**
 * @param {{ id: string, value: string[], onChange: (next: string[]) => void,
 *           suggestions?: { label: string, count: number }[], error?: string }} props
 */
export default function LocationPicker({ id, value, onChange, suggestions = [], error }) {
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const wrapRef = useRef(null);
  const inputRef = useRef(null);
  const listId = useId();

  const list = Array.isArray(value) ? value : [];
  const picked = new Set(list.map(locationKey));
  const full = list.length >= LOCATIONS_MAX;
  const typed = cleanLocation(query);
  const q = typed.toLowerCase();

  const matches = suggestions.filter((s) => !picked.has(locationKey(s.label)) && (!q || s.label.toLowerCase().includes(q))).slice(0, OPTIONS_MAX);
  const exact = matches.some((s) => locationKey(s.label) === q) || picked.has(q);
  const options = [
    ...matches.map((s) => ({ type: "pick", key: `s:${locationKey(s.label)}`, label: s.label, count: s.count })),
    ...(typed && !exact ? [{ type: "add", key: `a:${q}`, label: typed }] : []),
  ];

  const add = (label) => {
    const name = cleanLocation(label).slice(0, LOCATION_NAME_MAX);
    if (!name || full || picked.has(locationKey(name))) return;
    onChange([...list, name]);
    setQuery("");
    setActive(-1);
    inputRef.current?.focus();
  };
  const remove = (name) => {
    onChange(list.filter((x) => locationKey(x) !== locationKey(name)));
    inputRef.current?.focus();
  };

  const onKeyDown = (e) => {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setOpen(true);
      setActive((i) => (options.length ? (i + 1) % options.length : -1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActive((i) => (options.length ? (i - 1 + options.length) % options.length : -1));
    } else if (e.key === "Enter") {
      e.preventDefault(); // never submit the drawer form from this box
      if (open && active >= 0) add(options[active].label);
      else if (typed) add(typed);
    } else if (e.key === "Escape" && open) {
      e.preventDefault();
      e.stopPropagation(); // don't close the drawer
      setOpen(false);
    } else if (e.key === "Backspace" && !query && list.length) {
      remove(list.at(-1));
    }
  };

  const optionId = (i) => `${listId}-opt-${i}`;
  return (
    <div className="flex flex-col gap-2">
      {list.length > 0 && (
        <ul className="flex flex-wrap gap-1.5" aria-label="สถานที่ที่เลือก">
          {list.map((name) => (
            <li key={locationKey(name)} className="flex min-w-0 max-w-full items-center gap-1.5 rounded-full border border-line bg-card-inset py-0.5 pl-2 pr-0.5 text-sm">
              <MapPin className="size-3.5 shrink-0 text-fg-muted" aria-hidden="true" />
              <span className="min-w-0 truncate text-fg">{name}</span>
              <button
                type="button"
                onClick={() => remove(name)}
                aria-label={`ลบ ${name}`}
                className="flex size-6 shrink-0 items-center justify-center rounded-full text-fg-muted transition-colors hover:bg-card hover:text-fg focus-visible:outline-2 focus-visible:outline-brand-500"
              >
                <X className="size-3.5" aria-hidden="true" />
              </button>
            </li>
          ))}
        </ul>
      )}
      <div
        ref={wrapRef}
        className="relative"
        onBlur={(e) => {
          if (!wrapRef.current?.contains(e.relatedTarget)) setOpen(false);
        }}
      >
        <MapPin className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-fg-muted" aria-hidden="true" />
        <input
          ref={inputRef}
          id={id}
          type="text"
          role="combobox"
          aria-autocomplete="list"
          aria-expanded={open && !full && options.length > 0}
          aria-controls={listId}
          aria-activedescendant={open && active >= 0 ? optionId(active) : undefined}
          aria-labelledby={`${id}-label`}
          aria-describedby={`${id}-error`}
          aria-invalid={!!error || undefined}
          disabled={full}
          value={query}
          maxLength={LOCATION_NAME_MAX}
          placeholder={full ? `สูงสุด ${LOCATIONS_MAX} แห่ง` : "พิมพ์ชื่อสถานที่ แล้วกด Enter"}
          onChange={(e) => {
            setQuery(e.target.value);
            setOpen(true);
            setActive(-1);
          }}
          onFocus={() => setOpen(true)}
          onClick={() => setOpen(true)}
          onKeyDown={onKeyDown}
          autoComplete="off"
          className={`min-h-11 w-full rounded-[10px] border bg-card py-2 pl-9 pr-3 text-sm text-fg outline-none placeholder:text-fg-muted focus:border-brand-500 focus:ring-1 focus:ring-brand-500 disabled:opacity-60 ${
            error ? "border-danger" : "border-line"
          }`}
        />
        {open && !full && options.length > 0 && (
          <ul id={listId} role="listbox" aria-label="สถานที่" className="absolute inset-x-0 top-full z-20 mt-1 max-h-64 overflow-y-auto rounded-[12px] border border-line bg-card p-1 shadow-lg">
            {options.map((o, i) => (
              <li
                key={o.key}
                id={optionId(i)}
                role="option"
                aria-selected={i === active}
                tabIndex={-1}
                onMouseDown={(e) => e.preventDefault() /* keep focus in the input */}
                onClick={() => add(o.label)}
                onMouseEnter={() => setActive(i)}
                className={`flex cursor-pointer items-center gap-2.5 rounded-[8px] px-2.5 py-2 text-sm ${i === active ? "bg-card-inset" : ""}`}
              >
                {o.type === "add" ? (
                  <>
                    <span aria-hidden="true" className="flex size-6 shrink-0 items-center justify-center rounded-full bg-accent-soft text-accent-fg">
                      <Plus className="size-3.5" />
                    </span>
                    <span className="min-w-0 truncate text-fg">
                      เพิ่ม “<span className="font-semibold">{o.label}</span>”
                    </span>
                  </>
                ) : (
                  <>
                    <MapPin className="size-4 shrink-0 text-fg-muted" aria-hidden="true" />
                    <span className="min-w-0 flex-1 truncate text-fg">{o.label}</span>
                    <span className="shrink-0 text-xs text-fg-muted">ใช้ {o.count} งาน</span>
                  </>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
