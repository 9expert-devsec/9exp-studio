import { Suspense } from "react";
import { notFound } from "next/navigation";
import FolderIdTab from "./FolderIdTab";
import { monthKeyLabel } from "@/lib/projects/format";
import { folderMonths, loadFolderMonth } from "@/lib/tasks/folderCounter";
import { isYYMM, issuingFolderKinds, yymmToMonthKey } from "@/lib/tasks/folderId";
import { getFullAccessUser } from "@/lib/team";

export const metadata = {
  title: "Folder ID · Team Management · 9Expert Studio",
};

const first = (v) => (Array.isArray(v) ? v[0] : v);

// Team Management → Folder ID (round 84). Manager / superadmin (the /team layout
// gate + this page's own check; the actions re-check). URL: ?month=YYMM&type=G|P.
export default function FolderIdsPage({ searchParams }) {
  return (
    <Suspense fallback={<span className="block h-96 animate-pulse rounded-[24px] bg-track" aria-hidden="true" />}>
      <FolderIdsData searchParams={searchParams} />
    </Suspense>
  );
}

async function FolderIdsData({ searchParams }) {
  if (!(await getFullAccessUser())) notFound();
  const sp = await searchParams;
  const months = folderMonths();
  const kinds = issuingFolderKinds();
  const yymm = isYYMM(first(sp?.month)) && months.includes(first(sp.month)) ? first(sp.month) : months[0];
  const suffix = kinds.some((k) => k.suffix === first(sp?.type)) ? first(sp.type) : kinds[0].suffix;
  const data = await loadFolderMonth(yymm, suffix);
  return (
    <FolderIdTab
      data={data}
      months={months.map((m) => ({ value: m, label: monthKeyLabel(yymmToMonthKey(m)) }))}
      kinds={kinds.map((k) => ({ suffix: k.suffix, label: `${k.label} (${k.suffix})` }))}
    />
  );
}
