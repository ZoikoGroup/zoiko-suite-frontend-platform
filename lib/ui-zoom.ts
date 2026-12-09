// The interface scale on <html> (--ui-zoom in app/globals.css): 0.75 on
// desktop-wide screens, 1 elsewhere. Under CSS zoom, getBoundingClientRect()
// and window.innerWidth/innerHeight are screen pixels, while top/left/height
// set from script are CSS pixels of the zoomed page: divide a screen-pixel
// value by uiZoom() before using it as a CSS length.

export function uiZoom(): number {
  if (typeof window === "undefined") return 1;
  const z = parseFloat(getComputedStyle(document.documentElement).zoom);
  return Number.isFinite(z) && z > 0 ? z : 1;
}
