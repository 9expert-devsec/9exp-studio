import mongoose from "mongoose";

// Temporary public share links (round 68; lib/share/links.js). A link is created by
// a Manager / superadmin and opens /s/{token} without a Studio session, read-only.
// The raw token (32 random bytes, base64url) is shown ONCE to its creator and never
// stored: only tokenHash = sha256(token). The PIN (optional, 6 digits) is stored
// only as a slow scrypt hash (pinHash). Valid while revokedAt is null and
// expiresAt is in the future — checked on every request.
// failedPinAttempts / lockedUntil: 5 wrong PINs lock the link for 15 minutes.
const ShareLinkSchema = new mongoose.Schema(
  {
    tokenHash: { type: String, required: true },
    kind: { type: String, enum: ["youtube-playlists"], default: "youtube-playlists" },
    allPlaylists: { type: Boolean, default: true },
    playlistIds: { type: [String], default: [] },
    showViews: { type: Boolean, default: true },
    pinHash: { type: String, default: null },
    expiresAt: { type: Date, required: true },
    revokedAt: { type: Date, default: null },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    viewCount: { type: Number, default: 0 },
    lastViewedAt: { type: Date, default: null },
    failedPinAttempts: { type: Number, default: 0 },
    lockedUntil: { type: Date, default: null },
  },
  { collection: "share_links", timestamps: { createdAt: true, updatedAt: false } }
);

ShareLinkSchema.index({ tokenHash: 1 }, { unique: true });
ShareLinkSchema.index({ expiresAt: 1 });

const ShareLink = mongoose.models.ShareLink || mongoose.model("ShareLink", ShareLinkSchema);

export default ShareLink;
