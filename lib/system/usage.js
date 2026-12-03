// ระบบ & API page data (round 71). Server only; every export checks superadmin
// first (lib/system/access.js → notFound() for everyone else, Manager included).
// Provider-aware: everything is read per provider ("youtube" today).

import "server-only";
import dbConnect from "@/lib/db";
import { DAILY_QUOTA, METHOD_LABELS, ANALYTICS_METHOD, methodFromKey, nextRun, quotaDay, resetTimeBangkok, bangkokNow } from "@/lib/integrations/quota";
import { getSchedule } from "@/lib/integrations/scheduleStore";
import { formatThaiDateTime } from "@/lib/projects/format";
import { addDays, dayLabelBE, dayLabelShort } from "@/lib/reports/range";
import { requireSuperadmin } from "@/lib/system/access";
import ApiUsageDaily from "@/models/ApiUsageDaily";
import AuditLog from "@/models/AuditLog";
import IntegrationConnection from "@/models/IntegrationConnection";
import SyncRun from "@/models/SyncRun";
import User from "@/models/User";

const PROVIDER = "youtube";
const MONTHS_TH = ["มกราคม", "กุมภาพันธ์", "มีนาคม", "เมษายน", "พฤษภาคม", "มิถุนายน", "กรกฎาคม", "สิงหาคม", "กันยายน", "ตุลาคม", "พฤศจิกายน", "ธันวาคม"];
export const MONTH_RE = /^\d{4}-(0[1-9]|1[0-2])$/;
export const HISTORY_PAGE = 25;
export const RUN_STATUSES = ["success", "failed", "skipped", "running"];

/** "ธันวาคม 2569" */
export const monthLabel = (m) => `${MONTHS_TH[Number(m.slice(5, 7)) - 1]} ${Number(m.slice(0, 4)) + 543}`;
const lastDayOf = (m) => new Date(Date.UTC(Number(m.slice(0, 4)), Number(m.slice(5, 7)), 0)).toISOString().slice(0, 10);

/** The current quota month and the two before it ("YYYY-MM", oldest first). */
export function monthOptions(now = new Date()) {
  const cur = quotaDay(now).slice(0, 7);
  const [y, mo] = cur.split("-").map(Number);
  return [2, 1, 0].map((k) => {
    const d = new Date(Date.UTC(y, mo - 1 - k, 1));
    return d.toISOString().slice(0, 7);
  });
}

const sumMethods = (rows) => {
  const out = {};
  for (const r of rows) {
    for (const [k, v] of Object.entries(r.unitsByMethod ?? {})) {
      const m = methodFromKey(k);
      const t = (out[m] ??= { calls: 0, units: 0 });
      t.calls += v?.calls ?? 0;
      t.units += v?.units ?? 0;
    }
  }
  return out;
};

async function runRows(runs) {
  const users = await User.find({ _id: { $in: [...new Set(runs.map((r) => String(r.triggeredBy ?? "")).filter(Boolean))] } }).select("name").lean();
  const names = new Map(users.map((u) => [String(u._id), u.name]));
  return runs.map((r) => ({
    id: String(r._id),
    at: formatThaiDateTime(r.startedAt),
    trigger: r.trigger,
    by: r.trigger === "cron" ? "อัตโนมัติ" : `กดเอง · ${names.get(String(r.triggeredBy)) ?? "—"}`,
    durationMs: r.durationMs ?? (r.status === "running" ? Date.now() - new Date(r.startedAt).getTime() : 0),
    units: r.dataApiUnits ?? 0,
    analytics: r.analyticsRequests ?? 0,
    status: r.status,
    error: r.error ?? "",
  }));
}

/** Everything the ระบบ & API page shows for one month. */
export async function loadSystemPage(month) {
  await requireSuperadmin();
  await dbConnect();
  const now = new Date();
  const today = quotaDay(now);
  const months = monthOptions(now);
  const m = months.includes(month) ? month : months.at(-1);
  const monthStart = `${m}-01`;
  const monthEnd = lastDayOf(m);
  const chartFrom = addDays(today, -29);

  const [monthRows, chartRows, first, conn, schedule, recent, okRuns] = await Promise.all([
    ApiUsageDaily.find({ provider: PROVIDER, quotaDay: { $gte: monthStart, $lte: monthEnd } }).lean(),
    ApiUsageDaily.find({ provider: PROVIDER, quotaDay: { $gte: chartFrom, $lte: today } }).lean(),
    ApiUsageDaily.findOne({ provider: PROVIDER }).sort({ quotaDay: 1 }).select("quotaDay").lean(),
    IntegrationConnection.findOne({ provider: PROVIDER }).select("+refreshTokenEnc status lastError lastTokenRefreshAt channelHandle").lean(),
    getSchedule(PROVIDER),
    SyncRun.find({ provider: PROVIDER }).sort({ startedAt: -1 }).limit(10).lean(),
    SyncRun.find({ provider: PROVIDER, status: "success", startedAt: { $gte: new Date(now.getTime() - 30 * 86_400_000) } }).select("dataApiUnits").lean(),
  ]);

  const quota = DAILY_QUOTA[PROVIDER];
  const trackingStart = first?.quotaDay ?? null;
  const countFrom = trackingStart && trackingStart > monthStart ? trackingStart : monthStart;
  const countTo = monthEnd < today ? monthEnd : today;
  const days = trackingStart && countFrom <= countTo ? Math.round((Date.parse(countTo) - Date.parse(countFrom)) / 86_400_000) + 1 : 0;
  const monthUnits = monthRows.reduce((s, r) => s + (r.dataApiUnits ?? 0), 0);
  const avg = days ? monthUnits / days : 0;
  const todayRow = chartRows.find((r) => r.quotaDay === today);
  const todayUnits = todayRow?.dataApiUnits ?? 0;

  const methods = sumMethods(monthRows);
  const methodRows = Object.keys(METHOD_LABELS)
    .map((k) => ({ method: k, label: METHOD_LABELS[k], calls: methods[k]?.calls ?? 0, units: methods[k]?.units ?? 0 }))
    .concat(Object.keys(methods).filter((k) => !METHOD_LABELS[k]).map((k) => ({ method: k, label: k, calls: methods[k].calls, units: methods[k].units })));

  const byDay = new Map(chartRows.map((r) => [r.quotaDay, r]));
  const chart = Array.from({ length: 30 }, (_, i) => {
    const day = addDays(chartFrom, i);
    const r = byDay.get(day);
    const ms = sumMethods(r ? [r] : []);
    const known = Object.keys(METHOD_LABELS);
    return {
      day,
      label: dayLabelShort(day),
      full: dayLabelBE(day),
      ...Object.fromEntries(known.map((k) => [k, ms[k]?.units ?? 0])),
      other: Object.entries(ms).filter(([k]) => !known.includes(k)).reduce((s, [, v]) => s + v.units, 0),
      total: r?.dataApiUnits ?? 0,
    };
  });
  const peak = chart.reduce((a, b) => (b.total > (a?.total ?? -1) ? b : a), null);

  const avgPerRun = okRuns.length ? okRuns.reduce((s, r) => s + (r.dataApiUnits ?? 0), 0) / okRuns.length : 0;
  const reconnect = !conn?.refreshTokenEnc || conn.status !== "active";

  return {
    month: m,
    months: months.map((x) => ({ value: x, label: monthLabel(x) })),
    monthName: monthLabel(m),
    trackingStart: trackingStart ? dayLabelBE(trackingStart) : null,
    gapBefore: !!trackingStart && trackingStart > monthStart && trackingStart <= monthEnd,
    empty: !trackingStart && !recent.length,
    quota,
    kpi: {
      monthUnits,
      days,
      avg,
      avgPct: (avg / quota) * 100,
      todayUnits,
      todayPct: (todayUnits / quota) * 100,
      resetAt: resetTimeBangkok(now),
      analytics: monthRows.reduce((s, r) => s + (r.analyticsRequests ?? 0), 0),
    },
    oauth: {
      ok: !reconnect,
      hasToken: !!conn?.refreshTokenEnc,
      lastRefresh: conn?.lastTokenRefreshAt ? formatThaiDateTime(conn.lastTokenRefreshAt) : null,
      error: reconnect ? conn?.lastError ?? null : null,
    },
    chart,
    peak: peak?.total ? { label: peak.full, units: peak.total, pct: (peak.total / quota) * 100 } : null,
    methodRows,
    analyticsMethod: ANALYTICS_METHOD,
    schedule: { enabled: schedule.enabled, hours: schedule.hours },
    next: nextRun(schedule, now),
    avgPerRun,
    nowHour: bangkokNow(now).hour,
    recent: await runRows(recent),
    // Rounds 73–74: project AND task deletions (the audit record outlives the deleted data).
    audits: (await AuditLog.find({ action: { $in: ["project.delete", "task.delete"] } }).sort({ createdAt: -1 }).limit(15).lean()).map((a) => ({
      id: String(a._id),
      at: formatThaiDateTime(a.createdAt),
      by: a.actorName || "—",
      kind: a.action === "task.delete" ? "Task" : "โปรเจกต์",
      name: a.target?.name ?? "—",
      line:
        a.action === "task.delete"
          ? `${a.data?.project ?? "—"}${a.data?.content ? ` › ${a.data.content}` : ""} · ${a.data?.workEntries ?? 0} Work Plan / บันทึกเวลา · ${a.data?.reviews ?? 0} รอบรีวิว · ${a.data?.photos ?? 0} รูป`
          : `${a.data?.contents ?? 0} Content · ${a.data?.tasks ?? 0} Task · ${a.data?.workEntries ?? 0} Work Plan / บันทึกเวลา · ${a.data?.reviews ?? 0} รอบรีวิว`,
    })),
  };
}

/** The full sync history, paginated, optionally by status. */
export async function loadSyncHistory({ status = "", page = 1 } = {}) {
  await requireSuperadmin();
  await dbConnect();
  const filter = { provider: PROVIDER, ...(RUN_STATUSES.includes(status) ? { status } : {}) };
  const total = await SyncRun.countDocuments(filter);
  const pages = Math.max(1, Math.ceil(total / HISTORY_PAGE));
  const p = Math.min(Math.max(1, Number(page) || 1), pages);
  const runs = await SyncRun.find(filter).sort({ startedAt: -1 }).skip((p - 1) * HISTORY_PAGE).limit(HISTORY_PAGE).lean();
  return { total, page: p, pages, rows: await runRows(runs) };
}
