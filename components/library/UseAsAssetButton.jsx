"use client";

// "ใช้เป็น Related Asset" (round 69): search the Post / Article tasks the viewer
// can edit (server-side: app/(app)/library/actions.js), pick one → the asset is
// appended to its Related Assets through the same rules as the edit form. The
// dialog's search box and result list are dialog-local UI state; the page's own
// filters stay in the URL.

import { useEffect, useRef, useState, useTransition } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import { Link2, Loader2, Search } from "lucide-react";
import Modal from "@/components/ui/Modal";
import { toast } from "@/components/ui/Toast";
import { withSearchParams } from "@/lib/tasks/panelUrl";
import { addRelatedAssetAction, searchAssetTargetsAction } from "@/app/(app)/library/actions";

export default function UseAsAssetButton({ assetId, assetTitle }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="inline-flex min-h-10 flex-1 items-center justify-center gap-1.5 rounded-[12px] bg-[#ff5100] px-3 text-sm font-semibold text-white hover:bg-[#e64900] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-500"
      >
        <Link2 className="size-4" aria-hidden="true" />
        ใช้เป็น Related Asset
      </button>
      <Modal open={open} onClose={() => setOpen(false)} title="ใช้เป็น Related Asset" description={`เพิ่ม “${assetTitle}” ในงาน Post หรือ Article ที่คุณแก้ไขได้`} closeOnBackdrop>
        {open && <Picker assetId={assetId} onDone={() => setOpen(false)} />}
      </Modal>
    </>
  );
}

function Picker({ assetId, onDone }) {
  const [rows, setRows] = useState(null);
  const [error, setError] = useState("");
  const [pending, startTransition] = useTransition();
  const [adding, setAdding] = useState(null);
  const timer = useRef(null);
  const pathname = usePathname();
  const sp = useSearchParams();

  const search = (q) =>
    startTransition(async () => {
      const res = await searchAssetTargetsAction(assetId, q);
      setError(res.ok ? "" : res.error);
      setRows(res.rows ?? []);
    });

  useEffect(() => {
    search("");
    return () => clearTimeout(timer.current);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- first load only
  }, []);

  const add = (row) => {
    setAdding(row.id);
    startTransition(async () => {
      const res = await addRelatedAssetAction(assetId, row.id);
      setAdding(null);
      if (!res.ok) {
        setError(res.error);
        return;
      }
      const href = `${pathname}${withSearchParams(sp.toString(), { task: res.task.id })}`;
      toast(`เพิ่มใน “${res.task.title}” แล้ว`, { action: { label: "เปิดงาน", href } });
      onDone();
    });
  };

  return (
    <div className="flex flex-col gap-3">
      <label className="relative block">
        <span className="sr-only">ค้นหางาน Post หรือ Article</span>
        <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-fg-muted" aria-hidden="true" />
        <input
          type="search"
          autoFocus
          onChange={(e) => {
            const v = e.target.value;
            clearTimeout(timer.current);
            timer.current = setTimeout(() => search(v), 300);
          }}
          placeholder="ค้นหาชื่องาน Post / Article…"
          className="min-h-10 w-full rounded-[12px] border border-line bg-card-inset pr-3 pl-9 text-sm text-fg outline-none focus:border-brand-500 focus:ring-1 focus:ring-brand-500"
        />
      </label>
      <p role="alert" className="min-h-4 text-xs text-danger">{error}</p>
      {rows == null ? (
        <p className="flex items-center gap-2 py-6 text-sm text-fg-muted">
          <Loader2 className="size-4 animate-spin" aria-hidden="true" />
          กำลังโหลด…
        </p>
      ) : rows.length === 0 ? (
        <p className="py-6 text-center text-sm text-fg-muted">ไม่พบงาน Post / Article ที่คุณแก้ไขได้ (หรือทุกงานมีชิ้นงานนี้แล้ว)</p>
      ) : (
        <ul className="flex max-h-80 flex-col gap-1 overflow-y-auto">
          {rows.map((r) => (
            <li key={r.id}>
              <button
                type="button"
                disabled={pending}
                onClick={() => add(r)}
                className="flex w-full items-center gap-3 rounded-[12px] border border-line px-3 py-2.5 text-left hover:bg-card-inset disabled:opacity-60"
              >
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-semibold text-fg">{r.title}</span>
                  <span className="block text-xs text-fg-muted">
                    {r.type === "post" ? "Post" : "Article"} · {r.scope} · {r.statusLabel}
                  </span>
                </span>
                {adding === r.id ? <Loader2 className="size-4 animate-spin text-fg-muted" aria-hidden="true" /> : <span className="text-xs font-semibold text-[#ff5100]">เพิ่ม</span>}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
