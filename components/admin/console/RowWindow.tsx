"use client";

import { useLayoutEffect, useRef, type ReactNode } from "react";

/**
 * Caps a register table at `rows` visible rows and scrolls the rest inside the
 * card, so a long register does not push the page down. The height is measured
 * from the table itself (header plus the first `rows` rows), so it stays exact
 * when rows wrap or the window is resized. Before hydration an estimate of the
 * same height applies, so the page does not jump on load.
 */
export function RowWindow({ rows, className, children }: { rows: number; className?: string; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    const box = ref.current;
    const table = box?.querySelector("table");
    if (!box || !table) return;
    const fit = () => {
      const last = table.querySelector<HTMLTableRowElement>(`tbody > tr:nth-child(${rows})`);
      // Fewer rows than the cap: no limit, so there is no empty scroll area.
      if (!last || !last.nextElementSibling) {
        box.style.maxHeight = "";
        return;
      }
      // Rects are in zoomed pixels, max-height in the element's own: the
      // console shell applies CSS zoom, so convert by the table's own ratio.
      const rect = table.getBoundingClientRect();
      const scale = rect.height ? table.offsetHeight / rect.height : 1;
      const height = (last.getBoundingClientRect().bottom - rect.top) * scale;
      box.style.maxHeight = `${Math.ceil(height)}px`;
    };
    fit();
    const observer = new ResizeObserver(fit);
    observer.observe(table);
    return () => observer.disconnect();
  }, [rows]);

  return (
    <div ref={ref} className={className} style={{ maxHeight: `${rows * 61 + 37}px` }}>
      {children}
    </div>
  );
}
