"use client";

// Client bits of the public share page (round 68): the PIN form and the
// once-per-session view ping. Both call public server actions that re-check the
// link on the server.

import { useActionState, useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import { KeyRound, Loader2 } from "lucide-react";
import { recordViewAction, submitPinAction } from "./actions";

export function PinForm({ token }) {
  const router = useRouter();
  const [state, action, pending] = useActionState(submitPinAction.bind(null, token), {});
  useEffect(() => {
    if (state?.ok || state?.gone) router.refresh();
  }, [state, router]);

  return (
    <form action={action} className="mx-auto flex w-full max-w-sm flex-col items-center gap-4 rounded-[24px] border border-line bg-card px-6 py-10 text-center">
      <span className="flex size-14 items-center justify-center rounded-[18px] bg-card-inset">
        <KeyRound className="size-7 text-[#ff5100]" aria-hidden="true" />
      </span>
      <div>
        <h1 className="text-lg font-semibold text-fg">ลิงก์นี้ตั้งรหัส PIN ไว้</h1>
        <p className="mt-1 text-sm text-fg-muted">กรอก PIN 6 หลักที่ได้รับจากทีม 9Expert</p>
      </div>
      <label className="w-full">
        <span className="sr-only">PIN 6 หลัก</span>
        <input
          name="pin"
          inputMode="numeric"
          autoComplete="one-time-code"
          pattern="\d{6}"
          maxLength={6}
          required
          autoFocus
          aria-invalid={!!state?.error || undefined}
          aria-describedby="pin-error"
          className="min-h-12 w-full rounded-[12px] border border-line bg-card-inset text-center font-mono text-2xl tracking-[0.5em] text-fg outline-none focus:border-brand-500 focus:ring-1 focus:ring-brand-500"
        />
      </label>
      <p id="pin-error" role="alert" className="min-h-5 text-sm text-danger">
        {state?.error ?? ""}
      </p>
      <button
        type="submit"
        disabled={pending}
        className="inline-flex min-h-10 w-full items-center justify-center gap-2 rounded-[12px] bg-[#ff5100] px-4 text-sm font-semibold text-white hover:bg-[#e64900] disabled:opacity-60"
      >
        {pending && <Loader2 className="size-4 animate-spin" aria-hidden="true" />}
        เปิดดู
      </button>
    </form>
  );
}

export function ViewPing({ token }) {
  const sent = useRef(false);
  useEffect(() => {
    if (sent.current) return;
    sent.current = true;
    recordViewAction(token).catch(() => {});
  }, [token]);
  return null;
}
