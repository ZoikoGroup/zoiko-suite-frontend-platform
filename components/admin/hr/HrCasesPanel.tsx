"use client";

import { Fragment, useState, useTransition } from "react";
import { Badge } from "@/components/ui";
import type { HrCase, HrCaseState } from "@/lib/api/hr";
import {
  openCaseAction,
  transitionCaseAction,
  type CaseActionState,
} from "@/app/admin/hr/case-actions";
import {
  HR_CASE_TARGET_DAYS,
  caseAgeDays,
  isOpenCase,
  isOverdueCase,
  nextCaseStates,
} from "@/lib/hr-workspace";
import { formatDate } from "@/lib/format";
import { humanizeCode } from "@/lib/humanize";

const field =
  "w-full rounded-lg border border-slate-200 bg-transparent px-3 py-2 text-sm dark:border-slate-700";
const SEVERITY_TONE = {
  CRITICAL: "danger",
  HIGH: "danger",
  MEDIUM: "warning",
  LOW: "info",
} as const;
const CASE_TYPES = [
  "EMPLOYEE_RELATIONS",
  "GRIEVANCE",
  "DISCIPLINARY",
  "HR_SERVICE_INQUIRY",
  "INVESTIGATION",
];
const NEEDS_REASON = new Set<HrCaseState>(["RESOLVED", "CLOSED", "REOPENED"]);

/** HR cases (workflow-svc, PAYROLL_HR family): open a case and move it through the state machine. */
export function HrCasesPanel({ cases }: { cases: HrCase[] }) {
  const [pending, startTransition] = useTransition();
  const [notice, setNotice] = useState<CaseActionState | null>(null);
  const run = (fn: () => Promise<CaseActionState>, after?: () => void) =>
    startTransition(async () => {
      const r = await fn();
      setNotice(r);
      if (r.ok) after?.();
    });

  const [showClosed, setShowClosed] = useState(false);
  const [moving, setMoving] = useState<string | null>(null);
  const [target, setTarget] = useState<HrCaseState | "">("");
  const [reason, setReason] = useState("");

  const [caseType, setCaseType] = useState(CASE_TYPES[0]);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [severity, setSeverity] = useState("MEDIUM");
  const [confidentiality, setConfidentiality] = useState("RESTRICTED");

  const now = new Date();
  const shown = cases.filter((c) => showClosed || isOpenCase(c));

  return (
    <div className="space-y-6 px-5 pb-6 pt-4">
      {notice && (
        <p
          className={`rounded-lg px-3 py-2 text-sm ${
            notice.ok
              ? "bg-emerald-50 text-emerald-700"
              : "bg-rose-50 text-rose-700"
          }`}
        >
          {notice.message}
        </p>
      )}

      <section>
        <div className="mb-2 flex items-center justify-between">
          <h3 className="text-sm font-bold">HR cases</h3>
          <label className="flex items-center gap-2 text-xs text-slate-500">
            <input
              type="checkbox"
              checked={showClosed}
              onChange={(e) => setShowClosed(e.target.checked)}
            />
            Show resolved and closed
          </label>
        </div>
        <table className="w-full text-left text-sm">
          <thead className="bg-slate-50 text-xs text-slate-500 dark:bg-slate-800/50">
            <tr>
              <th className="px-3 py-2">Case</th>
              <th className="px-3 py-2">Type</th>
              <th className="px-3 py-2">Severity</th>
              <th className="px-3 py-2">Opened</th>
              <th className="px-3 py-2">State</th>
              <th className="px-3 py-2 text-right">Action</th>
            </tr>
          </thead>
          <tbody>
            {shown.length === 0 && (
              <tr>
                <td
                  colSpan={6}
                  className="px-3 py-6 text-center text-slate-500"
                >
                  No HR case.
                </td>
              </tr>
            )}
            {shown.map((c) => {
              const overdue = isOverdueCase(c, now);
              const next = nextCaseStates(c.case_state);
              return (
                <Fragment key={c.case_id}>
                  <tr className="border-t border-slate-100 dark:border-slate-800">
                    <td className="px-3 py-2">
                      <div className="font-semibold">{c.title}</div>
                      <div className="font-mono text-xs text-slate-400">
                        {c.case_id.slice(0, 13)}
                      </div>
                    </td>
                    <td className="px-3 py-2">{humanizeCode(c.case_type)}</td>
                    <td className="px-3 py-2">
                      <Badge tone={SEVERITY_TONE[c.severity] ?? "neutral"}>
                        {humanizeCode(c.severity)}
                      </Badge>
                    </td>
                    <td className="px-3 py-2">
                      {formatDate(c.opened_at)}
                      {overdue && (
                        <div className="text-xs font-semibold text-rose-600">
                          Open {caseAgeDays(c, now)}d — target{" "}
                          {HR_CASE_TARGET_DAYS[c.severity]}d
                        </div>
                      )}
                    </td>
                    <td className="px-3 py-2">
                      <Badge tone={isOpenCase(c) ? "warning" : "success"}>
                        {humanizeCode(c.case_state)}
                      </Badge>
                    </td>
                    <td className="px-3 py-2 text-right">
                      {next.length > 0 && (
                        <button
                          type="button"
                          disabled={pending}
                          className="rounded-md border border-slate-300 px-2.5 py-1 text-xs font-semibold disabled:opacity-50 dark:border-slate-600"
                          onClick={() => {
                            setMoving(moving === c.case_id ? null : c.case_id);
                            setTarget(next[0]);
                            setReason("");
                          }}
                        >
                          {moving === c.case_id ? "Cancel" : "Move…"}
                        </button>
                      )}
                    </td>
                  </tr>
                  {moving === c.case_id && (
                    <tr>
                      <td
                        colSpan={6}
                        className="bg-slate-50 px-3 py-3 dark:bg-slate-800/40"
                      >
                        <div className="flex flex-wrap items-center gap-3">
                          <select
                            className={`${field} w-52`}
                            aria-label="Move to"
                            value={target}
                            onChange={(e) =>
                              setTarget(e.target.value as HrCaseState)
                            }
                          >
                            {next.map((s) => (
                              <option key={s} value={s}>
                                {humanizeCode(s)}
                              </option>
                            ))}
                          </select>
                          <input
                            className={`${field} min-w-60 flex-1`}
                            placeholder={
                              target && NEEDS_REASON.has(target)
                                ? "Reason (required)"
                                : "Reason (optional)"
                            }
                            value={reason}
                            onChange={(e) => setReason(e.target.value)}
                          />
                          <button
                            type="button"
                            disabled={pending || !target}
                            className="rounded-md bg-navy-700 px-3 py-2 text-xs font-semibold text-white disabled:opacity-50"
                            onClick={() =>
                              target &&
                              run(
                                () =>
                                  transitionCaseAction(
                                    c.case_id,
                                    target,
                                    c.row_version,
                                    reason,
                                  ),
                                () => setMoving(null),
                              )
                            }
                          >
                            Move case
                          </button>
                        </div>
                      </td>
                    </tr>
                  )}
                </Fragment>
              );
            })}
          </tbody>
        </table>
        <p className="mt-2 text-xs text-slate-500">
          &ldquo;Open longer than target&rdquo; is a console policy by severity,
          not a service SLA: cases carry no due date.
        </p>
      </section>

      <section>
        <h3 className="mb-2 text-sm font-bold">Open an HR case</h3>
        <form
          className="grid gap-3 md:grid-cols-2"
          onSubmit={(e) => {
            e.preventDefault();
            run(
              () =>
                openCaseAction({
                  caseType,
                  title,
                  description,
                  severity,
                  confidentiality,
                }),
              () => {
                setTitle("");
                setDescription("");
              },
            );
          }}
        >
          <select
            className={field}
            aria-label="Case type"
            value={caseType}
            onChange={(e) => setCaseType(e.target.value)}
          >
            {CASE_TYPES.map((t) => (
              <option key={t} value={t}>
                {humanizeCode(t)}
              </option>
            ))}
          </select>
          <input
            className={field}
            placeholder="Title"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
          />
          <select
            className={field}
            aria-label="Severity"
            value={severity}
            onChange={(e) => setSeverity(e.target.value)}
          >
            {["LOW", "MEDIUM", "HIGH", "CRITICAL"].map((s) => (
              <option key={s} value={s}>
                {humanizeCode(s)}
              </option>
            ))}
          </select>
          <select
            className={field}
            aria-label="Confidentiality"
            value={confidentiality}
            onChange={(e) => setConfidentiality(e.target.value)}
          >
            {["INTERNAL", "RESTRICTED", "PRIVILEGED"].map((s) => (
              <option key={s} value={s}>
                {humanizeCode(s)}
              </option>
            ))}
          </select>
          <textarea
            className={`${field} md:col-span-2`}
            rows={3}
            placeholder="Description (no worker personal data beyond what the case needs)"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
          />
          <button
            type="submit"
            disabled={pending}
            className="rounded-md bg-navy-700 px-3 py-2 text-sm font-semibold text-white disabled:opacity-50 md:col-span-2"
          >
            Open case
          </button>
        </form>
      </section>
    </div>
  );
}
