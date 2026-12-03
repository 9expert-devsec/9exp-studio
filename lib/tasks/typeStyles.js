// Task-type colours (round 74) — THE one source of truth. Pure (client-safe).
// The colour values live as CSS variables in app/globals.css (light on :root,
// dark on .dark): --tt-{type}-fg / -bg (the capsule), -bar / -bar-fg (calendar and
// timeline blocks), -solid (cover fills with white text). This module only maps a
// type key to literal class strings / var() references, so nothing else in the app
// may define a task-type colour.
//
//   Production — Yellow · Clip — Blue · Graphic — Green · Post — Purple ·
//   Article — Gray · Photo — Pink
//
// A type is shown as a CAPSULE (tinted pill + coloured icon + coloured text, no dot)
// so it never looks like a status chip (status keeps its dot + text).
// Not task types (unchanged): status colours, the YouTube report's content types
// (คลิปยาว / Shorts / Live), project icon colours.

export const TYPE_STYLE_KEYS = ["production", "clip", "graphic", "post", "article", "photo"];

// Literal strings (Tailwind scans them) — one per type and role.
const CAPSULE = {
  production: "bg-[var(--tt-production-bg)] text-[var(--tt-production-fg)]",
  clip: "bg-[var(--tt-clip-bg)] text-[var(--tt-clip-fg)]",
  graphic: "bg-[var(--tt-graphic-bg)] text-[var(--tt-graphic-fg)]",
  post: "bg-[var(--tt-post-bg)] text-[var(--tt-post-fg)]",
  article: "bg-[var(--tt-article-bg)] text-[var(--tt-article-fg)]",
  photo: "bg-[var(--tt-photo-bg)] text-[var(--tt-photo-fg)]",
};
const BAR = {
  production: "bg-[var(--tt-production-bar)] text-[var(--tt-production-bar-fg)]",
  clip: "bg-[var(--tt-clip-bar)] text-[var(--tt-clip-bar-fg)]",
  graphic: "bg-[var(--tt-graphic-bar)] text-[var(--tt-graphic-bar-fg)]",
  post: "bg-[var(--tt-post-bar)] text-[var(--tt-post-bar-fg)]",
  article: "bg-[var(--tt-article-bar)] text-[var(--tt-article-bar-fg)]",
  photo: "bg-[var(--tt-photo-bar)] text-[var(--tt-photo-bar-fg)]",
};
const NEUTRAL = "bg-track text-fg-muted";

/** Capsule classes (chip / label / icon tile): tinted background + coloured text. */
export const typeCapsule = (type) => CAPSULE[type] ?? NEUTRAL;
/** Block classes (calendar bars, timeline bars, legend swatches): a stronger fill + readable text. */
export const typeBar = (type) => BAR[type] ?? NEUTRAL;
/** A CSS var() for inline styles: role = fg | bg | bar | bar-fg | solid. */
export const typeVar = (type, role = "fg") => (TYPE_STYLE_KEYS.includes(type) ? `var(--tt-${type}-${role})` : role === "solid" ? "var(--ds-fg-muted)" : "var(--ds-track)");

/**
 * The colour values (mirrors app/globals.css — node checks compare the two and
 * test contrast). Light: text on capsule bg; dark: text on the translucent bg
 * over the dark card.
 */
export const TYPE_TOKENS = {
  light: {
    production: { fg: "#a16207", bg: "#fef9c3" },
    clip: { fg: "#1d4ed8", bg: "#dbeafe" },
    graphic: { fg: "#15803d", bg: "#dcfce7" },
    post: { fg: "#6d28d9", bg: "#ede9fe" },
    article: { fg: "#374151", bg: "#f3f4f6" },
    photo: { fg: "#be185d", bg: "#fce7f3" },
  },
  dark: {
    production: { fg: "#fde047", bg: "rgba(250, 204, 21, 0.16)" },
    clip: { fg: "#93c5fd", bg: "rgba(59, 130, 246, 0.18)" },
    graphic: { fg: "#86efac", bg: "rgba(34, 197, 94, 0.16)" },
    post: { fg: "#c4b5fd", bg: "rgba(139, 92, 246, 0.18)" },
    article: { fg: "#d1d5db", bg: "rgba(156, 163, 175, 0.18)" },
    photo: { fg: "#f9a8d4", bg: "rgba(236, 72, 153, 0.18)" },
  },
};
