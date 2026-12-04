import NotificationsPage from "@/components/notifications/NotificationsPage";

export const metadata = {
  title: "การแจ้งเตือน · 9Expert Studio",
};

// Round 83: every notification of the signed-in user (proxy.js gates the session;
// /api/notifications re-reads the viewer and returns only their own rows).
export default function Page() {
  return <NotificationsPage />;
}
