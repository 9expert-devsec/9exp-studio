// Report → PNG (round 72, shared since round 78): the report area (#report-content
// or any element) at 2×, on the page's own background; nodes marked
// data-export-skip (buttons, menus) are left out. html-to-image loads on demand.
// Client only (called from click handlers). Resolves true when the file was saved.

export async function saveElementPng(el, fileBase) {
  if (!el) return false;
  const { toPng } = await import("html-to-image");
  const bg = getComputedStyle(document.body).backgroundColor;
  const url = await toPng(el, { pixelRatio: 2, backgroundColor: bg, cacheBust: true, filter: (node) => !node.dataset?.exportSkip });
  const a = document.createElement("a");
  a.href = url;
  a.download = `${fileBase}.png`;
  a.click();
  return true;
}
