"use client";

// Task Detail → Brief & Reference (round 61; Figma 437:399 tab, 437:809 Shoot
// Mode). Production: its own data; a Clip with a Related Production: THAT
// Production's, read-only (no composer / edit / delete; Shoot Mode read-only).
//
// Data: loadBriefAction(panel.id) — the server resolves the Production and the
// rights (lib/tasks/briefRefStore.js). Polled while visible: every 30 s in the
// tab, every 15 s in Shoot Mode. Only the newest answer is applied (a poll that
// started before a write never overwrites the write's result). Drafts (the
// timecode row, the note composer) live HERE, outside the lists, so a poll never
// clobbers typing, and the tab and Shoot Mode share them.

import { useCallback, useEffect, useId, useRef, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import { Clapperboard, Expand, Loader2, Pencil, X } from "lucide-react";
import Modal from "@/components/ui/Modal";
import { useMediaQuery } from "@/components/ui/useMediaQuery";
import { buttonClass } from "@/components/ui/Button";
import { toast } from "@/components/ui/Toast";
import { isOwnDialogEvent, useCloseWhenHidden } from "@/components/ui/dialogLifecycle";
import { FieldError, input, label } from "@/components/projects/ProjectForm";
import { invalidateTaskPanel } from "@/components/tasks/panelCache";
import { ExtraNotesPanel, TimecodePanel } from "@/components/tasks/BriefRefSections";
import { CLIP_TITLE_MAX, PROGRAMMES_MAX } from "@/lib/tasks/briefRef";
import MultiPersonPicker from "@/components/tasks/MultiPersonPicker";
import { loadBriefAction, saveBriefCardAction } from "@/app/(app)/projects/brief-actions";

const POLL_TAB_MS = 30_000;
const POLL_SHOOT_MS = 15_000;

/** Tab data + writes. run(fn, { toast, quietFields, activity }) → the action's result. */
function useBriefData(taskId, pollMs) {
  const [state, setState] = useState({ data: null, error: "" });
  const [saving, setSaving] = useState(0);
  const seq = useRef(0); // request order
  const applied = useRef(0); // newest applied
  const busy = useRef(0);

  const apply = useCallback((n, data) => {
    if (n < applied.current) return;
    applied.current = n;
    setState({ data, error: "" });
  }, []);

  const load = useCallback(async () => {
    const n = ++seq.current;
    try {
      const res = await loadBriefAction(taskId);
      if (res?.ok) apply(n, res.data);
      else if (n >= applied.current) setState((s) => ({ ...s, error: res?.error ?? "โหลดไม่สำเร็จ" }));
    } catch {
      if (n >= applied.current) setState((s) => ({ ...s, error: s.data ? s.error : "โหลดไม่สำเร็จ ตรวจสอบการเชื่อมต่อ" }));
    }
  }, [taskId, apply]);

  // First load (the panel's own pattern: the answer is applied in the callback).
  useEffect(() => {
    const n = ++seq.current;
    loadBriefAction(taskId)
      .then((res) => {
        if (res?.ok) apply(n, res.data);
        else if (n >= applied.current) setState((s) => ({ ...s, error: res?.error ?? "โหลดไม่สำเร็จ" }));
      })
      .catch(() => {
        if (n >= applied.current) setState((s) => ({ ...s, error: "โหลดไม่สำเร็จ ตรวจสอบการเชื่อมต่อ" }));
      });
  }, [taskId, apply]);

  // Poll while the page is visible and nothing is being saved; catch up on return.
  useEffect(() => {
    const tick = () => {
      if (document.visibilityState === "visible" && busy.current === 0) load();
    };
    const timer = setInterval(tick, pollMs);
    document.addEventListener("visibilitychange", tick);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", tick);
    };
  }, [load, pollMs]);

  const run = useCallback(
    async (fn, opts = {}) => {
      const n = ++seq.current;
      busy.current += 1;
      setSaving((v) => v + 1);
      let res;
      try {
        res = await fn();
      } catch {
        res = { ok: false, error: "บันทึกไม่สำเร็จ ตรวจสอบการเชื่อมต่อ" };
      }
      busy.current -= 1;
      setSaving((v) => v - 1);
      if (res?.ok) {
        apply(n, res.data);
        if (opts.toast) toast(opts.toast);
        if (opts.activity) invalidateTaskPanel(); // the Activity tab shows the entry
      } else if (!(opts.quietFields && res?.fieldErrors)) {
        toast(res?.error ?? "Something went wrong.", { tone: "error" });
      }
      return res;
    },
    [apply]
  );

  return { ...state, saving: saving > 0, run, reload: load };
}

// Round 62.2: รายการ = the presenter picker (MultiPersonPicker) over saved names
// only — chips, type-to-search, "เพิ่ม “name”" / Enter adds a new name, saved to
// the shared list on save (lib/tasks/briefProgrammes.js).
const PROGRAMME_TEXTS = {
  placeholder: "ค้นหา หรือพิมพ์ชื่อรายการ",
  add: (name) => (
    <>
      เพิ่ม “<span className="font-semibold">{name}</span>”
    </>
  ),
  badge: null,
  chips: "รายการที่เลือก",
  list: "รายการ",
  full: (max) => `สูงสุด ${max} รายการ`,
  isNew: "ใหม่",
};

/** The รายการ chips (the "9Gen9AI" chip style). */
function ProgrammeChips({ names }) {
  return (
    <span className="flex flex-wrap gap-1.5">
      {names.map((n) => (
        <span key={n} className="inline-flex max-w-full truncate rounded-full bg-plan-soft px-2.5 py-0.5 text-xs font-semibold text-plan-fg">
          {n}
        </span>
      ))}
    </span>
  );
}

/** แก้ไข Brief: ชื่อคลิป + รายการ (several; empty = the project name). */
function BriefModal({ open, onClose, data, run, taskId }) {
  const [clipTitle, setClipTitle] = useState(data.brief.clipTitle);
  const [programmes, setProgrammes] = useState(data.brief.entries ?? []);
  const [errors, setErrors] = useState({});
  const [pending, setPending] = useState(false);
  const submit = async (e) => {
    e.preventDefault();
    setPending(true);
    const posted = programmes.map((e) => (e.id ? { id: e.id } : { name: e.name }));
    const res = await run(() => saveBriefCardAction(taskId, { clipTitle, programmes: posted }), { quietFields: true, activity: true, toast: "บันทึก Brief แล้ว" });
    setPending(false);
    if (res?.ok) onClose();
    else setErrors(res?.fieldErrors ?? {});
  };
  return (
    <Modal open={open} onClose={onClose} title="แก้ไข Brief" description="ข้อมูลอ้างอิงสำหรับวันถ่ายทำ">
      <form onSubmit={submit} className="flex flex-col gap-4" noValidate>
        <div>
          <label htmlFor="brief-clip-title" className={label}>
            ชื่อคลิป
          </label>
          <input
            id="brief-clip-title"
            value={clipTitle}
            maxLength={CLIP_TITLE_MAX}
            onChange={(e) => setClipTitle(e.target.value)}
            className={input}
            aria-invalid={!!errors.clipTitle || undefined}
            aria-describedby="brief-clip-title-error"
          />
          <FieldError id="brief-clip-title-error" error={errors.clipTitle} />
        </div>
        <div>
          <label htmlFor="brief-programme" id="brief-programme-label" className={label}>
            รายการ
          </label>
          <MultiPersonPicker
            id="brief-programme"
            people={[]}
            externals={data.brief.options ?? []}
            value={programmes}
            onChange={setProgrammes}
            allowExternal
            savedOnEmpty
            enterAdds
            max={PROGRAMMES_MAX}
            icon={Clapperboard}
            texts={PROGRAMME_TEXTS}
            error={errors.programmes}
            emptyText="ยังไม่มีรายการที่บันทึกไว้ — พิมพ์ชื่อแล้วกด Enter"
          />
          <p id="brief-programme-hint" className="mt-1.5 text-xs text-fg-muted">
            เว้นว่าง = ใช้ชื่อโปรเจกต์{data.brief.fallback ? ` (${data.brief.fallback})` : ""}
          </p>
          <FieldError id="brief-programme-error" error={errors.programmes} />
        </div>
        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <button type="button" onClick={onClose} className={buttonClass("secondary")}>
            ยกเลิก
          </button>
          <button type="submit" disabled={pending} className={buttonClass("primary")}>
            {pending && <Loader2 className="size-4 animate-spin" aria-hidden="true" />}
            บันทึก
          </button>
        </div>
      </form>
    </Modal>
  );
}

function BriefCard({ brief }) {
  return (
    <dl className="rounded-[14px] border border-line bg-card-inset/60 px-4 py-1">
      <div className="grid grid-cols-[6rem_minmax(0,1fr)] items-baseline gap-3 py-2.5 text-sm">
        <dt className="text-fg-muted">ชื่อคลิป</dt>
        <dd className="min-w-0 break-words font-medium text-fg">{brief.clipTitle || <span className="font-normal text-fg-muted">—</span>}</dd>
      </div>
      <div className="grid grid-cols-[6rem_minmax(0,1fr)] items-center gap-3 border-t border-line-subtle py-2.5 text-sm">
        <dt className="text-fg-muted">รายการ</dt>
        <dd className="min-w-0">
          {brief.programmes.length ? (
            <ProgrammeChips names={brief.programmes} />
          ) : brief.fallback ? (
            <ProgrammeChips names={[brief.fallback]} />
          ) : (
            <span className="text-fg-muted">—</span>
          )}
        </dd>
      </div>
    </dl>
  );
}

const noSubscribe = () => () => {};
const useMounted = () => useSyncExternalStore(noSubscribe, () => true, () => false);

/**
 * Shoot Mode: a full-viewport native <dialog> (top layer — above the Task Detail
 * drawer, which is a dialog too), portalled to <body>; Esc / × close it. Same
 * nested-dialog rules as Modal (round 58.1): only its OWN close counts.
 */
//
// Round 88 `mobile` (< lg): the title wraps, and the CONTENT follows the VISUAL
// viewport (height + offset) so the on-screen keyboard never covers the dock.
// Round 94: it follows the theme toggle at every width (round 88's forced dark is
// reversed), and the dialog itself always covers the whole screen over an opaque
// backdrop — sizing the dialog to the visual viewport let the Task Detail action
// bar (a grey band with the pencil) show below it on a tablet.
function ShootMode({ onClose, data, saving, mobile = false, children }) {
  const ref = useRef(null);
  const mounted = useMounted();
  const silentRef = useCloseWhenHidden(ref, mounted);
  const titleId = useId();
  const [vv, setVv] = useState(null);
  useEffect(() => {
    const v = typeof window !== "undefined" ? window.visualViewport : null;
    if (!mobile || !v) return undefined;
    const on = () => setVv({ height: v.height, top: v.offsetTop });
    on();
    v.addEventListener("resize", on);
    v.addEventListener("scroll", on);
    return () => {
      v.removeEventListener("resize", on);
      v.removeEventListener("scroll", on);
    };
  }, [mobile]);
  useEffect(() => {
    const d = ref.current;
    if (d && !d.open) d.showModal();
  }, [mounted]);
  // Round 62.2: every รายการ (else the project name, as on the card).
  const programmes = data.brief.programmes.length ? data.brief.programmes : [data.brief.fallback].filter(Boolean);
  const sub = [
    programmes.length ? `รายการ ${programmes.join(", ")}` : "",
    data.people.videographers.length ? `Videographer: ${data.people.videographers.join(", ")}` : "",
    data.people.presenters.length ? `ผู้ดำเนินรายการ: ${data.people.presenters.join(", ")}` : "",
  ].filter(Boolean);
  const dialog = (
    <dialog
      ref={ref}
      onClose={(e) => {
        if (!isOwnDialogEvent(e)) return;
        if (silentRef.current) {
          silentRef.current = false;
          return;
        }
        onClose();
      }}
      onSubmit={(e) => e.stopPropagation()}
      aria-labelledby={titleId}
      className="fixed inset-0 m-0 h-dvh max-h-none w-screen max-w-none overflow-hidden bg-page p-0 text-fg backdrop:bg-page"
    >
      <div className="flex h-full flex-col" style={mobile && vv ? { height: vv.height, transform: `translateY(${vv.top}px)` } : undefined}>
        <header className="flex shrink-0 items-start gap-4 border-b border-line px-4 py-3 sm:px-7 sm:py-4">
          <div className="min-w-0 flex-1">
            <h2 id={titleId} className={`text-h2 sm:text-xl ${mobile ? "break-words" : "truncate"}`}>
              {[data.title, data.brief.clipTitle].filter(Boolean).join(" · ")}
            </h2>
            {sub.length > 0 && <p className={`mt-0.5 text-xs text-fg-muted sm:text-sm ${mobile ? "break-words" : "truncate"}`}>{sub.join(" · ")}</p>}
          </div>
          <p className="mt-2 flex shrink-0 items-center gap-1.5 text-xs" aria-live="polite">
            {data.linked ? (
              <span className="text-fg-muted">ดูอย่างเดียว</span>
            ) : saving ? (
              <>
                <Loader2 className="size-3.5 animate-spin text-fg-muted" aria-hidden="true" />
                <span className="text-fg-muted">กำลังบันทึก…</span>
              </>
            ) : (
              <>
                <span className="size-2 rounded-full bg-success" aria-hidden="true" />
                <span className="text-success">บันทึกแล้ว</span>
              </>
            )}
          </p>
          <button
            type="button"
            onClick={() => ref.current?.close()}
            aria-label="ปิด Full Screen"
            data-autofocus
            className="flex size-11 shrink-0 items-center justify-center rounded-[12px] border border-line text-fg-muted hover:bg-card-inset hover:text-fg focus-visible:outline-2 focus-visible:outline-brand-500"
          >
            <X className="size-5" aria-hidden="true" />
          </button>
        </header>
        {children}
      </div>
    </dialog>
  );
  return mounted ? createPortal(dialog, document.body) : dialog;
}

/**
 * Round 88: mobile Shoot Mode body — portrait: a two-segment switch (Timecode notes
 * | โน้ตเพิ่มเติม · N) over ONE panel; a landscape phone: both side by side.
 */
function ShootMobileBody({ shared, data, fileId, setFileId, draft, setDraft, filter, setFilter, composer, setComposer }) {
  const landscape = useMediaQuery("(orientation: landscape)");
  const [seg, setSeg] = useState("tc");
  const tc = <TimecodePanel {...shared} large mobile fileId={fileId} setFileId={setFileId} draft={draft} setDraft={setDraft} />;
  const notes = <ExtraNotesPanel {...shared} large filter={filter} setFilter={setFilter} composer={composer} setComposer={setComposer} />;
  if (landscape) {
    return (
      <div className="grid min-h-0 flex-1 grid-cols-2">
        <div className="flex min-h-0 flex-col border-r border-line p-3 [&>section]:h-auto [&>section]:flex-1">{tc}</div>
        <div className="flex min-h-0 flex-col p-3 [&>section]:h-auto [&>section]:flex-1">{notes}</div>
      </div>
    );
  }
  const segBtn = (key, text) => (
    <button
      type="button"
      role="tab"
      aria-selected={seg === key}
      onClick={() => setSeg(key)}
      className={`min-h-10 rounded-[10px] px-2 text-sm font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-brand-500 ${seg === key ? "bg-card text-fg shadow-sm" : "text-fg-muted"}`}
    >
      {text}
    </button>
  );
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div role="tablist" aria-label="ส่วนของ Shoot Mode" className="mx-4 mt-3 grid shrink-0 grid-cols-2 gap-1 rounded-[12px] border border-line bg-card-inset p-1">
        {segBtn("tc", "Timecode notes")}
        {segBtn("notes", `โน้ตเพิ่มเติม · ${data.noteCounts.all}`)}
      </div>
      <div className="flex min-h-0 flex-1 flex-col p-4 pb-[calc(1rem+env(safe-area-inset-bottom))] [&>section]:h-auto [&>section]:flex-1">{seg === "tc" ? tc : notes}</div>
    </div>
  );
}

export default function BriefRefTab({ panel, mobile = false }) {
  const taskId = panel.id;
  const [shoot, setShoot] = useState(false);
  const { data, error, saving, run, reload } = useBriefData(taskId, shoot ? POLL_SHOOT_MS : POLL_TAB_MS);
  const [briefOpen, setBriefOpen] = useState(false);
  // Shared by the tab and Shoot Mode.
  const [fileId, setFileId] = useState("");
  const [noteFilter, setNoteFilter] = useState("all");
  const [draft, setDraft] = useState({ time: "", text: "" });
  const [composer, setComposer] = useState({ html: "", file: "", key: 0 });

  if (!data) {
    return error ? (
      <div className="rounded-[12px] bg-card-inset py-10 text-center text-sm text-fg-muted">
        <p>{error}</p>
        <button type="button" onClick={reload} className={buttonClass("secondary", "mt-3 min-h-9")}>
          ลองอีกครั้ง
        </button>
      </div>
    ) : (
      <p aria-busy="true" className="flex items-center justify-center gap-2 rounded-[12px] bg-card-inset py-10 text-sm text-fg-muted">
        <Loader2 className="size-4 animate-spin" aria-hidden="true" />
        กำลังโหลด…
      </p>
    );
  }
  const filter = noteFilter === "all" || data.files.some((f) => f.id === noteFilter) ? noteFilter : "all";
  const shared = { data, run, taskId };

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h4 className={`font-bold text-fg ${mobile ? "text-h2" : "text-lg"}`}>Brief &amp; Reference</h4>
          <p className="mt-0.5 text-xs text-fg-muted">
            {mobile
              ? [data.linked ? `ดูอย่างเดียว · จาก ${panel.briefRef?.label ?? "Production"}` : "", data.savedLabel ? `บันทึกอัตโนมัติ ${data.savedLabel}` : ""].filter(Boolean).join(" · ")
              : (
                <>
                  {data.linked ? `ดูอย่างเดียว · จาก ${panel.briefRef?.label ?? "Production"}` : "ข้อมูลอ้างอิงสำหรับวันถ่ายทำ"}
                  {data.savedLabel && ` · บันทึกอัตโนมัติ ${data.savedLabel}`}
                </>
              )}
          </p>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          {data.rights.canEditBrief && (
            <button
              type="button"
              onClick={() => setBriefOpen(true)}
              aria-label={mobile ? "แก้ไข Brief" : undefined}
              className={buttonClass("secondary", `min-h-10 normal-case ${mobile ? "w-10 px-0" : ""}`)}
            >
              <Pencil className="size-4" aria-hidden="true" />
              {!mobile && "แก้ไข Brief"}
            </button>
          )}
          <button type="button" onClick={() => setShoot(true)} className={buttonClass("primary", "min-h-10 normal-case")}>
            <Expand className="size-4" aria-hidden="true" />
            Full Screen
          </button>
        </div>
      </div>

      <BriefCard brief={data.brief} />

      {shoot ? (
        <p className="rounded-[12px] bg-card-inset py-8 text-center text-sm text-fg-muted">กำลังเปิด Full Screen</p>
      ) : (
        <>
          <TimecodePanel {...shared} compact={mobile} fileId={fileId} setFileId={setFileId} draft={draft} setDraft={setDraft} />
          <ExtraNotesPanel {...shared} compact={mobile} filter={filter} setFilter={setNoteFilter} composer={composer} setComposer={setComposer} />
        </>
      )}

      {briefOpen && <BriefModal open onClose={() => setBriefOpen(false)} data={data} run={run} taskId={taskId} />}

      {shoot && (
        <ShootMode onClose={() => setShoot(false)} data={data} saving={saving} mobile={mobile}>
          {mobile ? (
            <ShootMobileBody
              shared={shared}
              data={data}
              fileId={fileId}
              setFileId={setFileId}
              draft={draft}
              setDraft={setDraft}
              filter={filter}
              setFilter={setNoteFilter}
              composer={composer}
              setComposer={setComposer}
            />
          ) : (
          <div className="grid min-h-0 flex-1 grid-rows-[minmax(0,1fr)_minmax(0,1fr)] lg:grid-cols-[minmax(0,4fr)_minmax(0,3fr)] lg:grid-rows-1">
            <div className="flex min-h-0 flex-col border-b border-line p-4 sm:p-7 lg:border-b-0 lg:border-r">
              <TimecodePanel {...shared} large fileId={fileId} setFileId={setFileId} draft={draft} setDraft={setDraft} />
            </div>
            <div className="flex min-h-0 flex-col p-4 sm:p-7">
              <ExtraNotesPanel {...shared} large filter={filter} setFilter={setNoteFilter} composer={composer} setComposer={setComposer} />
            </div>
          </div>
          )}
        </ShootMode>
      )}
    </div>
  );
}
