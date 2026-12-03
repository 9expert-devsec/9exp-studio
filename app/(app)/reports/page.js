import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ChartColumn } from "lucide-react";
import { cardClass } from "@/components/ui/Card";
import { buttonClass } from "@/components/ui/Button";
import PageHeader from "@/components/ui/PageHeader";
import { getFullAccessUser } from "@/lib/team";

// Round 65: placeholder until the YouTube report (round 66). Full access only —
// the layout gates and this page checks again.
export default function ReportsPage() {
  return (
    <Suspense fallback={null}>
      <ReportsPlaceholder />
    </Suspense>
  );
}

async function ReportsPlaceholder() {
  if (!(await getFullAccessUser())) notFound();
  return (
    <>
      <PageHeader title="Reports" />
      <section className={cardClass({ className: "flex flex-col items-center gap-3 py-14 text-center" })}>
        <ChartColumn className="size-10 text-fg-muted" aria-hidden="true" />
        <h2 className="text-lg font-semibold text-fg">กำลังพัฒนา</h2>
        <p className="max-w-md text-sm text-fg-muted">
          รายงานผลงานช่อง YouTube จะมาเร็ว ๆ นี้ ระหว่างนี้เชื่อมต่อช่องและเริ่มเก็บข้อมูลรายวันได้ที่หน้าการเชื่อมต่อ
        </p>
        <Link href="/team/integrations" className={buttonClass("secondary")}>
          ไปที่การเชื่อมต่อ
        </Link>
      </section>
    </>
  );
}
