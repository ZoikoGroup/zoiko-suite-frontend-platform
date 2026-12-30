"use client";

import type { ReactNode } from "react";
import { useRouter } from "next/navigation";
import { cn } from "@/lib/utils";

/**
 * A register row that opens its details when clicked anywhere on it, not only
 * on the "…" link at its end. Clicks on a control inside the row (a link, a
 * button, a field) keep their own meaning, and selecting text does not
 * navigate. The "…" link stays, so the row still works by keyboard and without
 * JavaScript.
 */
export function RegisterRow({ href, selected, className, children }: { href: string; selected?: boolean; className?: string; children: ReactNode }) {
  const router = useRouter();
  return (
    <tr
      data-selected={selected || undefined}
      onClick={(e) => {
        if ((e.target as HTMLElement).closest("a,button,input,select,textarea,label,summary,[role=menu]")) return;
        if (typeof window !== "undefined" && window.getSelection()?.toString()) return;
        router.push(href, { scroll: false });
      }}
      className={cn("cursor-pointer", className)}
    >
      {children}
    </tr>
  );
}
