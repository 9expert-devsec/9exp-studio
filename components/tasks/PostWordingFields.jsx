"use client";

// Post "Wording Post" fields (round 62). Which fields show = the chosen Post
// Type's template (lib/tasks/postWording.js WORDING_TEMPLATES). The other
// templates' values stay in the form state and in the DB, hidden — switching the
// Post Type back shows them again. YouTube counters warn (never block).

import { useRef, useState } from "react";
import { Check, ChevronDown, Search, Sparkles, Tags } from "lucide-react";
import { FieldError, input, label } from "@/components/projects/ProjectForm";
import RichTextEditor from "@/components/ui/RichTextEditor";
import MsdbIcon from "@/components/tasks/MsdbIcon";
import PlaylistPicker from "@/components/tasks/PlaylistPicker";
import TagInput from "@/components/tasks/TagInput";
import { LINE_MAX, counter, groupPresets, mergeTags, tagKey, wordingFields } from "@/lib/tasks/postWording";

function Counter({ field, value }) {
  const c = counter(field, value);
  if (!c) return null;
  return (
    <span className={`text-xs tabular-nums ${c.over ? "font-semibold text-warning" : "text-fg-muted"}`} aria-live="polite">
      {c.used.toLocaleString()} / {c.limit.toLocaleString()}
      {c.over && " · เกินที่ YouTube กำหนด"}
    </span>
  );
}

/** Field label row: label (+ Thai hint) on the left, counter / extra on the right. */
function Head({ id, field, value, extra }) {
  return (
    <div className="mb-1.5 flex flex-wrap items-end justify-between gap-2">
      <label htmlFor={id} id={`${id}-label`} className="block text-sm font-medium text-fg">
        {field.label}
        {field.hint && <span className="ml-1.5 font-normal text-fg-muted">({field.hint})</span>}
      </label>
      <span className="flex items-center gap-2">
        <Counter field={field} value={value} />
        {extra}
      </span>
    </div>
  );
}

/** One preset in the popover; "เพิ่มแล้ว" when all its tags are already on the task. */
function PresetRow({ p, have, onMerge }) {
  const added = (p.tags ?? []).length > 0 && p.tags.every((t) => have.has(tagKey(t)));
  return (
    <li>
      <button
        type="button"
        onClick={() => onMerge(p.tags ?? [])}
        disabled={added}
        className="flex w-full items-start gap-2 rounded-[8px] px-2.5 py-2 text-left hover:bg-card-inset focus-visible:outline-2 focus-visible:outline-brand-500 disabled:cursor-default disabled:opacity-60"
      >
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm font-semibold text-fg">{p.name}</span>
          <span className="block truncate text-xs text-fg-muted">{(p.tags ?? []).join(", ") || "ไม่มีแท็ก"}</span>
          {p.related?.length > 0 && (
            <span className="mt-1 flex flex-wrap gap-1">
              {p.related.slice(0, 3).map((r) => (
                <span key={`${r.kind}:${r.refId}`} className="inline-flex max-w-40 items-center gap-1 rounded-full bg-card-inset px-1.5 py-0.5 text-[11px] text-fg-muted">
                  <MsdbIcon url={r.iconUrl} code={r.code} name={r.name} />
                  <span className="truncate">{r.name}</span>
                </span>
              ))}
              {p.related.length > 3 && <span className="text-[11px] text-fg-muted">+{p.related.length - 3}</span>}
            </span>
          )}
        </span>
        <span className={`mt-0.5 shrink-0 text-xs font-semibold ${added ? "text-success" : "text-accent-fg"}`}>
          {added ? (
            <span className="inline-flex items-center gap-0.5">
              <Check className="size-3.5" aria-hidden="true" />
              เพิ่มแล้ว
            </span>
          ) : (
            `+ ${p.tags?.length ?? 0} แท็ก`
          )}
        </span>
      </button>
    </li>
  );
}

/** "เลือก Preset": active presets, the Related-matched ones first ("แนะนำ"); a pick MERGES its tags. */
function PresetPicker({ presets, related, tags, onMerge }) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const wrapRef = useRef(null);
  const groups = groupPresets(presets, related, q);
  const have = new Set((tags ?? []).map(tagKey));

  return (
    <span
      ref={wrapRef}
      className="relative"
      onBlur={(e) => {
        if (!wrapRef.current?.contains(e.relatedTarget)) setOpen(false);
      }}
      onKeyDown={(e) => {
        if (e.key === "Escape" && open) {
          e.preventDefault();
          e.stopPropagation(); // don't close the drawer
          setOpen(false);
        }
      }}
    >
      <button
        type="button"
        aria-expanded={open}
        aria-haspopup="dialog"
        onClick={() => setOpen((v) => !v)}
        className="inline-flex min-h-8 items-center gap-1 rounded-[8px] border border-line px-2.5 text-xs font-semibold text-fg hover:bg-card-inset focus-visible:outline-2 focus-visible:outline-brand-500"
      >
        <Tags className="size-3.5" aria-hidden="true" />
        เลือก Preset
        <ChevronDown className="size-3.5 text-fg-muted" aria-hidden="true" />
      </button>
      {open && (
        <div role="dialog" aria-label="Tag Presets" className="absolute right-0 top-full z-30 mt-1 flex max-h-96 w-80 max-w-[calc(100vw-3rem)] flex-col rounded-[12px] border border-line bg-card shadow-xl">
          <div className="relative border-b border-line-subtle p-2">
            <Search className="pointer-events-none absolute left-4 top-1/2 size-4 -translate-y-1/2 text-fg-muted" aria-hidden="true" />
            <input
              type="search"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && e.preventDefault()}
              placeholder="ค้นหา preset หรือแท็ก"
              aria-label="ค้นหา preset"
              autoFocus
              className="min-h-9 w-full rounded-[8px] border border-line bg-card py-1.5 pl-8 pr-2 text-sm text-fg outline-none focus:border-brand-500"
            />
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto p-1">
            {groups.recommended.length > 0 && (
              <>
                <p className="flex items-center gap-1 px-2.5 pb-1 pt-2 text-[11px] font-semibold text-accent-fg">
                  <Sparkles className="size-3.5" aria-hidden="true" />
                  แนะนำ · ตรงกับ Related
                </p>
                <ul>
                  {groups.recommended.map((p) => (
                    <PresetRow key={p.id} p={p} have={have} onMerge={onMerge} />
                  ))}
                </ul>
              </>
            )}
            {groups.others.length > 0 && (
              <>
                {groups.recommended.length > 0 && <p className="px-2.5 pb-1 pt-2 text-[11px] font-semibold text-fg-muted">ทั้งหมด</p>}
                <ul>
                  {groups.others.map((p) => (
                    <PresetRow key={p.id} p={p} have={have} onMerge={onMerge} />
                  ))}
                </ul>
              </>
            )}
            {!groups.recommended.length && !groups.others.length && (
              <p className="px-3 py-6 text-center text-sm text-fg-muted">{presets.length ? "ไม่พบ preset" : "ยังไม่มี Tag Preset — เพิ่มได้ที่ Task Options"}</p>
            )}
          </div>
        </div>
      )}
    </span>
  );
}

/**
 * @param {{ template: string | null, values: object, setField: Function, errors: object,
 *           postWording: { playlists: object[], presets: object[] } | null }} props
 */
export default function PostWordingFields({ template, values, setField, errors, postWording }) {
  if (!template) return <p className="rounded-[12px] bg-card-inset px-4 py-6 text-center text-sm text-fg-muted">เลือก Post Type เพื่อแสดงช่องกรอก</p>;
  const err = (f) => errors[f];
  return wordingFields(template).map((f) => {
    const id = `post-${f.key}`;
    const v = values[f.key];
    if (f.kind === "rich") {
      return (
        <div key={f.key}>
          <p id={`${id}-label`} className={label}>
            {f.label}
          </p>
          <RichTextEditor id={id} value={v ?? ""} onChange={(html) => setField(f.key, html)} labelledBy={`${id}-label`} describedBy={`${id}-error`} invalid={!!err(f.key)} />
          <FieldError id={`${id}-error`} error={err(f.key)} />
        </div>
      );
    }
    if (f.kind === "line") {
      return (
        <div key={f.key}>
          <Head id={id} field={f} value={v} />
          <input
            id={id}
            value={v ?? ""}
            maxLength={LINE_MAX}
            onChange={(e) => setField(f.key, e.target.value)}
            className={input}
            autoComplete="off"
            aria-invalid={!!err(f.key) || undefined}
            aria-describedby={`${id}-error`}
          />
          <FieldError id={`${id}-error`} error={err(f.key)} />
        </div>
      );
    }
    if (f.kind === "text") {
      return (
        <div key={f.key}>
          <Head id={id} field={f} value={v} />
          <textarea
            id={id}
            rows={6}
            value={v ?? ""}
            onChange={(e) => setField(f.key, e.target.value)}
            className={`${input} resize-y whitespace-pre-wrap`}
            aria-invalid={!!err(f.key) || undefined}
            aria-describedby={`${id}-error`}
          />
          <FieldError id={`${id}-error`} error={err(f.key)} />
        </div>
      );
    }
    if (f.kind === "playlists") {
      return (
        <div key={f.key}>
          <Head id={id} field={f} value={v} />
          <PlaylistPicker id={id} value={v ?? []} onChange={(next) => setField(f.key, next)} playlists={postWording?.playlists ?? []} error={err(f.key)} />
          <FieldError id={`${id}-error`} error={err(f.key)} />
        </div>
      );
    }
    // tags
    return (
      <div key={f.key}>
        <Head
          id={id}
          field={f}
          value={v}
          extra={<PresetPicker presets={postWording?.presets ?? []} related={values.related} tags={v ?? []} onMerge={(extra) => setField(f.key, mergeTags(v ?? [], extra))} />}
        />
        <TagInput id={id} value={v ?? []} onChange={(next) => setField(f.key, next)} labelledBy={`${id}-label`} describedBy={`${id}-error`} invalid={!!err(f.key)} />
        <FieldError id={`${id}-error`} error={err(f.key)} />
      </div>
    );
  });
}
