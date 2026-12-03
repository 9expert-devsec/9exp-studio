import { Suspense } from "react";
import { notFound } from "next/navigation";
import { getFullAccessUser } from "@/lib/team";

export const metadata = {
  title: "Reports · 9Expert Studio",
};

// Reports (round 65 placeholder; the report itself is round 66). Full access only
// (superadmin / manager, session + DB role re-read); anyone else gets notFound()
// for the page and everything under it. Pages / data loaders under /reports must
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
  if (!(await getFullAccessUser())) notFound();
  return children;
}
