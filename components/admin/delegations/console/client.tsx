"use client";

// The small interactive pieces of the Delegated Authority register: a table
// row that opens its grant when clicked, the "…" row menu, a date-and-time
// field that sends an exact instant, and the rows-per-page select.

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Check, Copy, Eye, History, MoreHorizontal } from "lucide-react";
import { cn } from "@/lib/utils";
import { uiZoom } from "@/lib/ui-zoom";

/** A row that opens `href` on click; clicks on links, buttons and menus inside it keep their own meaning. */
export function ClickRow({ href, selected, children, testId, className }: { href: string; selected?: boolean; children: ReactNode; testId?: string; className?: string }) {
  const router = useRouter();
  return (
    <tr
      data-testid={testId}
      aria-selected={selected || undefined}
      onClick={(e) => {
        if ((e.target as HTMLElement).closest("a,button,input,select,[role=menu]")) return;
        router.push(href, { scroll: false });
      }}
      className={cn(
        "h-[52px] cursor-pointer border-b border-[#edf0f4] transition-colors dark:border-slate-800",
        selected ? "bg-[#eef5fc] dark:bg-blue-500/10" : "hover:bg-[#f7f9fc] dark:hover:bg-slate-800/50",
        className,
      )}
    >
      {children}
    </tr>
  );
}

const ITEM =
  "flex w-full items-center gap-2.5 rounded-md px-2.5 py-2 text-left text-[13px] text-[#1f2a44] hover:bg-slate-100 focus-visible:bg-slate-100 focus-visible:outline-none dark:text-slate-200 dark:hover:bg-slate-800";

/** "…" menu: open the details, open the audit history, copy the grant id. */
export function RowMenu({ label, detailHref, historyHref, copyValue }: { label: string; detailHref: string; historyHref?: string; copyValue: string }) {
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState<{ top: number; right: number } | null>(null);
  const [copied, setCopied] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const close = () => setOpen(false);
    const down = (e: MouseEvent) => {
      const t = e.target as Node;
      if (button.current?.contains(t) || menu.current?.contains(t)) return;
      close();
    };
    const key = (e: KeyboardEvent) => e.key === "Escape" && close();
    document.addEventListener("mousedown", down);
    document.addEventListener("keydown", key);
    window.addEventListener("resize", close);
    window.addEventListener("scroll", close, true);
    return () => {
      document.removeEventListener("mousedown", down);
      document.removeEventListener("keydown", key);
      window.removeEventListener("resize", close);
      window.removeEventListener("scroll", close, true);
    };
  }, [open]);

  return (
    <>
      <button
        ref={button}
        type="button"
        aria-label={`Actions for ${label}`}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={(e) => {
          if (!open) {
            // Fixed, so the table's scroller never clips it. The rect is in screen
            // pixels; top/right are CSS pixels of the zoomed page (lib/ui-zoom.ts).
            const z = uiZoom();
            const r = e.currentTarget.getBoundingClientRect();
            const below = window.innerHeight - r.bottom > 140 * z;
            setPos({ top: below ? (r.bottom + 4) / z : (r.top - 4) / z - 116, right: (window.innerWidth - r.right) / z });
          }
          setOpen(!open);
        }}
        className="inline-flex h-[26px] w-[30px] items-center justify-center rounded-md text-[#3b4660] hover:bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1b4b7a]/40 dark:text-slate-300 dark:hover:bg-slate-800"
      >
        <MoreHorizontal className="h-[18px] w-[18px]" strokeWidth={2.4} />
      </button>
      {open && pos && (
        <div ref={menu} role="menu" style={{ top: pos.top, right: pos.right }} className="fixed z-50 w-52 rounded-lg border border-slate-200 bg-white p-1 shadow-lg dark:border-slate-700 dark:bg-slate-900">
          <Link role="menuitem" href={detailHref} scroll={false} className={ITEM} onClick={() => setOpen(false)}>
            <Eye className="h-4 w-4 text-slate-500" /> View details
          </Link>
          {historyHref && (
            <Link role="menuitem" href={historyHref} scroll={false} className={ITEM} onClick={() => setOpen(false)}>
              <History className="h-4 w-4 text-slate-500" /> Audit history
            </Link>
          )}
          <button
            role="menuitem"
            type="button"
            className={ITEM}
            onClick={() => {
              void navigator.clipboard?.writeText(copyValue).then(() => {
                setCopied(true);
                setTimeout(() => {
                  setCopied(false);
                  setOpen(false);
                }, 700);
              });
            }}
          >
            {copied ? <Check className="h-4 w-4 text-emerald-600" /> : <Copy className="h-4 w-4 text-slate-500" />}
            {copied ? "Copied" : "Copy ID"}
          </button>
        </div>
      )}
    </>
  );
}

/**
 * A date-and-time input that submits an exact instant. datetime-local gives a
 * wall-clock time with no zone; the server does not know the reader's zone, so
 * the browser converts it here and the form carries the ISO instant.
 */
export function DateTimeField({ id, name, label, defaultValue, min, required, hint }: { id: string; name: string; label: string; defaultValue?: string; min?: string; required?: boolean; hint?: string }) {
  const toLocal = (iso?: string) => {
    if (!iso) return "";
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return "";
    const p = (n: number) => String(n).padStart(2, "0");
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
  };
  const [iso, setIso] = useState(() => (defaultValue ? new Date(defaultValue).toISOString() : ""));
  return (
    <div>
      <label htmlFor={id} className="mb-1.5 block text-[13px] font-medium text-slate-700 dark:text-slate-200">
        {label} {required && <span className="text-rose-500">*</span>}
      </label>
      <input
        id={id}
        type="datetime-local"
        required={required}
        defaultValue={toLocal(defaultValue)}
        min={toLocal(min)}
        suppressHydrationWarning
        onChange={(e) => {
          const d = new Date(e.currentTarget.value);
          setIso(Number.isNaN(d.getTime()) ? "" : d.toISOString());
        }}
        className="h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 outline-none focus:border-navy-500 focus:ring-2 focus:ring-navy-500/20 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
      />
      <input type="hidden" name={name} value={iso} />
      {hint && <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">{hint}</p>}
    </div>
  );
}

/** Rows per page: changing it reloads the register at page 1. */
export function RowsPerPage({ value, options }: { value: number; options: { n: number; href: string }[] }) {
  const router = useRouter();
  return (
    <label className="inline-flex items-center gap-1.5 text-[11.5px] text-[#727b87] dark:text-slate-400">
      <select
        aria-label="Rows per page"
        value={value}
        onChange={(e) => {
          const hit = options.find((o) => o.n === Number(e.currentTarget.value));
          if (hit) router.push(hit.href, { scroll: false });
        }}
        className="h-[26px] appearance-none rounded-[6px] border border-transparent bg-transparent pl-1 pr-1 text-right text-[11.5px] text-[#727b87] hover:border-[#dfe4ec] focus:border-[#1b4b7a] focus:outline-none dark:text-slate-400"
      >
        {options.map((o) => (
          <option key={o.n} value={o.n}>
            {o.n}
          </option>
        ))}
      </select>
      rows per page
    </label>
  );
}
