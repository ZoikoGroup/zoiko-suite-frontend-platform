"use client";

import { useEffect, useState, useTransition } from "react";
import type { FilingRequirement } from "@/lib/api/compliance";
import type { PayrollRun, RunFilings } from "@/lib/api/payroll";
import {
  defaultPeriodKey,
  filingGate,
  filingNextStep,
  filingStatusText,
} from "@/lib/payroll-filings";
import {
  loadFilingsAction,
  registerFilingAction,
  respondFilingAction,
  submitFilingAction,
  type RunActionState,
} from "@/app/admin/payroll/run-actions";

const field =
  "rounded-lg border border-slate-200 bg-transparent px-3 py-2 text-sm dark:border-slate-700";
const button =
  "rounded-lg border border-slate-300 px-3 py-2 text-xs font-semibold disabled:opacity-40 dark:border-slate-600";

type Loaded =
  | { key: string; ok: true; data: RunFilings }
  | { key: string; ok: false; message: string };

/**
 * Statutory filings for the selected run (spec F09, AT-18, AT-19). Filings live in
 * filing-tracker-svc and are linked to the run; the close gate stays shut until
 * each one is acknowledged by the authority. Which returns are due is entered by
 * the person, never inferred here.
 */
export function FilingsPanel({
  run,
  viewerId,
}: {
  run: PayrollRun | null;
  viewerId?: string;
}) {
  const [view, setView] = useState<Loaded | null>(null);
  const [tick, setTick] = useState(0);
  const [notice, setNotice] = useState<RunActionState | null>(null);
  const [pending, startTransition] = useTransition();
  const runId = run?.payroll_run_id ?? null;

  useEffect(() => {
    if (!runId) return;
    let live = true;
    void loadFilingsAction(runId).then((res) => {
      if (live) setView({ key: runId, ...res });
    });
    return () => {
      live = false;
    };
  }, [runId, tick]);

  if (!run || !runId)
    return (
      <p className="mt-4 text-sm text-slate-500">
        Open a run to see and record its statutory filings.
      </p>
    );
  if (!view || view.key !== runId)
    return <p className="mt-4 text-sm text-slate-500">Loading filings…</p>;

  const act = (fn: () => Promise<RunActionState>) =>
    startTransition(async () => {
      const res = await fn();
      setNotice(res);
      if (res.ok) setTick((t) => t + 1);
    });

  if (!view.ok) {
    const gate = filingGate(null, view.message);
    return (
      <section className="mt-6 space-y-2 text-sm">
        <h3 className="font-semibold">Statutory filings</h3>
        <p className="text-rose-700">{gate.note}</p>
      </section>
    );
  }

  const gate = filingGate(view.data);
  return (
    <section className="mt-6 space-y-4 text-sm">
      <div>
        <h3 className="font-semibold">Statutory filings for this run</h3>
        <p
          className={`text-xs ${
            gate.state === "passed"
              ? "text-emerald-700"
              : gate.state === "pending"
                ? "text-amber-700"
                : "text-rose-700"
          }`}
        >
          {gate.state === "passed"
            ? "Complete"
            : gate.state === "pending"
              ? "Awaiting"
              : "Blocked"}
          : {gate.note}
        </p>
      </div>

      {view.data.filings.length === 0 ? (
        <p className="text-slate-500">
          No filing is registered against this run.
        </p>
      ) : (
        <ul className="space-y-3">
          {view.data.filings.map((f) => (
            <FilingRow
              key={f.filing_id}
              f={f}
              viewerId={viewerId}
              pending={pending}
              act={act}
            />
          ))}
        </ul>
      )}

      <RegisterFiling key={runId} run={run} pending={pending} act={act} />

      {notice && (
        <p
          role="status"
          className={`text-xs ${notice.ok ? "text-emerald-700" : "text-rose-700"}`}
        >
          {notice.message}
        </p>
      )}
      <p className="text-xs text-slate-400">{view.data.note}</p>
    </section>
  );
}

function FilingRow({
  f,
  viewerId,
  pending,
  act,
}: {
  f: FilingRequirement;
  viewerId?: string;
  pending: boolean;
  act: (fn: () => Promise<RunActionState>) => void;
}) {
  const [text, setText] = useState("");
  const [evidence, setEvidence] = useState("");
  const step = filingNextStep(f, viewerId);

  return (
    <li className="rounded-lg border border-slate-200 p-3 dark:border-slate-700">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <span className="font-medium">
          {f.filing_type} to {f.filing_authority}
        </span>
        <span className="text-xs">{filingStatusText(f)}</span>
      </div>
      <p className="text-xs text-slate-500">
        {f.jurisdiction_id} · period {f.period_key} · due {f.due_date}
        {f.submission_reference ? ` · sent as ${f.submission_reference}` : ""}
        {f.submitted_by ? ` by ${f.submitted_by}` : ""}
        {f.submission_evidence_ref
          ? ` (evidence ${f.submission_evidence_ref})`
          : ""}
      </p>
      {f.status === "CONFIRMED" && (
        <p className="text-xs text-slate-500">
          Acknowledged as {f.confirmation_reference}
          {f.confirmed_by ? ` · recorded by ${f.confirmed_by}` : ""}
          {f.confirmation_evidence_ref
            ? ` · evidence ${f.confirmation_evidence_ref}`
            : ""}
        </p>
      )}
      {f.status === "REJECTED" && (
        <p className="text-xs text-rose-700">
          Rejected: {f.rejection_reason}
          {f.rejected_by ? ` · recorded by ${f.rejected_by}` : ""}
          {f.rejection_evidence_ref
            ? ` · evidence ${f.rejection_evidence_ref}`
            : ""}
        </p>
      )}

      {step.kind === "none" ? (
        <p className="mt-2 text-xs text-slate-400">{step.reason}</p>
      ) : (
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <input
            className={`${field} w-56`}
            aria-label={
              step.kind === "submit"
                ? "Submission reference"
                : "Acknowledgement reference or rejection reason"
            }
            placeholder={
              step.kind === "submit"
                ? "Submission reference"
                : "Acknowledgement ref / rejection reason"
            }
            value={text}
            onChange={(e) => setText(e.target.value)}
          />
          <input
            className={`${field} w-48`}
            aria-label="Evidence reference"
            placeholder="Evidence reference (optional)"
            value={evidence}
            onChange={(e) => setEvidence(e.target.value)}
          />
          {step.kind === "submit" ? (
            <button
              type="button"
              className={button}
              disabled={pending || !text.trim()}
              onClick={() =>
                act(() =>
                  submitFilingAction({
                    filingId: f.filing_id,
                    reference: text,
                    evidenceRef: evidence,
                  }),
                )
              }
            >
              {f.status === "REJECTED"
                ? "Record resubmission"
                : "Record as sent"}
            </button>
          ) : (
            <>
              <button
                type="button"
                className={button}
                disabled={pending || !text.trim()}
                onClick={() =>
                  act(() =>
                    respondFilingAction({
                      filingId: f.filing_id,
                      decision: "CONFIRM",
                      text,
                      evidenceRef: evidence,
                    }),
                  )
                }
              >
                Record acknowledgement
              </button>
              <button
                type="button"
                className={`${button} text-rose-700`}
                disabled={pending || !text.trim()}
                onClick={() =>
                  act(() =>
                    respondFilingAction({
                      filingId: f.filing_id,
                      decision: "REJECT",
                      text,
                      evidenceRef: evidence,
                    }),
                  )
                }
              >
                Record rejection
              </button>
            </>
          )}
        </div>
      )}
    </li>
  );
}

function RegisterFiling({
  run,
  pending,
  act,
}: {
  run: PayrollRun;
  pending: boolean;
  act: (fn: () => Promise<RunActionState>) => void;
}) {
  const [form, setForm] = useState({
    jurisdictionId: run.jurisdiction_code ?? "",
    filingAuthority: "",
    filingType: "",
    periodKey: defaultPeriodKey(run.payment_date),
    dueDate: "",
    notes: "",
  });
  const set =
    (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement>) =>
      setForm({ ...form, [k]: e.target.value });

  return (
    <details className="rounded-lg border border-dashed border-slate-300 p-3 dark:border-slate-600">
      <summary className="cursor-pointer text-xs font-semibold">
        Register a filing for this run
      </summary>
      <p className="mt-2 text-xs text-slate-500">
        Enter the return the authority expects. The console does not decide
        which returns are due.
      </p>
      <div className="mt-2 flex flex-wrap gap-2">
        <input
          className={`${field} w-24`}
          aria-label="Jurisdiction"
          placeholder="Jurisdiction"
          value={form.jurisdictionId}
          onChange={set("jurisdictionId")}
        />
        <input
          className={`${field} w-48`}
          aria-label="Filing authority"
          placeholder="Authority"
          value={form.filingAuthority}
          onChange={set("filingAuthority")}
        />
        <input
          className={`${field} w-48`}
          aria-label="Filing type"
          placeholder="Filing type"
          value={form.filingType}
          onChange={set("filingType")}
        />
        <input
          className={`${field} w-28`}
          aria-label="Period"
          placeholder="Period"
          value={form.periodKey}
          onChange={set("periodKey")}
        />
        <input
          className={`${field} w-40`}
          type="date"
          aria-label="Due date"
          value={form.dueDate}
          onChange={set("dueDate")}
        />
        <input
          className={`${field} w-64`}
          aria-label="Notes"
          placeholder="Notes (optional)"
          value={form.notes}
          onChange={set("notes")}
        />
        <button
          type="button"
          className={button}
          disabled={
            pending ||
            !form.filingAuthority.trim() ||
            !form.filingType.trim() ||
            !form.dueDate
          }
          onClick={() =>
            act(() =>
              registerFilingAction({ runId: run.payroll_run_id, ...form }),
            )
          }
        >
          Register filing
        </button>
      </div>
    </details>
  );
}
