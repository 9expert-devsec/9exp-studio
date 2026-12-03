import mongoose from "mongoose";

// System audit records (round 73) — kept OUTSIDE the data they describe, so a
// deleted project still leaves a trace. Written by lib/projects/deleteStore.js
// (action "project.delete": who, when, the project's name and the counts of what
// was deleted). Shown to the superadmin on ระบบ & API. Never deleted by the app.
const AuditLogSchema = new mongoose.Schema(
  {
    action: { type: String, required: true },
    actor: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
    actorName: { type: String, default: "" },
    actorRole: { type: String, default: "" },
    target: {
      kind: { type: String, default: "" },
      id: { type: String, default: "" },
      name: { type: String, default: "" },
    },
    data: { type: mongoose.Schema.Types.Mixed, default: {} },
  },
  { collection: "audit_logs", timestamps: { createdAt: true, updatedAt: false }, minimize: false }
);

AuditLogSchema.index({ createdAt: -1 });
AuditLogSchema.index({ action: 1, createdAt: -1 });

const AuditLog = mongoose.models.AuditLog || mongoose.model("AuditLog", AuditLogSchema);

export default AuditLog;
