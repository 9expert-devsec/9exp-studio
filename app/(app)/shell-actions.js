"use server";

// Round 86 — data for the mobile menu drawer (components/shell/MobileMenu.jsx).
// Read only; fetched when the drawer opens (no per-page cost).

import dbConnect from "@/lib/db";
import { getProjectViewer } from "@/lib/projects/access";
import TaskReview from "@/models/TaskReview";

/**
 * Review Queue badge: open review cycles with a section still waiting for MY
 * verdict (the My Workspace "รอฉันตรวจ" rule, every project).
 * @returns {Promise<{ ok: true, reviews: number } | { ok: false }>}
 */
export async function shellCountsAction() {
  const viewer = await getProjectViewer();
  if (!viewer) return { ok: false };
  await dbConnect();
  const reviews = await TaskReview.countDocuments({ status: "open", sections: { $elemMatch: { reviewerId: viewer.id, verdict: "pending" } } });
  return { ok: true, reviews };
}
