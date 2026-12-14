// The details of one exception, opened from the register (?id=source:id) as a
// panel over the page's right side: where it stands (three plain steps), the
// facts, what happens next in one sentence, and the one or two buttons that
// move it, or the console where it is moved.

import Link from "next/link";
import { ArrowUpRight, Check, X } from "lucide-react";
import { cn } from "@/lib/utils";
import type { EscalationRecord } from "@/lib/api/compliance";
import {
  RESOLUTION_TARGET_DAYS,
  SEVERITY_LABEL,
  SOURCE_CONSOLE,
  SOURCE_NOUN,
  SOURCE_SERVICE,
  ageDays,
  ageText,
  dayText,
  dueText,
  isOverdue,
  nextStep,
  stepIndex,
  words,
  type ExceptionRow,
} from "@/lib/my-work-exceptions";
import { INK, MUTED, SEVERITY_CHIP, statusChip } from "./palette";
import { Chip } from "./register-client";
import { CaseActions, DrawerKeys, PayrollActions } from "./actions-client";

const STEPS = ["Raised", "Being handled", "Resolved"];

function Steps({ at }: { at: 0 | 1 | 2 }) {
  return (
    <ol className="flex items-center" aria-label="Where it stands">
      {STEPS.map((s, i) => {
        const done = i < at || at === 2;
        const current = i === at;
        return (
          <li key={s} className="flex flex-1 items-center last:flex-none">
            <span className="flex flex-col items-center gap-1">
              <span
                className={cn(
                  "flex h-6 w-6 items-center justify-center rounded-full border-2 text-[11px] font-bold",
                  done ? "border-[#1f9d55] bg-[#1f9d55] text-white" : current ? "border-[#0b3a75] bg-white text-[#0b3a75] dark:bg-slate-900 dark:text-blue-300" : "border-slate-200 bg-white text-slate-400 dark:border-slate-700 dark:bg-slate-900",
                )}
              >
                {done ? <Check className="h-3.5 w-3.5" strokeWidth={3} /> : i + 1}
              </span>
              <span className={cn("whitespace-nowrap text-[11.5px]", current ? "font-semibold text-[#0b1838] dark:text-slate-100" : "text-slate-500 dark:text-slate-400")}>{s}</span>
            </span>
            {i < STEPS.length - 1 && <span className={cn("mx-1 mb-5 h-0.5 flex-1 rounded", i < at ? "bg-[#1f9d55]" : "bg-slate-200 dark:bg-slate-700")} />}
          </li>
        );
      })}
    </ol>
  );
}

export function ExceptionDrawer({
  row,
  closeHref,
  me,
  now,
  escalations,
}: {
  row: ExceptionRow;
  closeHref: string;
  me: string;
  now: number;
  escalations?: EscalationRecord[] | null;
}) {
  const overdue = isOverdue(row, now);
  const home = SOURCE_CONSOLE[row.source];
  const target =
    row.source === "sod"
      ? `Expires ${dayText(row.dueAt)}`
      : `${RESOLUTION_TARGET_DAYS[row.severity]} day${RESOLUTION_TARGET_DAYS[row.severity] === 1 ? "" : "s"} for ${SEVERITY_LABEL[row.severity].toLowerCase()} · by ${dayText(row.dueAt)}`;
  const facts: [string, string][] = [
    ["Kind", SOURCE_NOUN[row.source]],
    ["About", row.detail || "—"],
    ["Domain", row.domain],
    ["Entity", row.entity],
    ["Owner", row.owner],
    ["Raised by", row.raisedBy],
    ["Raised", `${dayText(row.createdAt)} · ${ageText(ageDays(row, now))} ago`],
    ["Resolution target", target],
    ...(row.sourceSeverity ? ([["Source severity", row.sourceSeverity]] as [string, string][]) : []),
    ...row.facts.map((f) => [f.label, f.label === "Escalated" ? dayText(Date.parse(f.value)) : f.value] as [string, string]),
    ...(row.linked ? ([["Linked record", `${row.linked.type} · ${row.linked.id}`]] as [string, string][]) : []),
    ["Held by", SOURCE_SERVICE[row.source]],
    ["Record ID", row.id],
  ];
  return (
    <div className="fixed inset-0 z-40" role="dialog" aria-modal="true" aria-labelledby="exc-drawer-title" data-testid="exc-drawer">
      <DrawerKeys closeHref={closeHref} />
      <Link href={closeHref} scroll={false} aria-label="Close details" className="absolute inset-0 bg-slate-950/25 backdrop-blur-[1px]" />
      <aside className="absolute inset-y-0 right-0 flex w-full max-w-[440px] flex-col bg-white shadow-2xl dark:bg-slate-900">
        <header className="border-b border-slate-100 px-6 pb-4 pt-5 dark:border-slate-800">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <p className={cn("font-mono text-[12px] tracking-wide", MUTED)}>{row.ref}</p>
              <h2 id="exc-drawer-title" className={cn("mt-1 text-[19px] font-bold leading-tight", INK)}>
                {row.title}
              </h2>
            </div>
            <Link href={closeHref} scroll={false} aria-label="Close" className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600 dark:hover:bg-slate-800">
              <X className="h-5 w-5" />
            </Link>
          </div>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <Chip className={SEVERITY_CHIP[row.severity]}>{SEVERITY_LABEL[row.severity]}</Chip>
            <Chip className={statusChip(row.status, row.stage)}>{row.statusLabel}</Chip>
            <span className={cn("text-[12px] font-medium", overdue ? "text-[#de2f28] dark:text-rose-400" : MUTED)}>{dueText(row, now)}</span>
          </div>
        </header>

        <div className="flex-1 space-y-5 overflow-y-auto px-6 py-5">
          <Steps at={stepIndex(row)} />

          <div
            className={cn(
              "rounded-xl px-4 py-3 text-[13px] leading-relaxed",
              overdue ? "bg-rose-50 text-rose-900 dark:bg-rose-500/10 dark:text-rose-200" : "bg-[#eef4fd] text-[#123a6b] dark:bg-blue-500/10 dark:text-blue-100",
            )}
          >
            <p className="mb-0.5 text-[11.5px] font-semibold uppercase tracking-wide opacity-75">What happens next</p>
            {nextStep(row, now)}
          </div>

          <dl className="divide-y divide-slate-100 rounded-xl border border-slate-200 text-[13px] dark:divide-slate-800 dark:border-slate-700">
            {facts.map(([k, v]) => (
              <div key={k} className="grid grid-cols-[8.5rem_minmax(0,1fr)] gap-3 px-4 py-2.5">
                <dt className={MUTED}>{k}</dt>
                <dd className={cn("break-words font-medium", INK, k === "Record ID" && "font-mono text-[12px] font-normal")}>{v}</dd>
              </div>
            ))}
          </dl>

          {row.source === "case" && escalations !== undefined && (
            <section>
              <h3 className={cn("mb-2 text-[13px] font-semibold", INK)}>Escalations</h3>
              {escalations === null ? (
                <p className={cn("text-[12.5px]", MUTED)}>The escalation history could not be read.</p>
              ) : escalations.length === 0 ? (
                <p className={cn("text-[12.5px]", MUTED)}>Not escalated.</p>
              ) : (
                <ul className="space-y-2">
                  {escalations.map((e) => (
                    <li key={e.escalation_record_id} className="rounded-lg border border-slate-200 px-3 py-2 text-[12.5px] dark:border-slate-700">
                      <p className={cn("font-medium", INK)}>
                        To {words(e.escalated_to_role)} · {dayText(Date.parse(e.escalated_at || e.created_at))}
                      </p>
                      <p className={MUTED}>{e.escalation_reason}</p>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          )}
        </div>

        <footer className="space-y-3 border-t border-slate-100 px-6 py-4 dark:border-slate-800">
          {row.source === "case" && <CaseActions caseId={row.id} status={row.status} refLabel={row.ref} raisedByMe={row.raisedById === me} />}
          {row.source === "payroll" && row.stage !== "resolved" && <PayrollActions id={row.id} refLabel={row.ref} />}
          <div className="flex items-center gap-3">
            <Link href={home.href} className="inline-flex items-center gap-1 text-[13px] font-medium text-[#1d58c9] hover:underline dark:text-blue-300">
              {row.source === "sod" && row.stage !== "resolved" ? (row.status === "REQUESTED" ? "Decide in Authorization" : "Manage in Authorization") : `Open in ${home.label}`}
              <ArrowUpRight className="h-3.5 w-3.5" />
            </Link>
          </div>
        </footer>
      </aside>
    </div>
  );
}
