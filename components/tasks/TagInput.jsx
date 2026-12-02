"use client";

// Tags chip input (round 62: Post YouTube wording, Task Options → Tag Presets).
// Enter or comma adds the typed tag; pasting "a, b, c" splits into chips; each tag
// is trimmed, a leading "#" stripped, duplicates dropped case-insensitively, order
// kept (lib/tasks/postWording.js normalizeTags). × or Backspace on an empty box
// removes one. The server normalises again.

import { useRef, useState } from "react";
import { Hash, X } from "lucide-react";
import { TAGS_MAX, TAG_MAX, normalizeTags, splitTags, tagKey } from "@/lib/tasks/postWording";

/**
 * @param {{ id: string, value: string[], onChange: (next: string[]) => void,
 *           labelledBy?: string, describedBy?: string, invalid?: boolean }} props
 */
export default function TagInput({ id, value, onChange, labelledBy, describedBy, invalid }) {
  const [text, setText] = useState("");
  const inputRef = useRef(null);
  const list = Array.isArray(value) ? value : [];
  const full = list.length >= TAGS_MAX;

  const add = (raw) => {
    const next = normalizeTags([...list, ...splitTags(raw)]).slice(0, TAGS_MAX);
    if (next.length !== list.length) onChange(next);
    setText("");
  };
  const remove = (tag) => {
    onChange(list.filter((t) => tagKey(t) !== tagKey(tag)));
    inputRef.current?.focus();
  };

  return (
    <div
      onClick={() => inputRef.current?.focus()}
      className={`flex min-h-11 flex-wrap items-center gap-1.5 rounded-[10px] border bg-card px-2 py-1.5 focus-within:border-brand-500 focus-within:ring-1 focus-within:ring-brand-500 ${
        invalid ? "border-danger" : "border-line"
      }`}
    >
      {list.map((t) => (
        <span key={tagKey(t)} className="flex min-w-0 max-w-full items-center gap-1 rounded-full bg-card-inset py-0.5 pl-2 pr-0.5 text-sm text-fg">
          <span className="min-w-0 truncate">{t}</span>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              remove(t);
            }}
            aria-label={`ลบแท็ก ${t}`}
            className="flex size-6 shrink-0 items-center justify-center rounded-full text-fg-muted hover:bg-card hover:text-fg focus-visible:outline-2 focus-visible:outline-brand-500"
          >
            <X className="size-3.5" aria-hidden="true" />
          </button>
        </span>
      ))}
      <span className="flex min-w-32 flex-1 items-center gap-1">
        {list.length === 0 && <Hash className="size-4 shrink-0 text-fg-muted" aria-hidden="true" />}
        <input
          ref={inputRef}
          id={id}
          type="text"
          value={text}
          maxLength={TAG_MAX * 5}
          disabled={full}
          onChange={(e) => {
            const v = e.target.value;
            if (v.includes(",")) add(v); // comma = separator
            else setText(v);
          }}
          onPaste={(e) => {
            const pasted = e.clipboardData.getData("text");
            if (/[,\n]/.test(pasted)) {
              e.preventDefault();
              add(`${text}${pasted}`);
            }
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault(); // never submit the drawer form
              if (text.trim()) add(text);
            } else if (e.key === "Backspace" && !text && list.length) {
              remove(list.at(-1));
            }
          }}
          onBlur={() => text.trim() && add(text)}
          placeholder={full ? `สูงสุด ${TAGS_MAX} แท็ก` : list.length ? "" : "พิมพ์แท็ก แล้วกด Enter หรือ ,"}
          aria-labelledby={labelledBy}
          aria-describedby={describedBy}
          aria-invalid={invalid || undefined}
          autoComplete="off"
          className="min-h-8 min-w-0 flex-1 bg-transparent text-sm text-fg outline-none placeholder:text-fg-muted disabled:opacity-60"
        />
      </span>
    </div>
  );
}
