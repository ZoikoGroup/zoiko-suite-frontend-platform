"use client";

import { useEffect, useState, type ReactNode } from "react";
import Link from "next/link";
import { LifeBuoy } from "lucide-react";
import { Sidebar } from "./Sidebar";
import { Topbar } from "./Topbar";

type AdminShellProps = {
  children: ReactNode;
  user: { name: string; email: string; role: string };
  /**
   * Set while a support agent works under an approved support request
   * (11 Dec 2026): a banner on every page says whose records they are reading,
   * so nobody forgets they are in a support session.
   */
  support?: { subjectName: string } | null;
};

const COLLAPSE_STORAGE_KEY = "zoiko_sidebar_collapsed";

export function AdminShell({ children, user, support }: AdminShellProps) {
  const [mobileOpen, setMobileOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(false);

  useEffect(() => {
    // One-time sync from a browser API on mount — intentionally not an
    // external-store subscription, so a direct setState here is correct.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setCollapsed(window.localStorage.getItem(COLLAPSE_STORAGE_KEY) === "1");
  }, []);

  function toggleCollapsed() {
    setCollapsed((prev) => {
      const next = !prev;
      window.localStorage.setItem(COLLAPSE_STORAGE_KEY, next ? "1" : "0");
      return next;
    });
  }

  return (
    // `fixed inset-0`, not `h-screen`: with the shell in normal flow the
    // document itself stayed scrollable, so a page long enough to scroll <main>
    // could ALSO be scrolled at the document level — dragging the sticky Topbar
    // and the sidebar off the top of the screen and leaving dead space below.
    // Measured before the change: documentElement.scrollHeight 6067 against an
    // 834px viewport, and window.scrollTo(0, 600) moved the header to -600 even
    // though every overflowing descendant was already clipped by <main>. Taking
    // the shell out of flow leaves the document with nothing to scroll, so
    // <main> and the sidebar's nav are the only scrollers.
    <div className="fixed inset-0 flex overflow-hidden bg-canvas dark:bg-slate-950">
      <Sidebar
        mobileOpen={mobileOpen}
        onClose={() => setMobileOpen(false)}
        collapsed={collapsed}
        onToggleCollapse={toggleCollapsed}
      />
      <div className="flex min-w-0 flex-1 flex-col">
        <Topbar onMenuClick={() => setMobileOpen(true)} user={user} />
        {support && (
          <div
            role="status"
            className="flex items-center gap-3 border-b border-sky-200 bg-sky-50 px-4 py-2 text-[13px] text-sky-900 sm:px-6 lg:px-9 dark:border-sky-900 dark:bg-sky-950 dark:text-sky-100"
          >
            <LifeBuoy className="h-4 w-4 shrink-0" aria-hidden />
            <span className="min-w-0 flex-1 truncate">
              Support session: you are reading <strong>{support.subjectName}</strong>&apos;s records. Every read is recorded against the
              request.
            </span>
            <Link href="/admin/support" className="shrink-0 font-semibold underline underline-offset-2">
              Open Support Desk
            </Link>
          </div>
        )}
        <main className="flex-1 overflow-y-auto scrollbar-thin px-4 py-6 sm:px-6 lg:px-9 lg:py-7">
          {children}
        </main>
      </div>
    </div>
  );
}
