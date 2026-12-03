"use client";

// YouTube connection card (round 65; full access — the page and every action
// re-check). Connect / reconnect / replace are plain links to the OAuth start route
// (a full-page redirect to Google, never fetch). "Sync ตอนนี้" and
// "ยกเลิกการเชื่อมต่อ" are server actions. The ?yt=<code> the callback leaves on the
// URL becomes one toast, then is removed from the URL.

import { useEffect, useRef, useState, useTransition } from "react";
import Image from "next/image";
import { usePathname, useRouter } from "next/navigation";
import { CircleAlert, Link2, Loader2, RefreshCw, Unplug } from "lucide-react";
import { btnDanger, btnPrimary, btnSecondary, card, errorText, pill } from "@/components/team/styles";
import Modal from "@/components/ui/Modal";
import { toast } from "@/components/ui/Toast";
import { CONNECT_MESSAGES } from "@/lib/integrations/youtubeRules";
import { disconnectYoutubeAction, syncYoutubeNowAction } from "./actions";

const CONNECT = "/api/integrations/youtube/connect";
const MAIN_HANDLE = "@9expert";
const TYPE_LABELS = [
  ["video", "วิดีโอ"],
  ["short", "Shorts"],
  ["live", "Live"],
  ["unknown", "ไม่ทราบประเภท"],
];

export default function YoutubeCard({ view, flash }) {
  const router = useRouter();
  const pathname = usePathname();
  const shown = useRef(false);
  const [modal, setModal] = useState(null); // "replace" | "disconnect" | null
  const [error, setError] = useState("");
  const [pending, startTransition] = useTransition();
  const [busy, setBusy] = useState(null); // "sync" | "disconnect"

  useEffect(() => {
    if (!flash || shown.current) return;
    shown.current = true;
    const m = CONNECT_MESSAGES[flash];
    toast(m.text, { tone: m.tone });
    router.replace(pathname, { scroll: false });
  }, [flash, pathname, router]);

  const syncNow = () => {
    setError("");
    setBusy("sync");
    toast("กำลัง Sync ข้อมูลจาก YouTube… ครั้งแรกอาจใช้เวลาหลายนาที");
    startTransition(async () => {
      const res = await syncYoutubeNowAction();
      setBusy(null);
      if (res?.ok) toast(res.message);
      else {
        setError(res?.error ?? "Something went wrong.");
        toast(res?.error ?? "Sync ไม่สำเร็จ", { tone: "error" });
      }
    });
  };

  const disconnect = () => {
    setError("");
    setBusy("disconnect");
    startTransition(async () => {
      const res = await disconnectYoutubeAction();
      setBusy(null);
      if (res?.ok) {
        setModal(null);
        toast(res.revokedAtGoogle ? "ยกเลิกการเชื่อมต่อแล้ว" : "ยกเลิกการเชื่อมต่อแล้ว (ล้าง token ในระบบแล้ว แต่เพิกถอนที่ Google ไม่สำเร็จ)");
      } else setError(res?.error ?? "Something went wrong.");
    });
  };

  const ch = view.channel;
  const needsReconnect = view.connected && view.status === "error";
  const notMain = ch?.handle && ch.handle.toLowerCase() !== MAIN_HANDLE;

  return (
    <section aria-labelledby="yt-heading" className={`${card} flex flex-col gap-4 p-5`}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 id="yt-heading" className="text-base font-semibold text-fg">YouTube</h2>
          <p className="mt-0.5 text-sm text-fg-muted">
            ช่อง YouTube หลักของ 9Expert สำหรับเมนู Reports · ดึงข้อมูลอัตโนมัติทุกวันประมาณ 03:10 น.
          </p>
        </div>
        {view.connected && (
          <span className={needsReconnect ? pill.amber : pill.green}>{needsReconnect ? "ต้องเชื่อมต่อใหม่" : "เชื่อมต่ออยู่"}</span>
        )}
      </div>

      {!view.configured && (
        <p className="rounded-[10px] bg-warning/10 px-3 py-2 text-sm text-warning">{CONNECT_MESSAGES.config.text}</p>
      )}

      {!view.connected ? (
        <div className="flex flex-col gap-3">
          <p className="text-sm text-fg">
            ยังไม่ได้เชื่อมต่อ — เจ้าของช่อง (บัญชี @9expert.co.th) กดปุ่มด้านล่างแล้วอนุญาตสิทธิ์อ่านข้อมูล YouTube และ YouTube Analytics
          </p>
          {ch && (
            <p className="text-xs text-fg-muted">
              ข้อมูลที่ Sync ไว้ของช่อง “{ch.title}” ยังเก็บอยู่ · ถ้าเชื่อมต่อช่องอื่น ข้อมูลเดิมจะถูกล้าง
            </p>
          )}
          <div>
            <a href={CONNECT} className={btnPrimary} aria-disabled={!view.configured || undefined}>
              <Link2 className="size-4" aria-hidden="true" />
              เชื่อมต่อช่อง YouTube
            </a>
          </div>
        </div>
      ) : (
        <>
          <div className="flex items-center gap-3">
            {ch.thumb ? (
              <Image src={ch.thumb} alt="" width={48} height={48} unoptimized className="size-12 shrink-0 rounded-full bg-track object-cover" />
            ) : (
              <span className="size-12 shrink-0 rounded-full bg-track" aria-hidden="true" />
            )}
            <div className="min-w-0">
              <p className="truncate font-semibold text-fg">{ch.title || ch.id}</p>
              <p className="truncate text-sm text-fg-muted">
                {ch.handle || ch.id}
                {view.connectedAt && <> · เชื่อมต่อเมื่อ {view.connectedAt}</>}
              </p>
              {notMain && <p className="text-xs text-warning">ช่องนี้ไม่ใช่ {MAIN_HANDLE} — ตรวจสอบว่าเลือกช่องถูกต้อง</p>}
            </div>
          </div>

          {needsReconnect && (
            <div role="alert" className="flex flex-col gap-2 rounded-[10px] bg-warning/10 px-3 py-2.5 text-sm text-warning sm:flex-row sm:items-center sm:justify-between">
              <span className="flex items-start gap-2">
                <CircleAlert className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
                {view.lastError}
              </span>
              <a href={CONNECT} className={`${btnSecondary} shrink-0`}>
                เชื่อมต่อใหม่
              </a>
            </div>
          )}

          <dl className="grid gap-x-6 gap-y-2 text-sm sm:grid-cols-2">
            <div>
              <dt className="text-fg-muted">Sync ล่าสุด</dt>
              <dd className="text-fg" aria-live="polite">
                {busy === "sync" ? (
                  "กำลัง Sync…"
                ) : view.lastSyncAt ? (
                  <>
                    {view.lastSyncAt} ·{" "}
                    <span className={view.lastSyncStatus === "ok" ? "text-success" : "text-warning"}>
                      {view.lastSyncStatus === "ok" ? "สำเร็จ" : "ไม่สำเร็จ"}
                    </span>
                    {view.lastSyncSeconds != null && <> · {view.lastSyncSeconds} วินาที</>}
                  </>
                ) : (
                  "ยังไม่เคย Sync"
                )}
              </dd>
              {!needsReconnect && view.lastSyncStatus === "error" && view.lastError && (
                <dd className="mt-0.5 text-xs text-warning">{view.lastError}</dd>
              )}
            </div>
            <div>
              <dt className="text-fg-muted">ข้อมูลที่เก็บไว้</dt>
              <dd className="text-fg">
                วิดีโอ {view.totals.videos.toLocaleString()} คลิป
                {view.lastCounts?.types && (
                  <span className="text-fg-muted">
                    {" "}
                    ({TYPE_LABELS.filter(([k]) => view.lastCounts.types[k]).map(([k, l]) => `${l} ${view.lastCounts.types[k]}`).join(" · ")})
                  </span>
                )}
              </dd>
              <dd className={view.totals.unknown ? "text-warning" : "text-fg-muted"}>
                ไม่ทราบประเภท {view.totals.unknown.toLocaleString()} คลิป
              </dd>
              <dd className="text-fg">
                รายวัน {view.totals.days.toLocaleString()} วัน
                {view.totals.firstDay && (
                  <span className="text-fg-muted">
                    {" "}
                    ({view.totals.firstDay} – {view.totals.lastDay}, ตามวันเวลาแปซิฟิกของ YouTube)
                  </span>
                )}
              </dd>
              <dd className="text-fg">
                Playlist {view.totals.playlists.toLocaleString()} รายการ
                <span className="text-fg-muted"> · ไม่อยู่ใน playlist ใด {view.totals.noPlaylist.toLocaleString()} คลิป</span>
              </dd>
              <dd className="text-fg">ผูกกับโพสต์ใน Studio {view.totals.linked.toLocaleString()} คลิป</dd>
            </div>
          </dl>

          <p role="alert" className={error ? errorText : "sr-only"}>{error}</p>

          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={syncNow} disabled={pending || needsReconnect} className={btnPrimary}>
              {busy === "sync" ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : <RefreshCw className="size-4" aria-hidden="true" />}
              {busy === "sync" ? "กำลัง Sync…" : "Sync ตอนนี้"}
            </button>
            <button type="button" onClick={() => setModal("replace")} disabled={pending} className={btnSecondary}>
              <Link2 className="size-4" aria-hidden="true" />
              เชื่อมต่อช่องอื่นแทน
            </button>
            <button type="button" onClick={() => setModal("disconnect")} disabled={pending} className={btnSecondary}>
              <Unplug className="size-4" aria-hidden="true" />
              ยกเลิกการเชื่อมต่อ
            </button>
          </div>
        </>
      )}

      <Modal open={modal === "replace"} onClose={() => setModal(null)} title="เชื่อมต่อช่องอื่นแทน?" closeOnBackdrop>
        <div className="flex flex-col gap-4">
          <p className="text-sm text-fg-muted">
            Studio เชื่อมต่อได้ครั้งละหนึ่งช่อง ถ้าเลือกช่องอื่นที่หน้า Google ช่อง “{ch?.title}” จะถูกแทนที่
            และข้อมูลที่ Sync ไว้ของช่องเดิม (วิดีโอ ข้อมูลรายวัน) จะถูกล้าง
          </p>
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <button type="button" onClick={() => setModal(null)} className={btnSecondary} data-autofocus>
              ยกเลิก
            </button>
            <a href={`${CONNECT}?replace=1`} className={btnPrimary}>
              ไปที่ Google
            </a>
          </div>
        </div>
      </Modal>

      <Modal open={modal === "disconnect"} onClose={() => setModal(null)} title="ยกเลิกการเชื่อมต่อ YouTube?" closeOnBackdrop>
        <div className="flex flex-col gap-4">
          <p className="text-sm text-fg-muted">
            ระบบจะเพิกถอนสิทธิ์ที่ Google และลบ token ออกจาก Studio · การ Sync รายวันจะหยุด ข้อมูลที่ Sync ไว้แล้วยังอยู่
          </p>
          <p role="alert" className="min-h-5 text-sm text-danger">{modal === "disconnect" ? error : ""}</p>
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <button type="button" onClick={() => setModal(null)} className={btnSecondary} data-autofocus>
              ยกเลิก
            </button>
            <button type="button" onClick={disconnect} disabled={pending} className={btnDanger}>
              {busy === "disconnect" && <Loader2 className="size-4 animate-spin" aria-hidden="true" />}
              ยกเลิกการเชื่อมต่อ
            </button>
          </div>
        </div>
      </Modal>
    </section>
  );
}
