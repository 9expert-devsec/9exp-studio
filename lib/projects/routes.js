// Project route rules (round 73) — pure, shared by client components and node checks.

/**
 * Is this a Content page of a project — the content's detail and its sub-views
 * (/projects/{id}/content/{contentId}[/…], e.g. /edit)? The project header card is
 * hidden there; /content/new and the project's own tabs keep it.
 */
export const isContentDetailPath = (pathname) => /^\/projects\/[^/]+\/content\/(?!new(?:\/|$))[^/]+(?:\/.*)?$/.test(String(pathname ?? ""));
