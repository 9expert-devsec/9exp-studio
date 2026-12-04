import { Suspense } from "react";
import { cookies } from "next/headers";
import { Clock, ExternalLink } from "lucide-react";
import StudioLogo from "@/components/brand/StudioLogo";
import PlaylistBrowser from "@/components/reports/PlaylistBrowser";
import { formatThaiDateTime } from "@/lib/projects/format";
import { playlistSort } from "@/lib/reports/playlistView";
import { loadSharedPlaylists } from "@/lib/reports/playlists";
import { resolveShareLink } from "@/lib/share/links";
import { UNLOCK_COOKIE, unlockOk } from "@/lib/share/rules";
import { PinForm, ViewPing } from "./ShareClient";

// Public read-only Playlist page behind a temporary share link (round 68). No
// Studio session: proxy.js exempts /s/* from the auth gate. The link is checked on
// the server on EVERY request (lib/share/links.js resolveShareLink: not revoked,
// not expired). Unknown / malformed / expired / revoked → one neutral card, the
// same for every reason. With a PIN, the playlists render only with a valid
// unlock cookie (HMAC, scoped to /s/{token}). Only public YouTube data is shown
// (lib/reports/playlists.js loadSharedPlaylists); views stripped when the link
// hides them. noindex + no-referrer: here (meta) and in next.config.mjs (headers).

export const metadata = {
  title: "Playlist · 9Expert",
  robots: { index: false, follow: false, nocache: true },
  referrer: "no-referrer",
};

export default function SharePage({ params, searchParams }) {
  return (
    <div className="flex min-h-dvh flex-col bg-page">
      <Suspense fallback={<Shell />}>
        <Shared params={params} searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

const one = (v) => (Array.isArray(v) ? v[0] : v);
// Round 81: the shared formatter already reads "11 Dec 2026 · 15:29".
const dot = (d) => formatThaiDateTime(d);

function TopBar({ expiresAt }) {
  return (
    <header className="w-full bg-[#071d2b]">
      <div className="mx-auto flex max-w-[1224px] flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
        <StudioLogo size="sm" />
        {expiresAt && (
          <span className="inline-flex items-center gap-2 rounded-full bg-white/10 px-3 py-1 text-xs font-medium text-white/85">
            <span className="size-1.5 rounded-full bg-amber-400" aria-hidden="true" />
            ลิงก์แชร์ชั่วคราว · ดูอย่างเดียว · หมดอายุ {dot(expiresAt)}
          </span>
        )}
      </div>
    </header>
  );
}

function Shell({ children, expiresAt = null }) {
  return (
    <>
      <TopBar expiresAt={expiresAt} />
      <main className="mx-auto flex w-full max-w-[1224px] flex-1 flex-col gap-5 px-4 py-6 sm:px-6">{children}</main>
    </>
  );
}

/** The one card for every failure (do not reveal which). */
function Expired() {
  return (
    <Shell>
      <section className="mx-auto mt-10 flex w-full max-w-md flex-col items-center gap-3 rounded-[24px] border border-line bg-card px-6 py-12 text-center">
        <span className="flex size-14 items-center justify-center rounded-[18px] bg-card-inset">
          <Clock className="size-7 text-fg-muted" aria-hidden="true" />
        </span>
        <h1 className="text-lg font-semibold text-fg">ลิงก์นี้หมดอายุแล้ว</h1>
        <p className="text-sm text-fg-muted">หรือถูกยกเลิกโดยผู้แชร์ · ติดต่อทีม 9Expert เพื่อขอลิงก์ใหม่</p>
      </section>
    </Shell>
  );
}

async function Shared({ params, searchParams }) {
  const { token } = await params;
  const link = await resolveShareLink(token);
  if (!link) return <Expired />;

  if (link.pinHash) {
    const unlocked = unlockOk(link, (await cookies()).get(UNLOCK_COOKIE)?.value);
    if (!unlocked) {
      return (
        <Shell expiresAt={link.expiresAt}>
          <div className="mt-10">
            <PinForm token={token} />
          </div>
        </Shell>
      );
    }
  }

  const sp = await searchParams;
  const q = String(one(sp?.q) ?? "").slice(0, 100);
  const sort = playlistSort(one(sp?.sort));
  const data = await loadSharedPlaylists(link, { q, sort, pl: one(sp?.pl) ?? null });
  const ch = data.channel;
  const channelUrl = ch?.handle ? `https://www.youtube.com/${ch.handle.startsWith("@") ? ch.handle : `@${ch.handle}`}` : ch ? `https://www.youtube.com/channel/${ch.id}` : null;

  return (
    <Shell expiresAt={link.expiresAt}>
      <ViewPing token={token} />
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-[26px] leading-tight font-bold text-fg">Playlist ช่อง {ch?.title || "9Expert Training"}</h1>
          <p className="mt-1.5 text-sm text-fg-muted">
            YouTube {ch?.handle ?? ""} · แชร์ {data.total.toLocaleString("en-US")} playlist
            {data.showViews && data.syncedDay && ` · ยอดวิว ณ วันที่ ${data.syncedDay}`}
          </p>
        </div>
        {channelUrl && (
          <a
            href={channelUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex min-h-10 items-center gap-2 rounded-[12px] border border-line bg-card px-4 text-sm font-semibold text-fg hover:bg-card-inset focus-visible:outline-2 focus-visible:outline-brand-500"
          >
            <ExternalLink className="size-4" aria-hidden="true" />
            เปิดช่องใน YouTube
          </a>
        )}
      </div>
      <PlaylistBrowser data={data} base={`/s/${token}`} keep={{}} q={q} sort={sort} heightClass="lg:h-[calc(100dvh-220px)]" />
    </Shell>
  );
}
