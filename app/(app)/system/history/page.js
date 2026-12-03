import { Suspense } from "react";
import Link from "next/link";
import RunTable from "@/components/system/RunTable";
import PageHeader from "@/components/ui/PageHeader";
import { requireSuperadmin } from "@/lib/system/access";
import { RUN_STATUSES, loadSyncHistory } from "@/lib/system/usage";

export const metadata = {
  title: "ประวัติการ Sync · System & API · 9Expert Studio",
};

// The full sync history (round 71) — superadmin only, paginated, filter by result
// (?status= &page=).
export default function SyncHistoryPage({ searchParams }) {
  return (
    <div className="mx-auto flex w-full max-w-[1100px] flex-col gap-5">
      <Suspense fallback={<span className="block h-96 animate-pulse rounded-[20px] bg-track" aria-hidden="true" />}>
        <History searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

const LABEL = { "": "ทั้งหมด", success: "สำเร็จ", failed: "ล้มเหลว", skipped: "ข้าม", running: "กำลังทำงาน" };
const one = (v) => (Array.isArray(v) ? v[0] : v);
const href = (status, page) => {
  const qs = new URLSearchParams();
  if (status) qs.set("status", status);
  if (page > 1) qs.set("page", String(page));
  const s = qs.toString();
  return `/system/history${s ? `?${s}` : ""}`;
};

async function History({ searchParams }) {
  await requireSuperadmin();
  const sp = await searchParams;
  const status = RUN_STATUSES.includes(one(sp?.status)) ? one(sp.status) : "";
  const h = await loadSyncHistory({ status, page: Number(one(sp?.page)) || 1 });
  return (
    <>
      <PageHeader breadcrumb={[{ label: "System & API", href: "/system" }, { label: "ประวัติการ Sync" }]} title="ประวัติการ Sync">
        <p className="-mt-1 text-sm text-fg-muted">ทุกรอบ Sync ของ YouTube · {h.total.toLocaleString("en-US")} รายการ</p>
      </PageHeader>
      <nav aria-label="กรองตามผล" className="flex flex-wrap gap-2">
        {["", ...RUN_STATUSES].map((s) => (
          <Link
            key={s || "all"}
            href={href(s, 1)}
            aria-current={status === s ? "true" : undefined}
            className={`rounded-full border px-3.5 py-1.5 text-sm font-semibold ${
              status === s ? "border-[#ff7a33] bg-[#fff1e8] text-[#c2410c] dark:bg-brand-500/15 dark:text-brand-300" : "border-line bg-card text-fg-muted hover:text-fg"
            }`}
          >
            {LABEL[s]}
          </Link>
        ))}
      </nav>
      <section className="rounded-[20px] border border-line bg-card p-5">
        <RunTable rows={h.rows} />
      </section>
      {h.pages > 1 && (
        <nav aria-label="หน้า" className="flex items-center justify-center gap-3 text-sm">
          {h.page > 1 && (
            <Link href={href(status, h.page - 1)} className="rounded-full border border-line px-3 py-1 font-semibold text-fg hover:bg-card-inset">
              ← ก่อนหน้า
            </Link>
          )}
          <span className="text-fg-muted">
            หน้า {h.page} / {h.pages}
          </span>
          {h.page < h.pages && (
            <Link href={href(status, h.page + 1)} className="rounded-full border border-line px-3 py-1 font-semibold text-fg hover:bg-card-inset">
              ถัดไป →
            </Link>
          )}
        </nav>
      )}
    </>
  );
}
