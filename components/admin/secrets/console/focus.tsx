"use client";

// Links above the register (KPI cards, panel rows and counts) change what the
// register and the details card show, which sits below the fold. A FocusLink
// remembers where its change lands; once the page has re-rendered with the new
// URL, FocusOnArrive scrolls that part into view, moves keyboard focus to it
// and flashes its outline, so the reader sees what their click changed.

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, type ReactNode } from "react";

/** Where a click's change lands: the register (tab or filter) or the details card (one secret). */
export type FocusTarget = "register" | "details";

let pending: FocusTarget | null = null;

function reveal(target: FocusTarget) {
  // The details card is closed on some views; the register is always there.
  const el = document.querySelector<HTMLElement>(`[data-sv-focus="${target}"]`) ?? document.querySelector<HTMLElement>('[data-sv-focus="register"]');
  if (!el) return;
  const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  el.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "start" });
  el.focus({ preventScroll: true });
  if (!reduce) {
    el.animate(
      [{ boxShadow: "0 0 0 3px rgba(201, 138, 43, 0.65)" }, { boxShadow: "0 0 0 3px rgba(201, 138, 43, 0.65)", offset: 0.5 }, { boxShadow: "0 0 0 0 rgba(201, 138, 43, 0)" }],
      { duration: 1600, easing: "ease-out" },
    );
  }
}

export function FocusLink({
  href,
  target,
  className,
  title,
  children,
  "data-testid": testId,
}: {
  href: string;
  target: FocusTarget;
  className?: string;
  title?: string;
  children: ReactNode;
  "data-testid"?: string;
}) {
  return (
    <Link
      href={href}
      scroll={false}
      className={className}
      title={title}
      data-testid={testId}
      onClick={(e) => {
        if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return; // a new tab or window: nothing to reveal here
        const next = new URL(href, window.location.href);
        // The same URL re-renders nothing, so reveal straight away.
        if (next.pathname === window.location.pathname && next.search === window.location.search) reveal(target);
        else pending = target;
      }}
    >
      {children}
    </Link>
  );
}

/** Mount once on the page: reveals the part a FocusLink pointed at after its navigation renders. */
export function FocusOnArrive() {
  const params = useSearchParams().toString();
  useEffect(() => {
    if (!pending) return;
    const target = pending;
    pending = null;
    // One frame later the new rows and details card are laid out.
    const id = requestAnimationFrame(() => reveal(target));
    return () => cancelAnimationFrame(id);
  }, [params]);
  return null;
}
