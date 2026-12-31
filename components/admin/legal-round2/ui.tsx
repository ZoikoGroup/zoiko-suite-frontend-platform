// Shared presentation for the Round 2 Legal screens. Server-safe (no hooks). Status is always words first: a colour
// is never the only carrier of meaning.

import type { ReactNode } from "react";
import { AlertTriangle, CheckCircle2, CircleDashed, Info, Lock, OctagonX } from "lucide-react";
import { Badge } from "@/components/ui";
import type { ApiError } from "@/lib/api/client";
import { describeReadFailure } from "@/lib/legal-round2/errors";

type Tone = "success" | "warning" | "danger" | "neutral" | "info";

const STATUS_TONE: Record<string, Tone> = {
  OPEN: "info", IN_REVIEW: "info", ESCALATED: "warning", RESOLVED: "success", WITHDRAWN: "neutral",
  PROPOSED: "warning", ENGAGED: "danger", RESTORED: "success", CANCELLED: "neutral",
  QUARANTINED: "warning", RECONCILED: "success", APPROVED: "success", REJECTED: "neutral",
  PENDING_APPROVAL: "warning", EXECUTED: "success", EXPIRED: "neutral",
  VERIFIED: "success", UNVERIFIED: "warning", REVOKED: "danger",
};

/** What each status means, so the badge carries its own reason for a screen reader and a keyboard user. */
const STATUS_MEANING: Record<string, string> = {
  OPEN: "raised, not yet in review", IN_REVIEW: "a reviewer is looking at it", ESCALATED: "escalated, still open", RESOLVED: "decided; closed",
  WITHDRAWN: "withdrawn without a decision; closed", PROPOSED: "requested, blocks nothing yet", ENGAGED: "in force: blocks its command class",
  RESTORED: "lifted", CANCELLED: "withdrawn before it took effect", QUARANTINED: "awaiting supervised reconciliation",
  RECONCILED: "reconciliation approved", APPROVED: "approved", REJECTED: "rejected", PENDING_APPROVAL: "waiting for a second person",
  EXECUTED: "carried out", EXPIRED: "expired undecided", VERIFIED: "verified", UNVERIFIED: "recorded, not yet verified", REVOKED: "no longer valid from the time recorded",
};

export function StatusPill({ value, label }: { value?: string | null; label?: string }) {
  if (!value) return <Badge tone="neutral">Not stated</Badge>;
  const meaning = STATUS_MEANING[value];
  return (
    <Badge tone={STATUS_TONE[value] ?? "neutral"} dot title={meaning} aria-label={`${label ? label + ": " : "Status: "}${value.replace(/_/g, " ").toLowerCase()}${meaning ? ", " + meaning : ""}`}>
      {value.replace(/_/g, " ")}
    </Badge>
  );
}

export function Notice({ tone = "info", title, children }: { tone?: "info" | "warning" | "danger" | "success"; title?: string; children?: ReactNode }) {
  const styles = {
    info: "border-slate-200 bg-slate-50 text-slate-700 dark:border-slate-700 dark:bg-slate-800/60 dark:text-slate-300",
    warning: "border-amber-200 bg-amber-50 text-amber-900 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200",
    danger: "border-rose-200 bg-rose-50 text-rose-900 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-200",
    success: "border-emerald-200 bg-emerald-50 text-emerald-900 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-200",
  }[tone];
  const Icon = { info: Info, warning: AlertTriangle, danger: OctagonX, success: CheckCircle2 }[tone];
  return (
    <div role={tone === "danger" || tone === "warning" ? "alert" : "note"} className={`flex items-start gap-2.5 rounded-lg border px-3.5 py-2.5 text-sm ${styles}`}>
      <Icon className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
      <div className="min-w-0 space-y-1">
        {title && <p className="font-semibold">{title}</p>}
        {children && <div className="leading-relaxed">{children}</div>}
      </div>
    </div>
  );
}

/** A read that failed. Distinguishes "not permitted" and "unavailable" from "nothing there". */
export function ReadFailure({ error, what, action }: { error: ApiError; what: string; action?: string }) {
  const f = describeReadFailure(error, what, action);
  return (
    <Notice tone={f.tone === "danger" ? "danger" : "warning"} title={f.title}>
      {f.detail}
    </Notice>
  );
}

export function Empty({ children }: { children: ReactNode }) {
  return (
    <p className="flex items-center gap-2 rounded-lg border border-dashed border-slate-300 px-4 py-6 text-sm text-slate-500 dark:border-slate-700 dark:text-slate-400">
      <CircleDashed className="h-4 w-4 shrink-0" aria-hidden="true" />
      {children}
    </p>
  );
}

export function Section({ id, title, subtitle, children }: { id: string; title: string; subtitle?: string; children: ReactNode }) {
  return (
    <section aria-labelledby={id} className="rounded-xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900">
      <header className="border-b border-slate-100 px-5 py-4 dark:border-slate-800">
        <h2 id={id} className="text-sm font-semibold text-slate-800 dark:text-slate-200">{title}</h2>
        {subtitle && <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">{subtitle}</p>}
      </header>
      <div className="space-y-4 p-5">{children}</div>
    </section>
  );
}

export function Facts({ items }: { items: [string, ReactNode][] }) {
  const rows = items.filter(([, v]) => v !== undefined && v !== null && v !== "");
  if (!rows.length) return null;
  return (
    <dl className="grid grid-cols-1 gap-x-6 gap-y-2 text-sm sm:grid-cols-2 lg:grid-cols-3">
      {rows.map(([k, v]) => (
        <div key={k} className="min-w-0">
          <dt className="text-xs font-medium text-slate-500 dark:text-slate-400">{k}</dt>
          <dd className="break-words text-slate-800 dark:text-slate-200">{v}</dd>
        </div>
      ))}
    </dl>
  );
}

/** Evidence is cited, not read: each reference is shown as the service stored it. */
export function EvidenceList({ refs, label = "Evidence references" }: { refs?: string[] | null; label?: string }) {
  if (!refs?.length) return <p className="text-xs text-slate-500">{label}: none recorded.</p>;
  return (
    <div>
      <p className="text-xs font-medium text-slate-500 dark:text-slate-400">{label} ({refs.length}), cited as recorded, contents not read</p>
      <ul className="mt-1 flex flex-wrap gap-1.5">
        {refs.map((r) => (
          <li key={r} className="rounded-md bg-slate-100 px-2 py-0.5 font-mono text-xs text-slate-700 dark:bg-slate-800 dark:text-slate-300">{r}</li>
        ))}
      </ul>
    </div>
  );
}

export function RequiresNote({ action }: { action: string }) {
  return (
    <p className="inline-flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
      <Lock className="h-3 w-3" aria-hidden="true" /> Needs permission <code className="rounded bg-slate-100 px-1 dark:bg-slate-800">{action}</code>, checked by the service
    </p>
  );
}

export const when = (iso?: string | null) => (iso ? iso.replace("T", " ").replace(/\.\d+Z?$|Z$/, " UTC") : undefined);

export function ServerConfirms() {
  return (
    <Notice tone="info" title="Nothing is shown as decided until the service confirms">
      Every command below is sent to the service and the screen updates only from the service&apos;s own answer. A refusal, a conflict or a timeout leaves the record exactly as it was, and is shown as such.
    </Notice>
  );
}

