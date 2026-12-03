import { Suspense } from "react";
import { notFound } from "next/navigation";
import { getReportAccess } from "@/lib/reports/access";

export const metadata = {
  title: "Reports · 9Expert Studio",
};

// Reports (rounds 65–68). Full access (superadmin / manager) or the opt-in
// "ดู Playlist ในรายงาน" permission (YouTube › Playlist only) — lib/reports/access.js,
// DB role re-read; anyone else gets notFound() for the page and everything under it. Pages / data loaders under /reports must
// check again on their own (getFullAccessUser), so this is not the only guard.
export default function ReportsLayout({ children }) {
  return (
    <div className="mx-auto flex max-w-[1240px] flex-col gap-6">
      <Suspense fallback={<span className="block h-64 animate-pulse rounded-[24px] bg-track" aria-hidden="true" />}>
        <FullAccessGate>{children}</FullAccessGate>
      </Suspense>
    </div>
  );
}

async function FullAccessGate({ children }) {
  if (!(await getReportAccess())) notFound();
  return children;
}
