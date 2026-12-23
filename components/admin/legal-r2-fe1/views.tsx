// Server-rendered building blocks for the Round 2 Legal console (fe1). State is always text, never colour alone, and
// is only what a read returned: nothing here derives or guesses a legal status.

import Link from "next/link";
import type { ReactNode } from "react";
import type { ApiError } from "@/lib/api/client";
import { explainRegisterError } from "@/lib/api/legal-registers";

export type Rec = Record<string, unknown>;
export const str = (v: unknown): string => (typeof v === "string" ? v : v == null ? "" : String(v));
export const day = (v: unknown): string => str(v).slice(0, 10);
export const words = (v: unknown): string => str(v).toLowerCase().replace(/_/g, " ").replace(/^./, (c) => c.toUpperCase());
export const rowVersionOf = (r: Rec | null | undefined): number | undefined => (r && typeof r.row_version === "number" && Number.isInteger(r.row_version) && r.row_version >= 1 ? r.row_version : undefined);

const GOOD = new Set(["CERTIFIED", "APPROVED", "ACTIVE", "VERIFIED", "RESOLVED", "GRANTED", "LINKED"]);
const BAD = new Set(["RETIRED", "REVOKED", "REJECTED", "DECLINED", "EXPIRED", "SUSPENDED", "UNLINKED", "AUTHORITY_CONFLICT", "OPEN", "SURRENDERED", "WITHDRAWN"]);

/** The status as the service states it, with a text prefix that says whether it is a server-confirmed state. */
export function Status({ value }: { value: unknown }) {
  const v = str(value);
  if (!v) return <span>—</span>;
  const tone = GOOD.has(v) ? "border-emerald-300 text-emerald-800 dark:text-emerald-300" : BAD.has(v) ? "border-red-300 text-red-800 dark:text-red-300" : "border-slate-300 text-slate-700 dark:text-slate-300";
  return <span className={`inline-flex items-center rounded border px-1.5 py-0.5 text-[11.5px] font-medium ${tone}`}><span className="sr-only">Status as stored by the service: </span>{words(v)}</span>;
}

export function Panel({ title, id, note, children }: { title: string; id: string; note?: ReactNode; children: ReactNode }) {
  return (
    <section aria-labelledby={id} className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
      <h2 id={id} className="text-[14px] font-semibold text-slate-900 dark:text-slate-100">{title}</h2>
      {note && <p className="mt-1 text-[12.5px] text-slate-500 dark:text-slate-400">{note}</p>}
      <div className="mt-3">{children}</div>
    </section>
  );
}

/** A read that failed stays a failure; it is never drawn as an empty list. */
export function Unavailable({ what, error }: { what: string; error: ApiError }) {
  const denied = error.status === 403;
  return (
    <div role="alert" className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-[12.5px] text-amber-900 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200">
      <span className="font-semibold">{what} could not be read{denied ? " (not permitted)" : error.status === 501 ? " (not available from the service)" : ""}.</span> {explainRegisterError(error.message)}
      {error.status ? <span className="ml-1 font-mono text-[11.5px]">HTTP {error.status}</span> : null}
    </div>
  );
}

export function NotAvailable({ children }: { children: ReactNode }) {
  return <p role="note" className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-[12.5px] text-slate-600 dark:border-slate-700 dark:bg-slate-800/50 dark:text-slate-300"><span className="font-semibold">Not available. </span>{children}</p>;
}

export function Empty({ children }: { children: ReactNode }) {
  return <p className="text-[12.5px] text-slate-500 dark:text-slate-400">{children}</p>;
}

export function Table({ caption, head, rows }: { caption: string; head: string[]; rows: ReactNode[][] }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-left text-[12.5px]">
        <caption className="sr-only">{caption}</caption>
        <thead><tr>{head.map((h) => <th key={h} scope="col" className="border-b border-slate-200 px-2 py-1.5 font-medium text-slate-500 dark:border-slate-700 dark:text-slate-400">{h}</th>)}</tr></thead>
        <tbody>{rows.map((r, i) => <tr key={i} className="border-b border-slate-100 align-top dark:border-slate-800">{r.map((c, j) => <td key={j} className="px-2 py-1.5 text-slate-800 dark:text-slate-200">{c}</td>)}</tr>)}</tbody>
      </table>
    </div>
  );
}

export function Facts({ items }: { items: [string, ReactNode][] }) {
  return (
    <dl className="grid grid-cols-1 gap-x-6 gap-y-1.5 text-[12.5px] sm:grid-cols-2">
      {items.map(([k, v]) => <div key={k} className="flex gap-2"><dt className="w-44 shrink-0 text-slate-500 dark:text-slate-400">{k}</dt><dd className="min-w-0 break-words text-slate-900 dark:text-slate-100">{v === "" || v == null ? "—" : v}</dd></div>)}
    </dl>
  );
}

export const R2_TABS = [
  { href: "/admin/legal-r2-fe1/ip-review", label: "IP review constraints" },
  { href: "/admin/legal-r2-fe1/permits", label: "Permit lifecycle" },
  { href: "/admin/legal-r2-fe1/signing-authority", label: "Signing authority" },
] as const;

export function R2Nav({ current, entity }: { current: string; entity: string }) {
  return (
    <nav aria-label="Round 2 Legal screens" className="flex flex-wrap gap-2">
      {R2_TABS.map((t) => (
        <Link key={t.href} href={entity ? `${t.href}?entity=${encodeURIComponent(entity)}` : t.href} aria-current={t.href === current ? "page" : undefined}
          className={`rounded-lg border px-3 py-1.5 text-[12.5px] font-medium ${t.href === current ? "border-navy-500 bg-navy-50 text-navy-800 dark:bg-navy-900/30 dark:text-navy-200" : "border-slate-200 text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300"}`}>{t.label}</Link>
      ))}
    </nav>
  );
}

export function Permissions({ items }: { items: [string, string][] }) {
  return (
    <details className="rounded-lg border border-slate-200 px-3 py-2 text-[12.5px] dark:border-slate-700">
      <summary className="cursor-pointer font-medium text-slate-700 dark:text-slate-200">Permissions each step needs</summary>
      <p className="mt-2 text-slate-500 dark:text-slate-400">The console cannot see your grants. Each step is checked by the service for the legal entity; a refusal is shown with its reason. Separation of duties is enforced by the service, not here.</p>
      <ul className="mt-2 list-disc space-y-0.5 pl-5">{items.map(([a, p]) => <li key={a}><span className="font-mono text-[11.5px]">{p}</span> — {a}</li>)}</ul>
    </details>
  );
}

export function href(base: string, params: Record<string, string | undefined>): string {
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) if (v) q.set(k, v);
  const s = q.toString();
  return s ? `${base}?${s}` : base;
}
