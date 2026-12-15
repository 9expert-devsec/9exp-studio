import mongoose from "mongoose";

// LINE deliveries (round LINE-01): the dedupe + send log of LINE notifications. ONE row
// per `key` (the caller's dedupeKey, one per event instance); written ONLY by
// lib/line/send.js (best effort — a failure never fails the user's action). Status:
//   pending   claimed, push not finished (stays so only if the server died mid-send)
//   sent      LINE accepted the push
//   failed    LINE refused it, a network error, or the LINE env is incomplete
//   skipped   LINE_NOTIFICATION_MODE is off; LINE was not called
//   invalid   the data broke a card rule; nothing was pushed
// The key is never freed: a second send with the same key is a duplicate whatever the
// first outcome was. `error` is short and secret-free; no token, group ID or LINE user
// ID is stored. Rows go 90 days after createdAt (TTL index).
export const LINE_DELIVERY_STATUSES = ["pending", "sent", "failed", "skipped", "invalid"];

const KEEP_DAYS = 90; // same as the in-app notifications (lib/notifications/rules.js)

const LineDeliverySchema = new mongoose.Schema(
  {
    key: { type: String, required: true },
    event: { type: String, required: true },
    status: { type: String, enum: LINE_DELIVERY_STATUSES, default: "pending" },
    httpStatus: { type: Number, default: null }, // null = no HTTP answer from LINE
    requestId: { type: String, default: null }, // x-line-request-id
    error: { type: String, default: null },
    mentionCount: { type: Number, default: 0 },
    meta: { type: mongoose.Schema.Types.Mixed, default: {} }, // small: { taskId } or { date }
  },
  { timestamps: true, collection: "line_deliveries", minimize: false }
);

// The dedupe key, and the 90-day cleanup.
LineDeliverySchema.index({ key: 1 }, { unique: true });
LineDeliverySchema.index({ createdAt: 1 }, { expireAfterSeconds: KEEP_DAYS * 86_400 });

const LineDelivery = mongoose.models.LineDelivery || mongoose.model("LineDelivery", LineDeliverySchema);

export default LineDelivery;
