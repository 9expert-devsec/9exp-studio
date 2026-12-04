"use server";

// Notifications (round 83): mark one / all of the viewer's OWN notifications READ.
// Never marks anything done — undone items stay in "ต้องทำ".

import { markAllRead, markRead } from "@/lib/notifications/read";
import { getProjectViewer } from "@/lib/projects/access";

export async function markNotificationReadAction(id) {
  const viewer = await getProjectViewer();
  if (!viewer) return { ok: false };
  await markRead(viewer, typeof id === "string" ? id : "");
  return { ok: true };
}

export async function markAllNotificationsReadAction() {
  const viewer = await getProjectViewer();
  if (!viewer) return { ok: false };
  await markAllRead(viewer);
  return { ok: true };
}
