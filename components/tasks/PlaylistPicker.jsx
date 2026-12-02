"use client";

// Post Playlist (round 62, YouTube wording): a chip picker in the สถานที่ถ่ายทำ
// style (components/tasks/LocationPicker.jsx). Pick an existing playlist (active
// ones, most-used first: lib/tasks/playlists.js playlistsForPicker) or type a new
// name + Enter — a new one is created when the task is saved. Several allowed.
// value: [{ id } | { name }] (lib/tasks/postWording.js normalizePlaylistEntries).

import { useId, useRef, useState } from "react";
import { ListVideo, Plus, X } from "lucide-react";
import { PLAYLISTS_MAX, PLAYLIST_NAME_MAX, cleanPlaylistName, playlistKey } from "@/lib/tasks/postWording";

const OPTIONS_MAX = 30;

/**
 * @param {{ id: string, value: ({ id: string } | { name: string })[], onChange: (next: object[]) => void,
 *           playlists?: { id: string, name: string, active: boolean, usedBy: number }[], error?: string }} props
 */
export default function PlaylistPicker({ id, value, onChange, playlists = [], error }) {
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const wrapRef = useRef(null);
  const inputRef = useRef(null);
  const listId = useId();

  const byId = new Map(playlists.map((p) => [p.id, p]));
  const list = Array.isArray(value) ? value : [];
  const nameOf = (e) => (e.id ? (byId.get(e.id)?.name ?? "Unknown playlist") : e.name);
  const keyOf = (e) => (e.id ? `id:${e.id}` : `new:${playlistKey(e.name)}`);
  const pickedNames = new Set(list.map((e) => playlistKey(nameOf(e))));
  const full = list.length >= PLAYLISTS_MAX;
  const typed = cleanPlaylistName(query);
  const q = typed.toLowerCase();

  const matches = playlists.filter((p) => p.active && !pickedNames.has(playlistKey(p.name)) && (!q || p.name.toLowerCase().includes(q))).slice(0, OPTIONS_MAX);
  const exists = playlists.some((p) => playlistKey(p.name) === q) || pickedNames.has(q);
  const options = [
    ...matches.map((p) => ({ type: "pick", key: `p:${p.id}`, entry: { id: p.id }, label: p.name, count: p.usedBy })),
    ...(typed && !exists ? [{ type: "add", key: `a:${q}`, entry: { name: typed }, label: typed }] : []),
  ];

  const add = (entry) => {
    if (full || pickedNames.has(playlistKey(nameOf(entry)))) return;
    onChange([...list, entry]);
    setQuery("");
    setActive(-1);
    inputRef.current?.focus();
  };
  // Typed + Enter: an existing playlist with that name (any case), else a new one.
  const addTyped = () => {
    const hit = playlists.find((p) => playlistKey(p.name) === q);
    add(hit ? { id: hit.id } : { name: typed });
  };
  const remove = (entry) => {
    onChange(list.filter((e) => keyOf(e) !== keyOf(entry)));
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
      e.preventDefault();
      if (open && active >= 0) add(options[active].entry);
      else if (typed) addTyped();
    } else if (e.key === "Escape" && open) {
      e.preventDefault();
      e.stopPropagation();
      setOpen(false);
    } else if (e.key === "Backspace" && !query && list.length) {
      remove(list.at(-1));
    }
  };

  const optionId = (i) => `${listId}-opt-${i}`;
  return (
    <div className="flex flex-col gap-2">
      {list.length > 0 && (
        <ul className="flex flex-wrap gap-1.5" aria-label="Playlist ที่เลือก">
          {list.map((e) => (
            <li key={keyOf(e)} className="flex min-w-0 max-w-full items-center gap-1.5 rounded-full border border-line bg-card-inset py-0.5 pl-2 pr-0.5 text-sm">
              <ListVideo className="size-3.5 shrink-0 text-fg-muted" aria-hidden="true" />
              <span className="min-w-0 truncate text-fg">{nameOf(e)}</span>
              {!e.id && <span className="shrink-0 text-[11px] text-accent-fg">ใหม่</span>}
              <button
                type="button"
                onClick={() => remove(e)}
                aria-label={`ลบ ${nameOf(e)}`}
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
        <ListVideo className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-fg-muted" aria-hidden="true" />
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
          maxLength={PLAYLIST_NAME_MAX}
          placeholder={full ? `สูงสุด ${PLAYLISTS_MAX} playlist` : "เลือก หรือพิมพ์ชื่อ playlist ใหม่ แล้วกด Enter"}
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
          <ul id={listId} role="listbox" aria-label="Playlist" className="absolute inset-x-0 top-full z-20 mt-1 max-h-64 overflow-y-auto rounded-[12px] border border-line bg-card p-1 shadow-lg">
            {options.map((o, i) => (
              <li
                key={o.key}
                id={optionId(i)}
                role="option"
                aria-selected={i === active}
                tabIndex={-1}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => add(o.entry)}
                onMouseEnter={() => setActive(i)}
                className={`flex cursor-pointer items-center gap-2.5 rounded-[8px] px-2.5 py-2 text-sm ${i === active ? "bg-card-inset" : ""}`}
              >
                {o.type === "add" ? (
                  <>
                    <span aria-hidden="true" className="flex size-6 shrink-0 items-center justify-center rounded-full bg-accent-soft text-accent-fg">
                      <Plus className="size-3.5" />
                    </span>
                    <span className="min-w-0 truncate text-fg">
                      เพิ่ม playlist “<span className="font-semibold">{o.label}</span>”
                    </span>
                  </>
                ) : (
                  <>
                    <ListVideo className="size-4 shrink-0 text-fg-muted" aria-hidden="true" />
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
