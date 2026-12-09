"use client";

// Brief & Reference (round 61, Figma 437:399 / 437:809) — the two sections, shown
// in the Task Detail tab AND in Shoot Mode (`large`): Timecode notes (per camera
// file) and โน้ตเพิ่มเติม (one task-level list). Data + writes come from
// BriefRefTab (useBriefData → brief-actions.js); drafts (`draft`, `composer`) are
// owned by the tab so the tab and Shoot Mode share them. A poll replaces the lists
// only — a row / note being edited keeps its own draft.

import { useEffect, useRef, useState } from "react";
import { ChevronDown, Loader2, MoreHorizontal, Pencil, Plus, Trash2 } from "lucide-react";
import Avatar from "@/components/ui/Avatar";
import Modal from "@/components/ui/Modal";
import { buttonClass } from "@/components/ui/Button";
import { FieldError, input, label } from "@/components/projects/ProjectForm";
import NoteEditor from "@/components/tasks/NoteEditor";
import {
  FILE_LABEL_MAX,
  FILE_NAME_MAX,
  TIMECODE_TEXT_MAX,
  filterNotes,
  fileTitle,
  lastOwnRow,
  parseTimecode,
  timecodeInput,
  timecodeLabel,
} from "@/lib/tasks/briefRef";
import {
  addFileAction,
  addNoteAction,
  addTimecodeAction,
  deleteFileAction,
  deleteNoteAction,
  deleteTimecodeAction,
  updateFileAction,
  updateNoteAction,
  updateTimecodeAction,
} from "@/app/(app)/projects/brief-actions";

const linkBtn = "rounded px-1.5 py-0.5 text-xs text-fg-muted hover:text-fg hover:underline focus-visible:outline-2 focus-visible:outline-brand-500";
const dangerLink = "rounded px-1.5 py-0.5 text-xs text-fg-muted hover:text-danger hover:underline focus-visible:outline-2 focus-visible:outline-brand-500";
const smallPrimary = "inline-flex min-h-8 items-center gap-1.5 rounded-[8px] bg-brand-500 px-3 text-xs font-semibold text-navy hover:bg-brand-600 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-500 disabled:opacity-60";

/** Confirm before a delete (the app's confirm modal pattern). */
function ConfirmDelete({ open, onClose, title, description, onConfirm }) {
  const [pending, setPending] = useState(false);
  const go = async () => {
    setPending(true);
    const ok = await onConfirm();
    setPending(false);
    if (ok) onClose();
  };
  return (
    <Modal open={open} onClose={onClose} closeOnBackdrop title={title} description={description}>
      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <button type="button" onClick={onClose} className={buttonClass("secondary")} data-autofocus>
          ยกเลิก
        </button>
        <button type="button" onClick={go} disabled={pending} className={buttonClass("danger")}>
          {pending && <Loader2 className="size-4 animate-spin" aria-hidden="true" />}
          ลบ
        </button>
      </div>
    </Modal>
  );
}

// ── Files ─────────────────────────────────────────────────────────────────

/** Add / rename a camera file: name (required, unique per task) + label (optional). */
function FileModal({ open, onClose, file, run, taskId, onSaved }) {
  const [name, setName] = useState(file?.name ?? "");
  const [tag, setTag] = useState(file?.label ?? "");
  const [errors, setErrors] = useState({});
  const [pending, setPending] = useState(false);
  const submit = async (e) => {
    e.preventDefault();
    if (!name.trim()) {
      setErrors({ name: "ใส่ชื่อไฟล์" });
      return;
    }
    setPending(true);
    const res = await run(() => (file ? updateFileAction(taskId, file.id, { name, label: tag }) : addFileAction(taskId, { name, label: tag })), { quietFields: true, activity: !file });
    setPending(false);
    if (res?.ok) {
      onSaved?.(res.data, name.trim());
      onClose();
    } else setErrors(res?.fieldErrors ?? {});
  };
  return (
    <Modal open={open} onClose={onClose} title={file ? "แก้ไขไฟล์" : "เพิ่มไฟล์"} description="ไฟล์จากกล้อง เช่น A001 — จด timecode แยกตามไฟล์">
      <form onSubmit={submit} className="flex flex-col gap-4" noValidate>
        <div>
          <label htmlFor="brief-file-name" className={label}>
            ชื่อไฟล์ <span className="text-danger" aria-hidden="true">*</span>
          </label>
          <input
            id="brief-file-name"
            value={name}
            maxLength={FILE_NAME_MAX}
            onChange={(e) => setName(e.target.value)}
            placeholder="A001"
            autoComplete="off"
            className={input}
            aria-invalid={!!errors.name || undefined}
            aria-describedby="brief-file-name-error"
          />
          <FieldError id="brief-file-name-error" error={errors.name} />
        </div>
        <div>
          <label htmlFor="brief-file-label" className={label}>
            ป้ายกำกับ (Optional)
          </label>
          <input
            id="brief-file-label"
            value={tag}
            maxLength={FILE_LABEL_MAX}
            onChange={(e) => setTag(e.target.value)}
            placeholder="Take 2"
            autoComplete="off"
            className={input}
            aria-invalid={!!errors.label || undefined}
            aria-describedby="brief-file-label-error"
          />
          <FieldError id="brief-file-label-error" error={errors.label} />
        </div>
        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <button type="button" onClick={onClose} className={buttonClass("secondary")}>
            ยกเลิก
          </button>
          <button type="submit" disabled={pending} className={buttonClass("primary")}>
            {pending && <Loader2 className="size-4 animate-spin" aria-hidden="true" />}
            {file ? "บันทึก" : "เพิ่มไฟล์"}
          </button>
        </div>
      </form>
    </Modal>
  );
}

function AddFileButton({ run, taskId, onAdded, large }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className={`inline-flex min-h-9 shrink-0 items-center gap-1 rounded-[10px] border border-dashed border-brand-500/60 px-3 font-semibold text-accent-fg hover:bg-accent-soft focus-visible:outline-2 focus-visible:outline-brand-500 ${large ? "text-sm" : "text-xs"}`}
      >
        <Plus className="size-3.5" aria-hidden="true" />
        เพิ่มไฟล์
      </button>
      {open && <FileModal open onClose={() => setOpen(false)} run={run} taskId={taskId} onSaved={onAdded} />}
    </>
  );
}

/** ⋯ menu of the active file: rename / relabel, delete. */
function FileMenu({ file, count, run, taskId }) {
  const [menu, setMenu] = useState(false);
  const [dialog, setDialog] = useState(null);
  const pick = (d) => {
    setMenu(false);
    setDialog(d);
  };
  return (
    <span
      className="relative"
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) setMenu(false);
      }}
      onKeyDown={(e) => {
        if (e.key === "Escape" && menu) {
          e.preventDefault();
          e.stopPropagation();
          setMenu(false);
        }
      }}
    >
      <button
        type="button"
        aria-label={`ตัวเลือกไฟล์ ${file.name}`}
        aria-haspopup="menu"
        aria-expanded={menu}
        onClick={() => setMenu((v) => !v)}
        className="flex size-9 items-center justify-center rounded-[10px] text-fg-muted hover:bg-card-inset hover:text-fg focus-visible:outline-2 focus-visible:outline-brand-500"
      >
        <MoreHorizontal className="size-4" aria-hidden="true" />
      </button>
      {menu && (
        <span role="menu" className="absolute right-0 top-10 z-20 flex w-52 flex-col rounded-[12px] border border-line bg-card p-1 shadow-xl">
          <button type="button" role="menuitem" onClick={() => pick("edit")} className="flex min-h-9 items-center gap-2 rounded-[8px] px-2.5 text-left text-sm text-fg hover:bg-card-inset">
            <Pencil className="size-4 text-fg-muted" aria-hidden="true" />
            แก้ชื่อ / ป้ายกำกับ
          </button>
          <button type="button" role="menuitem" onClick={() => pick("delete")} className="flex min-h-9 items-center gap-2 rounded-[8px] px-2.5 text-left text-sm text-danger hover:bg-danger/10">
            <Trash2 className="size-4" aria-hidden="true" />
            ลบไฟล์
          </button>
        </span>
      )}
      {dialog === "edit" && <FileModal open file={file} onClose={() => setDialog(null)} run={run} taskId={taskId} />}
      <ConfirmDelete
        open={dialog === "delete"}
        onClose={() => setDialog(null)}
        title={`ลบไฟล์ ${fileTitle(file)}?`}
        description={`timecode ${count} แถวในไฟล์นี้จะถูกลบถาวร · โน้ตที่ผูกกับไฟล์นี้จะเปลี่ยนเป็น “ไม่ระบุไฟล์”`}
        onConfirm={async () => (await run(() => deleteFileAction(taskId, file.id), { toast: "ลบไฟล์แล้ว", activity: true }))?.ok}
      />
    </span>
  );
}

function FileTabs({ data, active, setFileId, run, taskId, large, counts }) {
  return (
    <div className="flex min-w-0 flex-wrap items-center gap-1.5">
      {data.files.map((f) => {
        const on = f.id === active?.id;
        return (
          <span key={f.id} className="flex items-center">
            <button
              type="button"
              aria-pressed={on}
              onClick={() => setFileId(f.id)}
              className={`inline-flex min-h-9 items-center gap-1.5 rounded-[10px] border px-3 font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-brand-500 ${large ? "text-sm" : "text-xs"} ${
                on ? "border-brand-500 bg-accent-soft text-accent-fg" : "border-line bg-card-inset text-fg hover:border-fg-muted"
              }`}
            >
              {fileTitle(f)}
              <span className={`text-[11px] font-normal ${on ? "text-accent-fg" : "text-fg-muted"}`}>{counts[f.id] ?? 0}</span>
            </button>
            {on && f.canModify && <FileMenu file={f} count={counts[f.id] ?? 0} run={run} taskId={taskId} />}
          </span>
        );
      })}
      {data.rights.canAdd && <AddFileButton run={run} taskId={taskId} large={large} onAdded={(fresh, name) => setFileId(fresh.files.find((x) => x.name === name)?.id ?? "")} />}
    </div>
  );
}

// ── Timecode notes ────────────────────────────────────────────────────────

/** One row being edited in place: time + text, Save / Cancel, ลบ (confirm). */
function TimecodeEditRow({ row, run, taskId, large, onDone }) {
  const [time, setTime] = useState(timecodeInput(row.start, row.end));
  const [text, setText] = useState(row.text);
  const [errors, setErrors] = useState({});
  const [pending, setPending] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const save = async () => {
    const tc = parseTimecode(time);
    const local = { ...(tc.error ? { time: tc.error } : {}), ...(!text.trim() ? { text: "ใส่รายการ / สิ่งที่เกิดขึ้น" } : {}) };
    if (Object.keys(local).length) return setErrors(local);
    setPending(true);
    const res = await run(() => updateTimecodeAction(taskId, row.id, { time, text }), { quietFields: true });
    setPending(false);
    if (res?.ok) onDone();
    else setErrors(res?.fieldErrors ?? {});
  };
  const keys = (e) => {
    if (e.key === "Enter") {
      e.preventDefault();
      save();
    }
    if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      onDone();
    }
  };
  return (
    <li className="border-b border-line-subtle bg-accent-soft/40 px-2 py-2">
      <div className="flex flex-wrap items-start gap-2">
        <input
          value={time}
          onChange={(e) => setTime(e.target.value)}
          onKeyDown={keys}
          aria-label="เวลา"
          autoFocus
          className={`${input} w-32 font-mono ${large ? "text-base" : ""}`}
          aria-invalid={!!errors.time || undefined}
        />
        <input
          value={text}
          maxLength={TIMECODE_TEXT_MAX}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={keys}
          aria-label="รายการ"
          className={`${input} min-w-0 flex-1 ${large ? "text-base" : ""}`}
          aria-invalid={!!errors.text || undefined}
        />
        <div className="flex items-center gap-1 self-center">
          <button type="button" onClick={() => setConfirm(true)} className={dangerLink}>
            ลบ
          </button>
          <button type="button" onClick={onDone} className={linkBtn}>
            ยกเลิก
          </button>
          <button type="button" onClick={save} disabled={pending} className={smallPrimary}>
            {pending && <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />}
            บันทึก
          </button>
        </div>
      </div>
      {(errors.time || errors.text) && <p className="mt-1 text-xs text-danger" role="alert">{errors.time ?? errors.text}</p>}
      <ConfirmDelete
        open={confirm}
        onClose={() => setConfirm(false)}
        title="ลบ timecode นี้?"
        description={`${timecodeLabel(row.start, row.end)} · ${row.text}`}
        onConfirm={async () => {
          const res = await run(() => deleteTimecodeAction(taskId, row.id), { toast: "ลบแล้ว" });
          if (res?.ok) onDone();
          return res?.ok;
        }}
      />
    </li>
  );
}

/** The pinned input row: [mm:ss] [รายการ…] [บันทึก ↵]. Enter = save; ↑ in an empty time box = edit my last row. */
function TimecodeInput({ data, file, run, taskId, large, draft, setDraft, onEditRow, mobile = false }) {
  const timeRef = useRef(null);
  const textRef = useRef(null);
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  const save = async () => {
    const tc = parseTimecode(draft.time);
    if (tc.error) {
      setError(tc.error);
      timeRef.current?.focus();
      return;
    }
    if (!draft.text.trim()) {
      setError("");
      textRef.current?.focus();
      return;
    }
    setPending(true);
    const res = await run(() => addTimecodeAction(taskId, file.id, draft), { quietFields: true });
    setPending(false);
    if (res?.ok) {
      setError("");
      setDraft({ time: "", text: "" });
      timeRef.current?.focus();
    } else setError(res?.fieldErrors?.time ?? res?.fieldErrors?.text ?? "");
  };
  const preview = draft.time.trim() ? parseTimecode(draft.time) : null;
  return (
    <div className={`rounded-[14px] border border-brand-500/70 bg-card ${large ? "p-4" : "p-2.5"}`}>
      {/* Round 88 (mobile Shoot Mode dock): time + text side by side, the button full width below. */}
      <div className={`flex items-stretch gap-2 ${mobile ? "flex-wrap" : ""}`}>
        <input
          ref={timeRef}
          value={draft.time}
          onChange={(e) => setDraft({ ...draft, time: e.target.value })}
          onKeyDown={(e) => {
            if (e.key === "ArrowUp" && !draft.time) {
              const row = lastOwnRow(data.timecodes, { fileId: file.id, authorId: data.viewerId });
              if (row && row.canModify) {
                e.preventDefault();
                onEditRow(row.id);
              }
            }
            if (e.key === "Enter") {
              e.preventDefault();
              if (draft.text.trim()) save();
              else textRef.current?.focus();
            }
          }}
          placeholder="mm:ss"
          aria-label="เวลา (mm:ss)"
          inputMode="numeric"
          autoComplete="off"
          enterKeyHint="next"
          className={`${input} shrink-0 font-mono ${mobile ? "w-24!" : "w-28 sm:w-32"} ${large ? "min-h-14 text-lg" : ""}`}
          aria-invalid={!!error || undefined}
          aria-describedby="brief-tc-help"
        />
        <input
          ref={textRef}
          value={draft.text}
          maxLength={TIMECODE_TEXT_MAX}
          onChange={(e) => setDraft({ ...draft, text: e.target.value })}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              save();
            }
          }}
          enterKeyHint="send"
          placeholder="รายการ / สิ่งที่เกิดขึ้น…"
          aria-label="รายการ / สิ่งที่เกิดขึ้น"
          autoComplete="off"
          className={`${input} min-w-0 flex-1 ${large ? "min-h-14 text-lg" : ""}`}
        />
        <button type="button" onClick={save} disabled={pending} className={buttonClass("primary", `shrink-0 normal-case ${large ? "min-h-14" : "min-h-11"} ${mobile ? "basis-full" : ""}`)}>
          {pending ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : null}
          บันทึก ↵
        </button>
      </div>
      <p id="brief-tc-help" className="mt-2 text-xs text-fg-muted">
        {error ? (
          <span className="font-semibold text-danger" role="alert">
            {error}
          </span>
        ) : preview && !preview.error ? (
          <span className="font-semibold text-accent-fg">{timecodeLabel(preview.start, preview.end)}</span>
        ) : null}
        {(error || (preview && !preview.error)) && " · "}
        ดูเวลาจากกล้อง/ระบบจับเวลา แล้วพิมพ์ เช่น 1520 → 15:20 · ช่วงเวลาพิมพ์ 3300-3420 · Enter = บันทึก · ↑ = แก้แถวล่าสุด
      </p>
    </div>
  );
}

/**
 * Round 88: `compact` (mobile tab) = the first 5 rows + "ดูทั้งหมด N รายการ ⌄";
 * `mobile` (mobile Shoot Mode) = the author stacked over "แก้ไข" and the dock
 * layout. In Shoot Mode (`large`) a newly added row is scrolled into view.
 */
export function TimecodePanel({ data, run, taskId, large = false, fileId, setFileId, draft, setDraft, compact = false, mobile = false }) {
  const [editingId, setEditingId] = useState("");
  const [all, setAll] = useState(false);
  const active = data.files.find((f) => f.id === fileId) ?? data.files[0] ?? null;
  const rows = active ? data.timecodes.filter((r) => r.file === active.id) : [];
  const counts = data.fileCounts;
  const canAdd = data.rights.canAdd;
  const shownRows = compact && !all ? rows.slice(0, 5) : rows;
  const listRef = useRef(null);
  const seen = useRef(null);
  const rowKey = rows.map((r) => r.id).join(",");
  useEffect(() => {
    if (!large) return;
    const ids = rowKey ? rowKey.split(",") : [];
    const prev = seen.current;
    seen.current = new Set(ids);
    if (!prev) return;
    const fresh = ids.find((id) => !prev.has(id));
    if (fresh) listRef.current?.querySelector(`[data-row="${fresh}"]`)?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }, [rowKey, large]);

  return (
    <section aria-labelledby="brief-tc-title" className={`flex min-h-0 flex-col ${large ? (mobile ? "flex-1" : "h-full") : ""}`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h4 id="brief-tc-title" className={`font-bold text-fg ${large ? "text-lg" : compact ? "text-h2" : "text-base"}`}>
          Timecode notes
        </h4>
        {data.files.length > 0 && <FileTabs data={data} active={active} setFileId={setFileId} run={run} taskId={taskId} large={large} counts={counts} />}
      </div>

      {!active ? (
        <div className="mt-3 flex flex-col items-start gap-2 rounded-[12px] bg-card-inset px-4 py-6">
          {canAdd ? (
            <>
              <AddFileButton run={run} taskId={taskId} large={large} onAdded={(fresh, name) => setFileId(fresh.files.find((x) => x.name === name)?.id ?? "")} />
              <p className="text-sm text-fg-muted">เพิ่มไฟล์แรกเพื่อเริ่มจด timecode</p>
            </>
          ) : (
            <p className="text-sm text-fg-muted">ยังไม่มีไฟล์</p>
          )}
        </div>
      ) : (
        <>
          <div ref={listRef} className={`mt-3 min-h-0 ${large ? "flex-1 overflow-y-auto overscroll-contain app-scrollbar" : ""} ${compact ? "rounded-[12px] border border-line" : ""}`}>
            <div className={`grid grid-cols-[7.5rem_minmax(0,1fr)_auto] gap-3 border-b border-line-subtle px-2 pb-2 text-xs text-fg-muted ${large ? "sm:grid-cols-[9rem_minmax(0,1fr)_auto]" : ""}`}>
              <span>เวลา</span>
              <span>รายการ</span>
              <span className="pr-1 text-right">โดย</span>
            </div>
            {rows.length === 0 ? (
              <p className="py-6 text-center text-sm text-fg-muted">ยังไม่มี timecode ในไฟล์นี้</p>
            ) : (
              <ul aria-label={`Timecode · ${fileTitle(active)}`}>
                {shownRows.map((r) =>
                  editingId === r.id ? (
                    <TimecodeEditRow key={r.id} row={r} run={run} taskId={taskId} large={large} onDone={() => setEditingId("")} />
                  ) : (
                    <li
                      key={r.id}
                      data-row={r.id}
                      className={`grid items-center gap-3 border-b border-line-subtle px-2 ${mobile ? "grid-cols-[5.5rem_minmax(0,1fr)_auto]" : "grid-cols-[7.5rem_minmax(0,1fr)_auto]"} ${large ? `py-4 ${mobile ? "" : "sm:grid-cols-[9rem_minmax(0,1fr)_auto]"}` : "py-2.5"}`}
                    >
                      <span className={`font-mono font-semibold tabular-nums ${large ? "text-xl text-accent-fg" : "text-sm text-fg"}`}>{timecodeLabel(r.start, r.end)}</span>
                      <span className={`min-w-0 break-words text-fg ${large ? "text-lg" : "text-sm"} ${mobile ? "font-semibold" : ""}`}>{r.text}</span>
                      <span className={mobile ? "flex flex-col items-end gap-0.5 justify-self-end" : "flex items-center gap-1 justify-self-end"}>
                        <span className="max-w-24 truncate text-xs text-fg-muted" title={r.authorName}>
                          {r.authorName}
                        </span>
                        {r.canModify && (
                          <button type="button" onClick={() => setEditingId(r.id)} className={linkBtn}>
                            แก้ไข
                          </button>
                        )}
                      </span>
                    </li>
                  )
                )}
              </ul>
            )}
            {compact && rows.length > 5 && (
              <button
                type="button"
                onClick={() => setAll((v) => !v)}
                aria-expanded={all}
                className="flex min-h-11 w-full items-center justify-center gap-1 text-sm font-semibold text-accent-fg focus-visible:outline-2 focus-visible:outline-brand-500"
              >
                {all ? "แสดงน้อยลง" : `ดูทั้งหมด ${rows.length} รายการ`}
                <ChevronDown className={`size-4 transition-transform ${all ? "rotate-180" : ""}`} aria-hidden="true" />
              </button>
            )}
          </div>
          {canAdd && (
            <div className={large ? "mt-4 shrink-0" : "mt-3"}>
              <TimecodeInput data={data} file={active} run={run} taskId={taskId} large={large} draft={draft} setDraft={setDraft} onEditRow={setEditingId} mobile={mobile} />
            </div>
          )}
        </>
      )}
    </section>
  );
}

// ── โน้ตเพิ่มเติม ───────────────────────────────────────────────────────────

function FileSelect({ id, files, value, onChange }) {
  return (
    <label htmlFor={id} className="inline-flex min-h-8 items-center gap-1 rounded-[8px] border border-dashed border-line px-2 text-xs text-fg-muted focus-within:border-brand-500">
      ผูกกับไฟล์:
      <select id={id} value={value} onChange={(e) => onChange(e.target.value)} className="max-w-36 bg-transparent py-1 text-xs text-fg outline-none">
        <option value="">ไม่ระบุ</option>
        {files.map((f) => (
          <option key={f.id} value={f.id}>
            {fileTitle(f)}
          </option>
        ))}
      </select>
    </label>
  );
}

function NoteCard({ note, data, run, taskId, large }) {
  const [editing, setEditing] = useState(false);
  const [html, setHtml] = useState(note.html);
  const [file, setFile] = useState(note.file ?? "");
  const [pending, setPending] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const fileRow = data.files.find((f) => f.id === note.file);
  const startEdit = () => {
    setHtml(note.html);
    setFile(note.file ?? "");
    setEditing(true);
  };
  const save = async () => {
    setPending(true);
    const res = await run(() => updateNoteAction(taskId, note.id, { html, file }));
    setPending(false);
    if (res?.ok) setEditing(false);
  };
  return (
    <li className={`rounded-[14px] border bg-card px-3.5 py-3 ${editing ? "border-brand-500" : "border-line"}`}>
      <div className="flex items-start justify-between gap-2">
        <p className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
          <Avatar name={note.authorName} url={note.avatarUrl} size={24} />
          <span className="text-sm font-semibold text-fg">{note.authorName}</span>
          <span className="text-xs text-fg-muted">
            <time dateTime={note.createdAt}>{note.atLabel}</time>
            {note.edited && " · แก้ไขแล้ว"}
          </span>
          {fileRow && <span className="rounded-[6px] bg-info/10 px-1.5 py-0.5 text-[11px] font-semibold text-info">{fileRow.name}</span>}
        </p>
        {note.canModify && !editing && (
          <span className="flex shrink-0 items-center">
            <button type="button" onClick={startEdit} className={linkBtn}>
              แก้ไข
            </button>
            <button type="button" onClick={() => setConfirm(true)} className={dangerLink}>
              ลบ
            </button>
          </span>
        )}
      </div>
      {editing ? (
        <div className="mt-2">
          <div className="overflow-hidden rounded-[10px] border border-line bg-card-inset focus-within:border-brand-500">
            <NoteEditor id={`brief-note-edit-${note.id}`} value={note.html} onChange={setHtml} onSubmit={save} label="แก้ไขโน้ต" large={large} autoFocus />
          </div>
          <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
            <FileSelect id={`brief-note-file-${note.id}`} files={data.files} value={file} onChange={setFile} />
            <span className="flex items-center gap-1">
              <button type="button" onClick={() => setEditing(false)} className={linkBtn}>
                ยกเลิก
              </button>
              <button type="button" onClick={save} disabled={pending || !html} className={smallPrimary}>
                {pending && <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />}
                บันทึก
              </button>
            </span>
          </div>
        </div>
      ) : (
        // Sanitised on the server (lib/tasks/briefRef.js sanitizeNoteHtml).
        <div className={`rich-text mt-2 break-words text-fg ${large ? "text-base" : "text-sm"}`} dangerouslySetInnerHTML={{ __html: note.html }} />
      )}
      <ConfirmDelete
        open={confirm}
        onClose={() => setConfirm(false)}
        title="ลบโน้ตนี้?"
        description="โน้ตนี้จะถูกลบถาวร"
        onConfirm={async () => (await run(() => deleteNoteAction(taskId, note.id), { toast: "ลบโน้ตแล้ว" }))?.ok}
      />
    </li>
  );
}

/**
 * Round 88 `compact` (mobile tab): H2 + count + "+ เพิ่มโน้ต" (the composer opens in a
 * bottom sheet), the latest note only + "ดูทั้งหมด N โน้ต". The file filter stays.
 */
export function ExtraNotesPanel({ data, run, taskId, large = false, filter, setFilter, composer, setComposer, compact = false }) {
  const [pending, setPending] = useState(false);
  const [adding, setAdding] = useState(false);
  const [allNotes, setAllNotes] = useState(false);
  const shown = filterNotes(data.notes, filter);
  const counts = data.noteCounts;
  // A picked file deleted meanwhile (another person / a poll) → ไม่ระบุ.
  const composerFile = data.files.some((f) => f.id === composer.file) ? composer.file : "";
  const tabs = [{ key: "all", label: `ทั้งหมด ${counts.all}` }, ...data.files.map((f) => ({ key: f.id, label: counts[f.id] ? `${f.name} · ${counts[f.id]}` : f.name }))];
  const send = async () => {
    if (!composer.html || pending) return;
    setPending(true);
    const res = await run(() => addNoteAction(taskId, { html: composer.html, file: composerFile }));
    setPending(false);
    if (res?.ok) {
      setComposer((c) => ({ html: "", file: c.file, key: c.key + 1 }));
      setAdding(false);
    }
  };
  const newestFirst = [...shown].sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
  const listed = compact && !allNotes ? newestFirst.slice(0, 1) : shown;
  const pickFilter = (key) => {
    setFilter(key);
    // A file filter pre-picks that file for the next note.
    if (key !== "all") setComposer((c) => ({ ...c, file: key }));
  };
  return (
    <section aria-labelledby="brief-notes-title" className={`flex min-h-0 flex-col ${large ? "h-full" : ""}`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h4 id="brief-notes-title" className={`flex items-center gap-2 font-bold text-fg ${large ? "text-lg" : compact ? "text-h2" : "text-base"}`}>
          โน้ตเพิ่มเติม
          {compact && <span className="rounded-full bg-track px-2 py-0.5 text-caption font-semibold text-fg-muted">{counts.all}</span>}
        </h4>
        {compact && data.rights.canAdd && (
          <button type="button" onClick={() => setAdding(true)} className="ml-auto inline-flex min-h-9 items-center gap-1 rounded-[10px] border border-brand-500 px-3 text-sm font-semibold text-accent-fg hover:bg-accent-soft focus-visible:outline-2 focus-visible:outline-brand-500">
            <Plus className="size-4" aria-hidden="true" />
            เพิ่มโน้ต
          </button>
        )}
        <div role="group" aria-label="กรองโน้ตตามไฟล์" className="flex max-w-full flex-wrap gap-0.5 rounded-[10px] border border-line bg-card-inset p-0.5">
          {tabs.map((t) => (
            <button
              key={t.key}
              type="button"
              aria-pressed={filter === t.key}
              onClick={() => pickFilter(t.key)}
              className="min-h-8 rounded-[8px] px-2.5 text-xs text-fg-muted hover:text-fg focus-visible:outline-2 focus-visible:outline-brand-500 aria-pressed:bg-card aria-pressed:font-semibold aria-pressed:text-fg aria-pressed:shadow-sm"
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>

      <div className={`mt-3 min-h-0 ${large ? "flex-1 overflow-y-auto overscroll-contain app-scrollbar pr-1" : ""}`}>
        {shown.length === 0 ? (
          <p className="rounded-[12px] bg-card-inset py-6 text-center text-sm text-fg-muted">{filter === "all" ? "ยังไม่มีโน้ต" : "ยังไม่มีโน้ตที่ผูกกับไฟล์นี้"}</p>
        ) : (
          <ul className="flex flex-col gap-2.5">
            {listed.map((n) => (
              <NoteCard key={n.id} note={n} data={data} run={run} taskId={taskId} large={large} />
            ))}
          </ul>
        )}
        {compact && shown.length > 1 && (
          <button
            type="button"
            onClick={() => setAllNotes((v) => !v)}
            aria-expanded={allNotes}
            className="mt-1 flex min-h-11 w-full items-center justify-center gap-1 text-sm font-semibold text-accent-fg focus-visible:outline-2 focus-visible:outline-brand-500"
          >
            {allNotes ? "แสดงเฉพาะล่าสุด" : `ดูทั้งหมด ${shown.length} โน้ต`}
            <ChevronDown className={`size-4 transition-transform ${allNotes ? "rotate-180" : ""}`} aria-hidden="true" />
          </button>
        )}
      </div>

      {compact && data.rights.canAdd && (
        <Modal open={adding} onClose={() => setAdding(false)} title="เพิ่มโน้ต" handle>
          {adding && (
            <div className="flex flex-col gap-3">
              <div className="overflow-hidden rounded-[14px] border border-line bg-card focus-within:border-brand-500">
                <NoteEditor key={composer.key} id="brief-note-composer-sheet" value={composer.html} onChange={(html) => setComposer((c) => ({ ...c, html }))} onSubmit={send} label="เขียนโน้ตเพิ่มเติม" autoFocus />
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <FileSelect id="brief-note-file-sheet" files={data.files} value={composerFile} onChange={(file) => setComposer((c) => ({ ...c, file }))} />
                <button type="button" onClick={send} disabled={pending || !composer.html} className={buttonClass("primary", "normal-case")}>
                  {pending && <Loader2 className="size-4 animate-spin" aria-hidden="true" />}
                  ส่งโน้ต
                </button>
              </div>
            </div>
          )}
        </Modal>
      )}

      {!compact && data.rights.canAdd && (
        <div className={`overflow-hidden rounded-[14px] border border-line bg-card focus-within:border-brand-500 ${large ? "mt-4 shrink-0" : "mt-3"}`}>
          <NoteEditor
            key={composer.key}
            id={`brief-note-composer${large ? "-full" : ""}`}
            value={composer.html}
            onChange={(html) => setComposer((c) => ({ ...c, html }))}
            onSubmit={send}
            label="เขียนโน้ตเพิ่มเติม"
            large={large}
          />
          <div className="flex flex-wrap items-center justify-between gap-2 px-3 pb-3">
            <span className="flex flex-wrap items-center gap-3">
              <FileSelect id={`brief-note-file${large ? "-full" : ""}`} files={data.files} value={composerFile} onChange={(file) => setComposer((c) => ({ ...c, file }))} />
              <span className="text-xs text-fg-muted">Ctrl + Enter เพื่อส่ง</span>
            </span>
            <button type="button" onClick={send} disabled={pending || !composer.html} className={smallPrimary}>
              {pending && <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />}
              ส่งโน้ต
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
