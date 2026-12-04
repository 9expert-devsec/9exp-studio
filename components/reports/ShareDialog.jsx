"use client";

// "แชร์ลิงก์ Playlist ชั่วคราว" (round 68) — Manager / superadmin only (the page
// renders it only for them; the actions re-check full access on the server).
// Creates a read-only public link /s/{token}. The raw token and the PIN come back
// ONCE from the create action: shown here (read-only field, copy buttons) and kept
// only in this component's memory — the server stores hashes only, so older links
// have no copy button.

import { useState, useTransition } from "react";
import { Check, Copy, KeyRound, Loader2, Share2 } from "lucide-react";
import { CopyIconButton, useCopy } from "@/components/ui/CopyButton";
import Modal from "@/components/ui/Modal";
import TimePicker from "@/components/ui/TimePicker";
import { toast } from "@/components/ui/Toast";
import { formatThaiDateTime } from "@/lib/projects/format";
import { DEFAULT_EXPIRY, EXPIRY_PRESETS } from "@/lib/share/constants";
import { createShareLinkAction, revokeShareLinkAction } from "@/app/(app)/reports/share-actions";

const DAY = 86_400_000;
// Round 81: the shared formatter already reads "11 Dec 2026 · 15:29".
const dot = (d) => formatThaiDateTime(d);
const seg = (on) =>
  `min-h-9 rounded-[10px] px-3 text-sm font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-brand-500 ${
    on ? "bg-[#ff5100] text-white shadow-sm" : "text-fg-muted hover:text-fg"
  }`;
const sectionLabel = "text-xs font-semibold tracking-wide text-fg-muted";

function Switch({ checked, onChange, label }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      onClick={() => onChange(!checked)}
      className="flex w-full items-center justify-between gap-3 rounded-[12px] px-1 py-1.5 text-sm text-fg focus-visible:outline-2 focus-visible:outline-brand-500"
    >
      {label}
      <span className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors ${checked ? "bg-[#ff5100]" : "bg-track"}`} aria-hidden="true">
        <span className={`size-4 rounded-full bg-white shadow transition-transform ${checked ? "translate-x-4.5" : "translate-x-0.5"}`} />
      </span>
    </button>
  );
}

/** Custom expiry → ISO in Bangkok time (UTC+7, no DST). */
const bangkokIso = (date, time) => (date && /^\d{2}:\d{2}$/.test(time) ? `${date}T${time}:00+07:00` : null);

export default function ShareDialog({ playlists, links }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="inline-flex min-h-10 items-center gap-2 rounded-[12px] bg-[#ff5100] px-4 text-sm font-semibold text-white shadow-sm hover:bg-[#e64900] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-500"
      >
        <Share2 className="size-4" aria-hidden="true" />
        แชร์ลิงก์ชั่วคราว
      </button>
      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title="แชร์ลิงก์ Playlist ชั่วคราว"
        description="คนที่ได้ลิงก์ดูได้โดยไม่ต้องล็อกอิน · ดูอย่างเดียว · ลิงก์ปิดเองเมื่อหมดอายุ"
        size="md"
        closeOnBackdrop
      >
        {open && <ShareForm playlists={playlists} links={links} />}
      </Modal>
    </>
  );
}

function ShareForm({ playlists, links }) {
  const [scope, setScope] = useState("all");
  const [picked, setPicked] = useState([]);
  const [expiry, setExpiry] = useState(DEFAULT_EXPIRY);
  const [customDate, setCustomDate] = useState("");
  const [customTime, setCustomTime] = useState("18:00");
  const [showViews, setShowViews] = useState(true);
  const [withPin, setWithPin] = useState(false);
  const [created, setCreated] = useState(null); // { id, url, pin }
  const [error, setError] = useState("");
  const [now] = useState(() => Date.now());
  const [pending, startTransition] = useTransition();
  const { state: copyState, copy } = useCopy();

  const preset = EXPIRY_PRESETS.find((p) => p.key === expiry);
  const customIso = bangkokIso(customDate, customTime);
  const expiresAt = preset?.ms ? new Date(now + preset.ms) : customIso ? new Date(customIso) : null;
  const customBad = expiry === "custom" && (!expiresAt || expiresAt.getTime() <= now + 60_000 || expiresAt.getTime() > now + 90 * DAY);
  const minDate = new Date(now).toLocaleDateString("en-CA", { timeZone: "Asia/Bangkok" });
  const maxDate = new Date(now + 90 * DAY).toLocaleDateString("en-CA", { timeZone: "Asia/Bangkok" });

  const create = () => {
    setError("");
    startTransition(async () => {
      const res = await createShareLinkAction({
        allPlaylists: scope === "all",
        playlistIds: picked,
        expiry,
        customExpiry: expiry === "custom" ? customIso : null,
        showViews,
        withPin,
      });
      if (!res?.ok) {
        setError(res?.error ?? "สร้างลิงก์ไม่สำเร็จ");
        return;
      }
      const url = `${window.location.origin}/s/${res.token}`;
      setCreated({ id: res.row.id, url, pin: res.pin });
      await copy(url);
    });
  };

  const toggle = (id) => setPicked((cur) => (cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id]));

  return (
    <div className="flex flex-col gap-5">
      <fieldset className="flex flex-col gap-2">
        <legend className={`${sectionLabel} mb-2`}>แชร์อะไร</legend>
        <div className="grid gap-2 sm:grid-cols-2">
          {[
            ["all", "ทุก playlist ของช่อง", `${playlists.length.toLocaleString("en-US")} playlist สาธารณะ`],
            ["pick", "เลือก playlist", picked.length ? `เลือกแล้ว ${picked.length}` : "เลือกเฉพาะบาง playlist"],
          ].map(([k, title, sub]) => (
            <label
              key={k}
              className={`flex cursor-pointer items-start gap-2.5 rounded-[14px] border p-3 ${
                scope === k ? "border-[#ffb98a] bg-[#fff4ec] dark:border-brand-500/45 dark:bg-brand-500/12" : "border-line"
              }`}
            >
              <input type="radio" name="share-scope" checked={scope === k} onChange={() => setScope(k)} className="mt-0.5 size-4 accent-[#ff5100]" />
              <span>
                <span className="block text-sm font-semibold text-fg">{title}</span>
                <span className="block text-xs text-fg-muted">{sub}</span>
              </span>
            </label>
          ))}
        </div>
        {scope === "pick" && (
          <div className="flex max-h-40 flex-wrap gap-1.5 overflow-y-auto rounded-[12px] border border-line p-2" role="group" aria-label="เลือก playlist">
            {playlists.map((p) => {
              const on = picked.includes(p.id);
              return (
                <button
                  key={p.id}
                  type="button"
                  aria-pressed={on}
                  onClick={() => toggle(p.id)}
                  className={`inline-flex max-w-full items-center gap-1 rounded-full border px-2.5 py-1 text-xs font-medium ${
                    on ? "border-[#ff5100] bg-[#ff5100] text-white" : "border-line text-fg hover:bg-card-inset"
                  }`}
                >
                  {on && <Check className="size-3" aria-hidden="true" />}
                  <span className="truncate">{p.title}</span>
                </button>
              );
            })}
          </div>
        )}
      </fieldset>

      <fieldset className="flex flex-col gap-2">
        <legend className={`${sectionLabel} mb-2`}>อายุลิงก์</legend>
        <div role="group" className="inline-flex w-fit flex-wrap gap-0.5 rounded-[12px] bg-card-inset p-1">
          {EXPIRY_PRESETS.map((p) => (
            <button key={p.key} type="button" aria-pressed={expiry === p.key} onClick={() => setExpiry(p.key)} className={seg(expiry === p.key)}>
              {p.label}
            </button>
          ))}
        </div>
        {expiry === "custom" && (
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <input
              type="date"
              value={customDate}
              min={minDate}
              max={maxDate}
              onChange={(e) => setCustomDate(e.target.value)}
              aria-label="วันหมดอายุ"
              className="min-h-9 rounded-[10px] border border-line bg-card px-2.5 text-sm text-fg outline-none focus:border-brand-500"
            />
            <TimePicker id="share-expiry-time" value={customTime} onChange={setCustomTime} ariaLabel="เวลาหมดอายุ" className="w-28" />
            <span className="text-xs text-fg-muted">สูงสุด 90 วัน</span>
          </div>
        )}
        <p className={`text-xs ${customBad ? "text-danger" : "text-fg-muted"}`}>
          {expiresAt && !customBad ? `หมดอายุ ${dot(expiresAt)}` : "เลือกวันและเวลาในอนาคต ไม่เกิน 90 วัน"}
        </p>
      </fieldset>

      <fieldset className="flex flex-col gap-1">
        <legend className={`${sectionLabel} mb-1`}>ตัวเลือก</legend>
        <Switch checked={showViews} onChange={setShowViews} label="แสดงยอดวิว" />
        <Switch checked={withPin} onChange={setWithPin} label="ตั้งรหัส PIN 6 หลัก" />
      </fieldset>

      <div className="flex flex-col gap-2">
        <button
          type="button"
          onClick={create}
          disabled={pending || customBad || (scope === "pick" && picked.length === 0)}
          className="inline-flex min-h-10 items-center justify-center gap-2 rounded-[12px] bg-[#ff5100] px-4 text-sm font-semibold text-white hover:bg-[#e64900] disabled:cursor-not-allowed disabled:opacity-60"
        >
          {pending ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : copyState === "copied" ? <Check className="size-4" aria-hidden="true" /> : <Copy className="size-4" aria-hidden="true" />}
          {copyState === "copied" ? "คัดลอกแล้ว" : "สร้าง & คัดลอก"}
        </button>
        <p role="alert" className="min-h-4 text-xs text-danger">{error}</p>
        {created && (
          <div className="flex flex-col gap-2 rounded-[14px] bg-card-inset p-3">
            <label className="flex items-center gap-2">
              <span className="sr-only">ลิงก์ที่สร้าง</span>
              <input readOnly value={created.url} onFocus={(e) => e.target.select()} className="min-h-9 min-w-0 flex-1 rounded-[10px] border border-line bg-card px-2.5 font-mono text-xs text-fg" />
              <CopyIconButton value={created.url} label="ลิงก์" size="md" />
            </label>
            {created.pin && (
              <p className="flex flex-wrap items-center gap-2 text-sm text-fg">
                <KeyRound className="size-4 text-[#ff5100]" aria-hidden="true" />
                PIN: <span className="font-mono text-base font-bold tracking-[0.2em]">{created.pin}</span>
                <CopyIconButton value={created.pin} label="PIN" />
                <span className="w-full text-xs text-warning">แสดงครั้งเดียว — คัดลอกเก็บไว้ส่งให้ผู้รับแยกจากลิงก์</span>
              </p>
            )}
          </div>
        )}
      </div>

      <ActiveLinks links={links} created={created} />
    </div>
  );
}

function ActiveLinks({ links, created }) {
  const [confirm, setConfirm] = useState(null);
  const [pending, startTransition] = useTransition();
  const revoke = (id) =>
    startTransition(async () => {
      const res = await revokeShareLinkAction(id);
      setConfirm(null);
      toast(res?.ok ? "ยกเลิกลิงก์แล้ว" : res?.error ?? "ยกเลิกลิงก์ไม่สำเร็จ", { tone: res?.ok ? "success" : "error" });
    });

  return (
    <section className="flex flex-col gap-2 border-t border-line pt-4">
      <h3 className={sectionLabel}>ลิงก์ที่ยังใช้งานอยู่ ({links.length})</h3>
      {links.length === 0 ? (
        <p className="text-sm text-fg-muted">ยังไม่มีลิงก์ที่ใช้งานอยู่</p>
      ) : (
        <ul className="flex max-h-64 flex-col gap-2 overflow-y-auto">
          {links.map((l) => (
            <li key={l.id} className="flex flex-wrap items-center gap-x-3 gap-y-1.5 rounded-[12px] border border-line p-3">
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-semibold text-fg" title={l.scope}>
                  {l.scope}
                  {l.hasPin && (
                    <span className="ml-1.5 inline-flex items-center gap-0.5 rounded-full bg-track px-1.5 py-0.5 align-middle text-[10px] font-semibold text-fg-muted">
                      <KeyRound className="size-3" aria-hidden="true" />
                      PIN
                    </span>
                  )}
                </p>
                <p className="text-xs text-fg-muted">
                  <span className={l.soon ? "font-semibold text-warning" : ""} title={`หมดอายุ ${l.expiresAt}`}>
                    หมดอายุใน {l.expiresIn}
                  </span>{" "}
                  · เปิดดูแล้ว {l.viewCount.toLocaleString("en-US")} ครั้ง · สร้างโดย {l.createdBy}
                  {!l.showViews && " · ซ่อนยอดวิว"}
                </p>
              </div>
              {created?.id === l.id && <CopyIconButton value={created.url} label="ลิงก์" />}
              {confirm === l.id ? (
                <span className="flex items-center gap-1.5">
                  <span className="text-xs text-fg">ยกเลิกลิงก์นี้?</span>
                  <button type="button" onClick={() => revoke(l.id)} disabled={pending} className="rounded-[8px] bg-danger-solid px-2.5 py-1 text-xs font-semibold text-white disabled:opacity-60">
                    {pending ? "กำลังยกเลิก…" : "ยืนยัน"}
                  </button>
                  <button type="button" onClick={() => setConfirm(null)} className="rounded-[8px] px-2 py-1 text-xs text-fg-muted hover:text-fg">
                    ไม่ใช่
                  </button>
                </span>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirm(l.id)}
                  className="rounded-[10px] border border-danger/60 px-2.5 py-1 text-xs font-semibold text-danger hover:bg-danger/10"
                >
                  ยกเลิกลิงก์
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
