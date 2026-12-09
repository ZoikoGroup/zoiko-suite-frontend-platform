"use client";

// The interactive parts of the Exceptions register: the table (row click opens
// the details, checkboxes select rows for a CSV export, the "…" menu), its
// footer (pager and rows per page), the Filters panel and the period boxes.
// Everything a reader chooses that the server needs is put in the URL.

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition, type FormEvent, type ReactNode, type RefObject } from "react";
import { ChevronDown, ChevronLeft, ChevronRight, Copy, Download, ExternalLink, Eye, MoreHorizontal, SlidersHorizontal, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { uiZoom } from "@/lib/ui-zoom";
import { SEVERITY_LABEL, toCsv, type Severity, type Stage } from "@/lib/my-work-exceptions";
import { SEVERITY_CHIP, statusChip } from "./palette";

export type TableRow = {
  key: string;
  id: string;
  ref: string;
  title: string;
  detail: string;
  domain: string;
  entity: string;
  severity: Severity;
  status: string;
  statusLabel: string;
  stage: Stage;
  age: string;
  overdue: boolean;
  dueText: string;
  owner: string;
  createdAt: number;
  detailHref: string;
  consoleHref: string;
  consoleLabel: string;
};

export type PagerModel = {
  from: number;
  to: number;
  total: number;
  page: number;
  pages: { n: number | "gap"; href?: string }[];
  prevHref: string | null;
  nextHref: string | null;
  size: number;
  sizes: { n: number; href: string }[];
};

const INK = "text-[#0b1838] dark:text-slate-100";
const BODY = "text-[#2a3450] dark:text-slate-200";
const MUTED = "text-[#5d6982] dark:text-slate-400";

export function Chip({ className, children, title }: { className: string; children: ReactNode; title?: string }) {
  return (
    <span title={title} className={cn("inline-flex h-[22px] max-w-full items-center justify-center truncate rounded-full px-[9px] text-[12px] font-medium leading-none", className)}>
      {children}
    </span>
  );
}

// ── row menu ─────────────────────────────────────────────────────────────────

/** Close a popover on an outside click, Escape, or (for fixed menus) scroll and resize. */
function useDismiss(
  open: boolean,
  setOpen: (v: boolean) => void,
  a: RefObject<HTMLElement | null>,
  b: RefObject<HTMLElement | null> | null,
  onMove: boolean,
) {
  useEffect(() => {
    if (!open) return;
    const close = () => setOpen(false);
    const onDown = (e: MouseEvent) => {
      const t = e.target as Node;
      if (a.current?.contains(t) || b?.current?.contains(t)) return;
      close();
    };
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && close();
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    if (onMove) {
      window.addEventListener("resize", close);
      window.addEventListener("scroll", close, true);
    }
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
      window.removeEventListener("resize", close);
      window.removeEventListener("scroll", close, true);
    };
  }, [open, setOpen, a, b, onMove]);
}

const ITEM =
  "flex w-full items-center gap-2.5 rounded-md px-2.5 py-2 text-left text-[13px] text-[#1f2a44] hover:bg-slate-100 focus-visible:bg-slate-100 focus-visible:outline-none dark:text-slate-200 dark:hover:bg-slate-800";

function RowMenu({ row }: { row: TableRow }) {
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState<{ top: number; right: number } | null>(null);
  const [copied, setCopied] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  useDismiss(open, setOpen, button, menu, true);
  return (
    <>
      <button
        ref={button}
        type="button"
        aria-label={`Actions for ${row.ref}`}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={(e) => {
          e.stopPropagation();
          if (!open) {
            // Fixed, so the table's own scroller never clips it. The rect is in screen
            // pixels; top/right are CSS pixels of the zoomed page (lib/ui-zoom.ts).
            const z = uiZoom();
            const r = e.currentTarget.getBoundingClientRect();
            const below = window.innerHeight - r.bottom > 150 * z;
            setPos({ top: below ? (r.bottom + 4) / z : (r.top - 4) / z - 128, right: (window.innerWidth - r.right) / z });
          }
          setOpen(!open);
        }}
        className="inline-flex h-[26px] w-[30px] items-center justify-center rounded-md text-[#3b4660] hover:bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 dark:text-slate-300 dark:hover:bg-slate-800"
      >
        <MoreHorizontal className="h-[18px] w-[18px]" strokeWidth={2.4} />
      </button>
      {open && pos && (
        <div
          ref={menu}
          role="menu"
          onClick={(e) => e.stopPropagation()}
          style={{ top: pos.top, right: pos.right }}
          className="fixed z-50 w-56 rounded-lg border border-slate-200 bg-white p-1 shadow-lg dark:border-slate-700 dark:bg-slate-900"
        >
          <Link role="menuitem" href={row.detailHref} scroll={false} className={ITEM} onClick={() => setOpen(false)}>
            <Eye className="h-4 w-4 text-slate-500" /> View details
          </Link>
          <Link role="menuitem" href={row.consoleHref} className={ITEM} onClick={() => setOpen(false)}>
            <ExternalLink className="h-4 w-4 text-slate-500" /> Open in {row.consoleLabel}
          </Link>
          <button
            role="menuitem"
            type="button"
            className={ITEM}
            onClick={() => {
              void navigator.clipboard?.writeText(row.id).then(() => {
                setCopied(true);
                setTimeout(() => {
                  setCopied(false);
                  setOpen(false);
                }, 700);
              });
            }}
          >
            <Copy className="h-4 w-4 text-slate-500" /> {copied ? "Copied" : "Copy record ID"}
          </button>
        </div>
      )}
    </>
  );
}

// ── table ────────────────────────────────────────────────────────────────────

const PAGE_BOX =
  "inline-flex h-[28px] min-w-[28px] items-center justify-center rounded-[6px] border px-1.5 text-[13px] font-medium tabular-nums transition-colors";
const PAGE_IDLE =
  "border-[#e3e8f0] bg-white text-[#1f2a44] hover:border-slate-300 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800";
const PAGE_OFF = "pointer-events-none border-[#eef1f5] bg-white text-slate-300 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-600";

function download(rows: TableRow[]) {
  const csv = toCsv(rows);
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `exceptions-${new Date().toISOString().slice(0, 10)}.csv`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function ExceptionTable({ rows, selectedKey, pager, empty }: { rows: TableRow[]; selectedKey?: string; pager: PagerModel | null; empty?: ReactNode }) {
  const router = useRouter();
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [pending, start] = useTransition();
  // A new page of rows starts with nothing picked.
  const sig = rows.map((r) => r.key).join(",");
  const [lastSig, setLastSig] = useState(sig);
  if (sig !== lastSig) {
    setLastSig(sig);
    setPicked(new Set());
  }
  const all = rows.length > 0 && rows.every((r) => picked.has(r.key));
  const some = !all && rows.some((r) => picked.has(r.key));
  const headBox = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (headBox.current) headBox.current.indeterminate = some;
  }, [some]);

  const toggle = (key: string) =>
    setPicked((s) => {
      const n = new Set(s);
      if (n.has(key)) n.delete(key);
      else n.add(key);
      return n;
    });

  const TH = cn("px-[6px] text-left text-[12.5px] font-semibold", INK);
  const TD = "px-[6px] text-[12.5px]";
  return (
    <div className={cn("flex min-h-0 flex-1 flex-col", pending && "opacity-70")}>
      <div className="overflow-x-auto px-[7px] pt-[10px]">
        <table className="w-full min-w-[820px] table-fixed border-separate border-spacing-0">
          <colgroup>
            <col style={{ width: "3.4%" }} />
            <col style={{ width: "12.8%" }} />
            <col style={{ width: "16.4%" }} />
            <col style={{ width: "13.8%" }} />
            <col style={{ width: "9.2%" }} />
            <col style={{ width: "9.0%" }} />
            <col style={{ width: "11.8%" }} />
            <col style={{ width: "7.0%" }} />
            <col style={{ width: "11.0%" }} />
            <col style={{ width: "5.6%" }} />
          </colgroup>
          <thead>
            <tr className="h-[34px] bg-[#f8fafd] dark:bg-slate-800/50">
              <th className="rounded-l-[8px] pl-[8px] text-left">
                <input
                  ref={headBox}
                  type="checkbox"
                  aria-label="Select every row on this page"
                  checked={all}
                  onChange={() => setPicked(all ? new Set() : new Set(rows.map((r) => r.key)))}
                  className="h-[15px] w-[15px] cursor-pointer rounded-[4px] border-[#9aa5b8] accent-[#0b3a75]"
                />
              </th>
              <th className={TH}>ID</th>
              <th className={TH}>Title</th>
              <th className={TH}>Domain</th>
              <th className={TH}>Entity</th>
              <th className={TH}>Severity</th>
              <th className={TH}>Status</th>
              <th className={TH}>Age</th>
              <th className={TH}>Owner</th>
              <th className={cn(TH, "rounded-r-[8px] text-center")}>Actions</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => {
              const on = r.key === selectedKey;
              return (
                <tr
                  key={r.key}
                  data-testid="exc-row"
                  onClick={() => start(() => router.push(r.detailHref, { scroll: false }))}
                  className={cn(
                    "h-[34px] cursor-pointer transition-colors",
                    on ? "bg-[#edf3fd] dark:bg-blue-500/10" : picked.has(r.key) ? "bg-[#f6f9fe] dark:bg-slate-800/40" : "hover:bg-[#f7f9fc] dark:hover:bg-slate-800/40",
                  )}
                >
                  <td className="border-b border-[#eef1f6] pl-[8px] dark:border-slate-800" onClick={(e) => e.stopPropagation()}>
                    <input
                      type="checkbox"
                      aria-label={`Select ${r.ref}`}
                      checked={picked.has(r.key)}
                      onChange={() => toggle(r.key)}
                      className="h-[15px] w-[15px] cursor-pointer rounded-[4px] border-[#9aa5b8] accent-[#0b3a75]"
                    />
                  </td>
                  <td className={cn(TD, "truncate border-b border-[#eef1f6] text-[12px] tabular-nums dark:border-slate-800", BODY)}>
                    <Link
                      href={r.detailHref}
                      scroll={false}
                      onClick={(e) => e.stopPropagation()}
                      className="rounded hover:text-[#1d58c9] hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
                    >
                      {r.ref}
                    </Link>
                  </td>
                  <td className={cn(TD, "truncate border-b border-[#eef1f6] font-medium dark:border-slate-800", INK)} title={`${r.title} · ${r.detail}`}>
                    {r.title}
                  </td>
                  <td className={cn(TD, "truncate border-b border-[#eef1f6] dark:border-slate-800", MUTED)} title={r.domain}>
                    {r.domain}
                  </td>
                  <td className={cn(TD, "truncate border-b border-[#eef1f6] dark:border-slate-800", MUTED)} title={r.entity}>
                    {r.entity}
                  </td>
                  <td className={cn(TD, "border-b border-[#eef1f6] dark:border-slate-800")}>
                    <Chip className={SEVERITY_CHIP[r.severity]}>{SEVERITY_LABEL[r.severity]}</Chip>
                  </td>
                  <td className={cn(TD, "border-b border-[#eef1f6] dark:border-slate-800")}>
                    <Chip className={statusChip(r.status, r.stage)} title={r.statusLabel}>
                      {r.statusLabel}
                    </Chip>
                  </td>
                  <td
                    className={cn(TD, "truncate border-b border-[#eef1f6] tabular-nums dark:border-slate-800", r.overdue ? "font-semibold text-[#de2f28] dark:text-rose-400" : MUTED)}
                    title={r.overdue ? `Past its resolution target: ${r.dueText}` : r.dueText}
                  >
                    {r.age}
                  </td>
                  <td className={cn(TD, "truncate border-b border-[#eef1f6] dark:border-slate-800", MUTED)} title={r.owner}>
                    {r.owner}
                  </td>
                  <td className="border-b border-[#eef1f6] text-center dark:border-slate-800" onClick={(e) => e.stopPropagation()}>
                    <RowMenu row={r} />
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
        {rows.length === 0 && empty}
      </div>

      {pager && (
        <div className="mt-auto grid grid-cols-1 items-center gap-3 px-[14px] pb-[16px] pt-[14px] @min-[52rem]:grid-cols-[1fr_auto_1fr]">
          {picked.size > 0 ? (
            <p className={cn("flex flex-wrap items-center gap-x-3 gap-y-1 text-[13px]", BODY)} data-testid="exc-selection">
              <span className="font-semibold">{picked.size} selected</span>
              <button
                type="button"
                onClick={() => download(rows.filter((r) => picked.has(r.key)))}
                className="inline-flex items-center gap-1 font-medium text-[#1d58c9] hover:underline dark:text-blue-300"
              >
                <Download className="h-3.5 w-3.5" /> Export CSV
              </button>
              <button type="button" onClick={() => setPicked(new Set())} className={cn("hover:underline", MUTED)}>
                Clear
              </button>
            </p>
          ) : (
            <p className={cn("text-[13px]", MUTED)}>
              Showing {pager.from.toLocaleString()}–{pager.to.toLocaleString()} of {pager.total.toLocaleString()}
            </p>
          )}
          <nav aria-label="Pages" className="flex items-center gap-[4px]">
            <PageLink href={pager.prevHref} label="Previous page">
              <ChevronLeft className="h-4 w-4" />
            </PageLink>
            <span className="w-[3px]" />
            {pager.pages.map((p, i) =>
              p.n === "gap" ? (
                <span key={`g${i}`} className={cn("px-1 text-[13px]", MUTED)}>
                  …
                </span>
              ) : (
                <Link
                  key={p.n}
                  href={p.href!}
                  scroll={false}
                  aria-current={p.n === pager.page ? "page" : undefined}
                  className={cn(PAGE_BOX, p.n === pager.page ? "border-[#0b3a75] bg-[#0b3a75] text-white dark:border-blue-500 dark:bg-blue-600" : PAGE_IDLE)}
                >
                  {p.n}
                </Link>
              ),
            )}
            <span className="w-[3px]" />
            <PageLink href={pager.nextHref} label="Next page">
              <ChevronRight className="h-4 w-4" />
            </PageLink>
          </nav>
          <label className="flex h-[32px] w-fit items-center rounded-[7px] border border-[#e3e8f0] bg-white text-[13px] @min-[52rem]:justify-self-end dark:border-slate-700 dark:bg-slate-900">
            <span className={cn("border-r border-[#e3e8f0] px-[10px] dark:border-slate-700", BODY)}>Rows per page</span>
            <span className="relative">
              <select
                aria-label="Rows per page"
                value={pager.size}
                onChange={(e) => {
                  const to = pager.sizes.find((s) => s.n === Number(e.target.value));
                  if (to) start(() => router.push(to.href, { scroll: false }));
                }}
                className={cn("h-[30px] w-[54px] cursor-pointer appearance-none bg-transparent pl-[12px] pr-6 outline-none", BODY)}
              >
                {pager.sizes.map((s) => (
                  <option key={s.n} value={s.n}>
                    {s.n}
                  </option>
                ))}
              </select>
              <ChevronDown aria-hidden className="pointer-events-none absolute right-[7px] top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
            </span>
          </label>
        </div>
      )}
    </div>
  );
}

function PageLink({ href, label, children }: { href: string | null; label: string; children: ReactNode }) {
  if (!href) {
    return (
      <span aria-disabled className={cn(PAGE_BOX, PAGE_OFF)} aria-label={label}>
        {children}
      </span>
    );
  }
  return (
    <Link href={href} scroll={false} aria-label={label} className={cn(PAGE_BOX, PAGE_IDLE)}>
      {children}
    </Link>
  );
}

// ── Filters panel ────────────────────────────────────────────────────────────

export type FilterField = { name: string; label: string; value: string; options: readonly (readonly [string, string])[] };

export function FiltersMenu({
  action,
  hidden,
  fields,
  count,
  clearHref,
}: {
  action: string;
  /** Query values the panel keeps (tab, search, periods, page size). */
  hidden: Record<string, string>;
  fields: FilterField[];
  count: number;
  clearHref: string;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  useDismiss(open, setOpen, box, null, false);
  const key = fields.map((f) => f.value).join("|");
  // Only the values that narrow something go in the URL ("All…" and the
  // default order are left out), and a new filter starts at page one.
  function apply(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const params = new URLSearchParams();
    for (const [k, v] of new FormData(e.currentTarget)) {
      const s = String(v);
      if (s && !(k === "sort" && s === "newest")) params.set(k, s);
    }
    setOpen(false);
    const qs = params.toString();
    router.push(qs ? `${action}?${qs}` : action, { scroll: false });
  }
  return (
    <div ref={box} className="relative">
      <button
        type="button"
        aria-expanded={open}
        aria-haspopup="dialog"
        onClick={() => setOpen((v) => !v)}
        className={cn(
          "inline-flex h-[33px] items-center gap-[8px] rounded-[7px] border bg-white px-[13px] text-[13px] font-medium transition-colors hover:bg-slate-50 dark:bg-slate-900 dark:hover:bg-slate-800",
          count > 0 ? "border-[#9db9e3] text-[#0b3a75] dark:border-blue-500/50 dark:text-blue-300" : "border-[#e3e8f0] text-[#0b1838] dark:border-slate-700 dark:text-slate-100",
        )}
      >
        <SlidersHorizontal className="h-[16px] w-[16px]" strokeWidth={2.2} />
        Filters
        {count > 0 && <span className="ml-0.5 rounded-full bg-[#0b3a75] px-1.5 text-[11px] font-semibold leading-[17px] text-white">{count}</span>}
      </button>
      {open && (
        <div role="dialog" aria-label="Filters" className="absolute right-0 top-[calc(100%+6px)] z-40 w-[300px] rounded-xl border border-slate-200 bg-white p-4 shadow-xl dark:border-slate-700 dark:bg-slate-900">
          <div className="mb-3 flex items-center justify-between">
            <p className="text-[14px] font-semibold text-[#0b1838] dark:text-slate-100">Filter the register</p>
            <button type="button" aria-label="Close filters" onClick={() => setOpen(false)} className="rounded p-0.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600 dark:hover:bg-slate-800">
              <X className="h-4 w-4" />
            </button>
          </div>
          <form key={key} action={action} onSubmit={apply} className="space-y-3">
            {Object.entries(hidden).map(([k, v]) => (
              <input key={k} type="hidden" name={k} value={v} />
            ))}
            {fields.map((f) => (
              <label key={f.name} className="block">
                <span className="mb-1 block text-[12px] font-medium text-slate-600 dark:text-slate-400">{f.label}</span>
                <span className="relative block">
                  <select
                    name={f.name}
                    defaultValue={f.value}
                    className="h-[34px] w-full appearance-none rounded-lg border border-slate-200 bg-white pl-3 pr-8 text-[13px] text-slate-800 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                  >
                    {f.options.map(([v, l]) => (
                      <option key={v} value={v}>
                        {l}
                      </option>
                    ))}
                  </select>
                  <ChevronDown aria-hidden className="pointer-events-none absolute right-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                </span>
              </label>
            ))}
            <div className="flex items-center justify-between pt-1">
              <Link href={clearHref} scroll={false} onClick={() => setOpen(false)} className="text-[13px] font-medium text-slate-600 hover:underline dark:text-slate-300">
                Clear all
              </Link>
              <button type="submit" className="inline-flex h-[34px] items-center rounded-lg bg-[#0b3a75] px-4 text-[13px] font-semibold text-white hover:bg-[#0a3266]">
                Apply filters
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}

// ── period box ───────────────────────────────────────────────────────────────

export function PeriodSelect({ label, value, options, className }: { label: string; value: string; options: { value: string; label: string; href: string }[]; className?: string }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <label className={cn("relative block shrink-0", pending && "opacity-60", className)}>
      <span className="sr-only">{label}</span>
      <select
        value={value}
        onChange={(e) => {
          const next = options.find((o) => o.value === e.target.value);
          if (next) start(() => router.push(next.href, { scroll: false }));
        }}
        className="h-[30px] w-full cursor-pointer appearance-none rounded-[7px] border border-[#e3e8f0] bg-white pl-[10px] pr-[26px] text-[12.5px] text-[#0b1838] shadow-[0_1px_1px_rgba(16,24,40,0.03)] outline-none hover:border-slate-300 focus-visible:ring-2 focus-visible:ring-blue-500 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
      >
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
      <ChevronDown aria-hidden className="pointer-events-none absolute right-[9px] top-1/2 h-[15px] w-[15px] -translate-y-1/2 text-slate-500" />
    </label>
  );
}
