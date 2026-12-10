"use client";

// Team Management → Folder ID (round 84). One month + type at a time (URL state:
// ?month=YYMM&type=G|P): the next-number box, and every Folder ID NUMBER from 001
// up to max(highest used, next − 1) — gaps included — with the tasks using it.
// "แก้ไข" renames an ID for every task that shares it (the fix for a number that
// should have been re-used). The server actions re-check access and every rule.

import { ArchiveBadge } from "@/components/archive/ArchiveBits";
import { useState, useTransition } from "react";
import { usePathname, useRouter } from "next/navigation";
import { FolderOpen, Loader2 } from "lucide-react";
import { btnPrimary, btnSecondary, card, errorText, input } from "@/components/team/styles";
import Modal from "@/components/ui/Modal";
import { checkFolderIdEdit, formatFolderId, parseFolderId } from "@/lib/tasks/folderId";
import { renameFolderIdAction, setFolderNextNumberAction } from "./actions";

const pad3 = (n) => String(n).padStart(3, "0");

function NextNumberBox({ data, hint }) {
  const [next, setNext] = useState(String(data.nextNumber));
  const [error, setError] = useState("");
  const [saved, setSaved] = useState("");
  const [pending, startTransition] = useTransition();
  const n = /^\d{1,6}$/.test(next.trim()) ? Number(next.trim()) : null;
  const preview = n !== null && n >= 1 ? formatFolderId(data.yymm, n, data.suffix) : null;
  const usedRow = n !== null ? data.rows.find((r) => r.number === n && r.status === "used") : null;
  const clientError = n === null || n < 1 ? "ใส่จำนวนเต็มตั้งแต่ 1 ขึ้นไป" : usedRow ? `Folder ID นี้มีงานใช้อยู่แล้ว: ${usedRow.tasks[0]?.title ?? ""} (${usedRow.project ?? "—"})` : "";
  const unchanged = n === data.nextNumber;

  const save = (e) => {
    e.preventDefault();
    setError("");
    setSaved("");
    const fd = new FormData();
    fd.set("suffix", data.suffix);
    fd.set("yymm", data.yymm);
    fd.set("next", next.trim());
    startTransition(async () => {
      const res = await setFolderNextNumberAction(fd);
      if (res?.ok) setSaved(`บันทึกแล้ว · Next ID: ${res.nextId}`);
      else setError(res?.error ?? "Something went wrong.");
    });
  };
  const shownError = error || (next.trim() && !unchanged ? clientError : "");

  return (
    <form onSubmit={save} noValidate className="flex flex-col gap-3 rounded-[16px] border border-line-subtle bg-card-inset/50 p-4 sm:flex-row sm:flex-wrap sm:items-end sm:gap-4">
      <div className="min-w-0 flex-1">
        <p className="text-sm font-semibold text-fg">Next number</p>
        <p className="mt-0.5 text-xs text-fg-muted">
          Last used: {data.lastId ? <span className="font-mono">{data.lastId}</span> : "ยังไม่มีในเดือนนี้"}
          {data.highestIssued > 0 && (
            <>
              {" "}
              · Highest issued by the system: <span className="font-mono">{formatFolderId(data.yymm, data.highestIssued, data.suffix)}</span>
            </>
          )}
        </p>
      </div>
      <div className="w-full sm:w-36">
        <label htmlFor="folder-next" className="mb-1.5 block text-xs font-medium text-fg">
          Next number
        </label>
        <input
          id="folder-next"
          inputMode="numeric"
          value={next}
          onChange={(e) => setNext(e.target.value)}
          className={input}
          aria-invalid={!!shownError || undefined}
          aria-describedby="folder-next-preview folder-next-error"
          autoComplete="off"
        />
      </div>
      <div className="flex flex-col gap-1 sm:items-end">
        <p id="folder-next-preview" className="text-sm text-fg" aria-live="polite">
          Next ID: <span className="font-mono font-semibold">{preview ?? "—"}</span>
        </p>
        <button type="submit" disabled={pending || !!clientError || unchanged} className={btnSecondary}>
          {pending && <Loader2 className="size-4 animate-spin" aria-hidden="true" />}
          Save
        </button>
      </div>
      <p id="folder-next-error" role="alert" className={shownError ? `${errorText} sm:basis-full` : "sr-only"}>
        {shownError}
      </p>
      {saved && (
        <p role="status" className="text-sm text-success sm:basis-full">
          {saved}
        </p>
      )}
      {hint && <p className="text-sm text-fg sm:basis-full">{hint}</p>}
    </form>
  );
}

function EditDialog({ row, onClose, onDone }) {
  const [value, setValue] = useState(row?.id ?? "");
  const [error, setError] = useState("");
  const [pending, startTransition] = useTransition();
  if (!row) return null;
  const check = checkFolderIdEdit(row.id, value);
  const clientError = check.error ?? "";

  const save = (e) => {
    e.preventDefault();
    setError("");
    if (check.same) return onClose();
    if (clientError) return setError(clientError);
    const fd = new FormData();
    fd.set("from", row.id);
    fd.set("to", value.trim());
    startTransition(async () => {
      const res = await renameFolderIdAction(fd);
      if (res?.ok) onDone(res);
      else setError(res?.error ?? "Something went wrong.");
    });
  };

  return (
    <form onSubmit={save} noValidate className="flex flex-col gap-4">
      <div className="rounded-[12px] border border-line-subtle bg-card-inset/50 p-3 text-sm">
        <p className="text-fg-muted">
          Folder ID ปัจจุบัน <span className="font-mono font-semibold text-fg">{row.id}</span> · ใช้อยู่ {row.tasks.length} งาน (เปลี่ยนพร้อมกันทุกงาน)
        </p>
        <ul className="mt-2 flex flex-col gap-1">
          {row.tasks.map((t) => (
            <li key={t.id} className="truncate text-fg">
              • {t.title}
            </li>
          ))}
        </ul>
      </div>
      <div>
        <label htmlFor="folder-edit" className="mb-1.5 block text-sm font-medium text-fg">
          Folder ID ใหม่
        </label>
        <input
          id="folder-edit"
          data-autofocus
          value={value}
          onChange={(e) => {
            setValue(e.target.value);
            setError("");
          }}
          className={`${input} font-mono`}
          aria-invalid={!!(error || (value.trim() !== row.id && clientError)) || undefined}
          aria-describedby="folder-edit-error folder-edit-note"
          autoComplete="off"
          spellCheck={false}
        />
        <p id="folder-edit-note" className="mt-1.5 text-xs text-fg-muted">
          รูปแบบ YYMM-NNN{parseFolderId(row.id)?.suffix ?? ""} · File Location ไม่เปลี่ยน · ไม่ปรับ Next number ให้อัตโนมัติ
        </p>
        <p id="folder-edit-error" role="alert" className={`mt-1.5 ${error || (value.trim() !== row.id && clientError) ? errorText : "sr-only"}`}>
          {error || (value.trim() !== row.id ? clientError : "")}
        </p>
      </div>
      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <button type="button" onClick={onClose} className={btnSecondary}>
          ยกเลิก
        </button>
        <button type="submit" disabled={pending || (!check.same && !!clientError)} className={btnPrimary}>
          {pending && <Loader2 className="size-4 animate-spin" aria-hidden="true" />}
          บันทึก
        </button>
      </div>
    </form>
  );
}

export default function FolderIdTab({ data, months, kinds }) {
  const router = useRouter();
  const pathname = usePathname();
  const [editing, setEditing] = useState(null);
  const [hint, setHint] = useState(null); // { key, text } — only for the month + type it belongs to
  const [, startTransition] = useTransition();
  const go = (month, type) => startTransition(() => router.replace(`${pathname}?month=${month}&type=${type}`, { scroll: false }));
  const viewKey = `${data.yymm}-${data.suffix}`;

  return (
    <section aria-labelledby="folder-tab-heading" className={`${card} flex flex-col gap-5 p-5`}>
      <header className="flex items-start gap-3">
        <span className="flex size-9 shrink-0 items-center justify-center rounded-[12px] bg-accent-soft text-brand-500">
          <FolderOpen className="size-5" aria-hidden="true" />
        </span>
        <div>
          <h2 id="folder-tab-heading" className="text-base font-semibold text-fg">
            Folder ID
          </h2>
          <p className="mt-0.5 text-sm text-fg-muted">ออกให้อัตโนมัติเมื่อสร้างงานแบบ &ldquo;New Folder&rdquo; · รูปแบบ YYMM-NNN + ตัวอักษรประเภท (G Graphic, P Photo)</p>
        </div>
      </header>

      <div className="flex flex-wrap items-center gap-3">
        <label className="flex items-center gap-2 text-sm text-fg">
          <span className="text-fg-muted">เดือน</span>
          <select value={data.yymm} onChange={(e) => go(e.target.value, data.suffix)} className={`${input} w-auto min-w-36`}>
            {months.map((m) => (
              <option key={m.value} value={m.value}>
                {m.label}
              </option>
            ))}
          </select>
        </label>
        <div role="group" aria-label="ประเภท" className="inline-flex gap-1 rounded-full border border-control-line bg-control p-1">
          {kinds.map((k) => (
            <button
              key={k.suffix}
              type="button"
              aria-pressed={k.suffix === data.suffix}
              onClick={() => go(data.yymm, k.suffix)}
              className={`inline-flex min-h-8 items-center rounded-full px-3.5 text-sm font-semibold focus-visible:outline-2 focus-visible:outline-brand-500 ${k.suffix === data.suffix ? "bg-brand-500 text-navy" : "text-fg-muted hover:text-fg"}`}
            >
              {k.label}
            </button>
          ))}
        </div>
      </div>

      <NextNumberBox key={`${viewKey}-${data.nextNumber}`} data={data} hint={hint?.key === viewKey ? hint.text : ""} />

      {data.rows.length === 0 ? (
        <p className="rounded-[16px] bg-card-inset py-10 text-center text-sm text-fg-muted">ยังไม่มี Folder ID ในเดือนนี้</p>
      ) : (
        <div className="overflow-x-auto rounded-[14px] border border-line">
          <table className="w-full min-w-[820px] text-left text-sm max-lg:[&_tr>*:first-child]:sticky max-lg:[&_tr>*:first-child]:left-0 max-lg:[&_tr>*:first-child]:z-[1] max-lg:[&_tr>*:first-child]:bg-card relative">
            <thead className="bg-card-inset text-xs text-fg-muted">
              <tr>
                {["Folder ID", "Project", "Tasks using it", "Issued by / when", "Status", ""].map((h, i) => (
                  <th key={i} scope="col" className="px-4 py-2.5 font-semibold">
                    {h || <span className="sr-only">Actions</span>}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {data.rows.map((r) => {
                const shown = r.tasks.slice(0, 2);
                return (
                  <tr key={r.id} className="border-t border-line-subtle">
                    <td className="px-4 py-3 font-mono font-semibold text-fg">
                      <span className="flex items-center gap-2">
                        {r.id}
                        {r.archive && <ArchiveBadge />}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-fg">{r.project ?? "–"}</td>
                    <td className="px-4 py-3">
                      {r.tasks.length === 0 ? (
                        <span className="text-fg-muted">–</span>
                      ) : (
                        <span className="flex flex-col gap-0.5">
                          {shown.map((t) => (
                            <a key={t.id} href={t.href} className="truncate text-fg hover:underline focus-visible:outline-2 focus-visible:outline-brand-500">
                              {t.title}
                            </a>
                          ))}
                          {r.tasks.length > 2 && <span className="text-xs text-fg-muted">+{r.tasks.length - 2}</span>}
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-xs text-fg-muted">{r.issuedBy || r.issuedAt ? [r.issuedBy, r.issuedAt].filter(Boolean).join(" · ") : "–"}</td>
                    <td className="px-4 py-3">
                      <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-semibold ${r.status === "used" ? "bg-success/15 text-success" : "bg-track text-fg-muted"}`}>
                        <span aria-hidden="true" className={`size-1.5 rounded-full ${r.status === "used" ? "bg-success" : "bg-fg-muted"}`} />
                        {r.status === "used" ? "ใช้งาน" : "ว่าง"}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right">
                      {r.status === "used" && !r.archive && (
                        <button type="button" onClick={() => setEditing(r)} className="text-sm font-semibold text-[#ff5100] hover:underline focus-visible:outline-2 focus-visible:outline-brand-500">
                          แก้ไข
                        </button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      <Modal open={!!editing} onClose={() => setEditing(null)} title="แก้ไข Folder ID" size="md">
        {editing && (
          <EditDialog
            key={editing.id}
            row={editing}
            onClose={() => setEditing(null)}
            onDone={(res) => {
              setEditing(null);
              const freed = parseFolderId(res.from);
              if (freed && res.count) {
                setHint({ key: `${freed.yymm}-${freed.suffix}`, text: `เลข ${pad3(freed.seq)} ว่างแล้ว — ตั้ง Next number เป็น ${freed.seq} หากต้องการใช้ต่อ` });
              }
              router.refresh();
            }}
          />
        )}
      </Modal>
    </section>
  );
}
