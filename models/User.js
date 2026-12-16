import mongoose from "mongoose";

const UserSchema = new mongoose.Schema(
  {
    email: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
    },
    name: { type: String, required: true, trim: true },
    passwordHash: { type: String, required: true, select: false },
    // A Role `key` (models/Role.js). No enum: roles live in the `roles` collection,
    // and the server actions / scripts check the key exists before writing it.
    role: { type: String, required: true, lowercase: true, trim: true },
    isActive: { type: Boolean, default: true },
    failedLoginCount: { type: Number, default: 0 },
    lockedUntil: { type: Date },
    lastLoginAt: { type: Date },
    passwordChangedAt: { type: Date },
    // Set on admin-provisioned passwords (create, reset, create-user script); cleared
    // when the person sets their own. Missing on older docs = false (no backfill).
    mustChangePassword: { type: Boolean, default: false },
    // Optional profile picture on Cloudinary (9exp-studio/avatars/). See lib/avatar.js.
    avatar: { url: String, publicId: String, updatedAt: Date },
    // Round 80: ชั่วโมงทำงานต่อสัปดาห์ (integer 1–80). Missing = 40 (lib/weeklyHours.js).
    weeklyHours: { type: Number, min: 1, max: 80 },
    // Round LINE-02: the LINE user this account is bound to (real mentions, lib/line/lookup.js).
    // Set only through Team Management → Accounts; never sent to the browser. One LINE user ↔
    // at most one account: an unbound account has NO field (sparse index) — $unset, never null.
    lineUserId: { type: String, default: undefined, unique: true, sparse: true },
    // Round 97: accounts created by the AppSheet import for people with no Studio
    // account (D1): { source: "appsheet", sheet: "Users", id: <email> }. Such
    // accounts are isActive: false AND get a passwordHash of a random 32-byte
    // secret nobody knows (scripts/appsheet-import) — auth.js refuses inactive
    // accounts before it even compares the password, so they can never sign in.
    legacy: { type: mongoose.Schema.Types.Mixed, default: undefined },
  },
  { timestamps: true, collection: "users" }
);

const User = mongoose.models.User || mongoose.model("User", UserSchema);

export default User;
