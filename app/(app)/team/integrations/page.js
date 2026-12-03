import { Suspense } from "react";
import { notFound } from "next/navigation";
import TableSkeleton from "@/components/team/TableSkeleton";
import { oauthClient } from "@/lib/integrations/google";
import { encryptionKey } from "@/lib/integrations/secrets";
import { getYoutubeConnection, isConnected, youtubeDataTotals } from "@/lib/integrations/youtubeConnection";
import { CONNECT_MESSAGES } from "@/lib/integrations/youtubeRules";
import { formatThaiDateTime, formatThaiDay } from "@/lib/projects/format";
import { getFullAccessUser } from "@/lib/team";
import ComingSoonCards from "./ComingSoonCards";
import YoutubeCard from "./YoutubeCard";

export const metadata = {
  title: "การเชื่อมต่อ · Team Management · 9Expert Studio",
};

// "Sync ตอนนี้" (a server action of this page) runs the whole sync, incl. the first
// backfill — allow up to 5 minutes.
export const maxDuration = 300;

// Team Management → การเชื่อมต่อ (round 65): the YouTube channel connection that
// feeds Reports. Full access only (the /team layout gates too; this page and its
// actions check on their own).
export default function IntegrationsPage({ searchParams }) {
  return (
    <Suspense fallback={<TableSkeleton />}>
      <IntegrationsData searchParams={searchParams} />
    </Suspense>
  );
}

function configured() {
  try {
    encryptionKey();
    return !!oauthClient();
  } catch {
    return false;
  }
}

const dayLabel = (key) => (key ? formatThaiDay(key, { weekday: false, year: true }) : null);

async function IntegrationsData({ searchParams }) {
  if (!(await getFullAccessUser())) notFound();
  const sp = await searchParams;
  const flash = typeof sp?.yt === "string" && CONNECT_MESSAGES[sp.yt] ? sp.yt : null;
  const [conn, totals] = await Promise.all([getYoutubeConnection(), youtubeDataTotals()]);
  const c = conn?.lastSyncCounts ?? null;

  const view = {
    configured: configured(),
    connected: isConnected(conn),
    status: conn?.status ?? null,
    channel: conn?.channelId
      ? { id: conn.channelId, title: conn.channelTitle, handle: conn.channelHandle, thumb: conn.channelThumb }
      : null,
    connectedAt: conn?.connectedAt ? formatThaiDateTime(conn.connectedAt) : null,
    lastSyncAt: conn?.lastSyncAt ? formatThaiDateTime(conn.lastSyncAt) : null,
    lastSyncStatus: conn?.lastSyncStatus ?? null,
    lastSyncSeconds: conn?.lastSyncDurationMs != null ? Math.round(conn.lastSyncDurationMs / 100) / 10 : null,
    lastError: conn?.lastError ?? null,
    lastCounts: c ? { types: c.types ?? null, apiCalls: c.apiCalls ?? null, typeMethod: c.typeMethod ?? null } : null,
    totals: { ...totals, firstDay: dayLabel(totals.firstDay), lastDay: dayLabel(totals.lastDay) },
  };
  return (
    <div className="flex flex-col gap-4">
      <YoutubeCard view={view} flash={flash} />
      <ComingSoonCards />
    </div>
  );
}
