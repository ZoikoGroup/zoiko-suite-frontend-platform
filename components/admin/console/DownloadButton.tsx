"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { AlertTriangle, Loader2, X } from "lucide-react";

/**
 * A file download (CSV, evidence bundle) that stays on the page when the
 * server refuses it (walkthrough, 16 Dec 2026). A plain link opened the
 * route's JSON error as a page ("{"error":"… (403) — AUTHORIZATION_DENIED…"}");
 * this fetches the file first, saves it under the server's file name when it
 * comes, and otherwise shows the refusal in words as a warning toast.
 * Without JavaScript it is still the plain link.
 */
export function DownloadButton({
  href,
  className,
  children,
  refusedText = "You do not hold the permission for this download. Ask an administrator for the role.",
}: {
  href: string;
  className?: string;
  children: ReactNode;
  /** What a 403 means here, in words. */
  refusedText?: string;
}) {
  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState<{ title: string; text: string } | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => () => {
    if (timer.current) clearTimeout(timer.current);
  }, []);

  function show(title: string, text: string) {
    if (timer.current) clearTimeout(timer.current);
    setToast({ title, text });
    timer.current = setTimeout(() => setToast(null), 8000);
  }

  async function download() {
    setBusy(true);
    try {
      const res = await fetch(href, { credentials: "same-origin" });
      if (!res.ok) {
        const reason = await res
          .json()
          .then((b: { error?: string }) => b?.error)
          .catch(() => undefined);
        if (res.status === 403) show("Export refused", refusedText);
        else if (res.status === 401) show("Export refused", "Your session has ended. Sign in again, then export.");
        else show("Export failed", reason ? `${reason}. Try again shortly.` : `The server answered ${res.status}. Try again shortly.`);
        return;
      }
      const name = /filename="?([^";]+)"?/i.exec(res.headers.get("Content-Disposition") ?? "")?.[1] ?? "download";
      const url = URL.createObjectURL(await res.blob());
      const a = document.createElement("a");
      a.href = url;
      a.download = name;
      a.click();
      URL.revokeObjectURL(url);
    } catch {
      show("Export failed", "The console could not reach the server. Try again shortly.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <a
        href={href}
        aria-busy={busy || undefined}
        onClick={(e) => {
          e.preventDefault();
          if (!busy) void download();
        }}
        className={className}
      >
        {busy ? <Loader2 aria-hidden className="h-4 w-4 animate-spin" /> : null}
        {children}
      </a>
      {/* Portalled to <body>: inside a header with its own containing block
          (a transform or filter) a fixed box is placed against that block,
          and covered the Export button instead of the page corner. */}
      {toast &&
        createPortal(
        <div
          role="alert"
          className="fixed right-6 top-20 z-50 flex w-[22rem] max-w-[calc(100vw-2.5rem)] items-start gap-3 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-amber-950 shadow-lg dark:border-amber-500/40 dark:bg-slate-900 dark:text-amber-100"
        >
          <AlertTriangle aria-hidden className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
          <div className="min-w-0 flex-1">
            <p className="text-[13px] font-semibold">{toast.title}</p>
            <p className="mt-0.5 text-[12.5px] leading-snug text-amber-900 dark:text-amber-200">{toast.text}</p>
          </div>
          <button
            type="button"
            aria-label="Dismiss"
            onClick={() => setToast(null)}
            className="rounded p-0.5 text-amber-700 hover:bg-amber-100 dark:text-amber-300 dark:hover:bg-slate-800"
          >
            <X className="h-4 w-4" />
          </button>
        </div>,
          document.body,
        )}
    </>
  );
}
