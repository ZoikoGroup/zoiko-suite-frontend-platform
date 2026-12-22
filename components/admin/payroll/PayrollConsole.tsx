"use client";

import { useDeferredValue, useEffect, useMemo, useState, useTransition } from "react";
import { Clock, Layers, ShieldAlert, Users } from "lucide-react";
import { Badge, Card, CardContent, StatCard } from "@/components/ui";
import type {
  RunApprovals,
  RunFilings,
  BenefitPlan,
  CompensationStructure,
  PayrollException,
  PayrollRun,
  PaySlip,
  PaymentInstruction,
  PaymentReadiness,
  ReleaseBlockers,
  TaxProfile,
} from "@/lib/api/payroll";
import {
  calculateRunAction,
  assignExceptionAction,
  decideExceptionAction,
  finalizeRunAction,
  decideRunApprovalAction,
  loadApprovalsAction,
  loadAuditAction,
  loadRunDetailAction,
  type AuditView,
  startRunAction,
  type RunActionState,
} from "@/app/admin/payroll/run-actions";
import {
  RUN_STATUS_LABEL,
  canCalculate,
  canFinalize,
  exceptionsForRun,
  isOpenException,
  isOverdueException,
  matchesRunSearch,
  periodLabel,
  periodsOf,
  runsInPeriod,
} from "@/lib/payroll-console";
import {
  assignReconExceptionAction,
  certifyReconciliationAction,
  runReconciliationAction,
  waiveReconExceptionAction,
} from "@/app/admin/payroll/recon-actions";
import {
  certifiableRun,
  isOpenReconException,
  latestReconRun,
  reconState,
} from "@/lib/payroll-recon";
import {
  settlementLabel,
  summarizeSettlement,
  type SettlementMap,
} from "@/lib/payroll-settlement";
import {
  approveInstructionsAction,
  createInstructionsAction,
  promoteRunAction,
  submitInstructionsAction,
  validateInstructionsAction,
} from "@/app/admin/payroll/payment-actions";
import {
  BACKEND_GAPS,
  toleranceNote,
  type ReconView,
  STATE_TEXT,
  cycleStages,
  gateChecks,
  openBlockersFor,
  releaseDecision,
  releasePill,
  specKpis,
  validationPill,
  type GateState,
} from "@/lib/payroll-spec";
import {
  EmployeePayPanel,
  type PayEmployee,
} from "@/components/admin/payroll/EmployeePayPanel";
import { formatDate, formatDateTime } from "@/lib/format";
import { humanizeCode } from "@/lib/humanize";
import { FilingsPanel } from "./FilingsPanel";
import { TranslationPanel } from "./TranslationPanel";
import { EngineBoundaryPanel } from "./EngineBoundaryPanel";

type Tab =
  | "runs"
  | "exceptions"
  | "approvals"
  | "filings"
  | "audit"
  | "payments"
  | "reconciliation"
  | "compensation"
  | "benefits"
  | "tax";
type Read<T> = { ok: true; data: T } | { ok: false; message: string };

const PAGE_SIZE = 8;
const field =
  "rounded-lg border border-slate-200 bg-transparent px-3 py-2 text-sm dark:border-slate-700";
const GATE_TONE: Record<
  GateState,
  "success" | "danger" | "warning" | "neutral"
> = {
  passed: "success",
  blocked: "danger",
  pending: "warning",
  not_started: "neutral",
  unavailable: "neutral",
};
const GATE_MARK: Record<GateState, string> = {
  passed: "✓",
  blocked: "✕",
  pending: "…",
  not_started: "–",
  unavailable: "?",
};
const SEVERITY_TONE = {
  BLOCKER: "danger",
  CRITICAL: "danger",
  WARNING: "warning",
  INFO: "info",
} as const;

const num = (v: number) =>
  v.toLocaleString("en-GB", { maximumFractionDigits: 2 });

function Unavailable({ what }: { what: string }) {
  return (
    <p className="px-5 py-6 text-sm text-slate-500">
      {what} could not be read from its service, so nothing is shown rather than
      a guess.
    </p>
  );
}

/**
 * Signatures on the selected run's calculation snapshot. Who may sign, for how much and
 * under which delegation is decided by the service (authority limits in authorization-svc);
 * the person who created or calculated the run cannot sign. Nothing here decides it.
 */
function ApprovalPanel({ runId }: { runId: string | null }) {
  const [view, setView] = useState<{
    key: string | null;
    data: { ok: true; data: RunApprovals } | { ok: false; message: string };
  } | null>(null);
  const [reason, setReason] = useState("");
  const [notice, setNotice] = useState<RunActionState | null>(null);
  const [pending, startTransition] = useTransition();
  const [tick, setTick] = useState(0);

  useEffect(() => {
    if (!runId) return;
    let live = true;
    void loadApprovalsAction(runId).then((data) => {
      if (live) setView({ key: runId, data });
    });
    return () => {
      live = false;
    };
  }, [runId, tick]);

  if (!runId)
    return (
      <p className="mt-4 text-sm text-slate-500">
        Open a calculated run to see and record its signatures.
      </p>
    );
  if (!view || view.key !== runId)
    return <p className="mt-4 text-sm text-slate-500">Loading signatures…</p>;
  if (!view.data.ok)
    return (
      <p className="mt-4 text-sm text-rose-700">
        Signatures unavailable: {view.data.message}
      </p>
    );
  const a = view.data.data;
  const current = a.receipts.filter(
    (x) =>
      x.calculation_version === a.calculation_version &&
      x.calculation_hash === a.calculation_hash,
  );
  const older = a.receipts.length - current.length;
  const canSign = a.run_status === "CALCULATED" && !!a.calculation_hash;
  const decide = (decision: "APPROVE" | "REJECT") =>
    startTransition(async () => {
      const res = await decideRunApprovalAction(
        runId,
        decision,
        a.calculation_hash ?? "",
        reason,
      );
      setNotice(res);
      if (res.ok) {
        setReason("");
        setTick((t) => t + 1);
      }
    });

  return (
    <section className="mt-6 space-y-3 text-sm">
      <h3 className="font-semibold">Signatures on this calculation</h3>
      <p className="text-xs text-slate-500">
        Snapshot version {a.calculation_version || "—"} · hash{" "}
        <code>
          {a.calculation_hash
            ? a.calculation_hash.slice(0, 16) + "…"
            : "none yet"}
        </code>{" "}
        · {a.approvals_collected} of {a.required_approvals} required signatures
        {a.rejected ? " · REJECTED: recalculate before approval" : ""}
        {a.complete ? " · complete: the run can be finalized" : ""}
      </p>
      {current.length === 0 ? (
        <p className="text-slate-500">No signature on this snapshot yet.</p>
      ) : (
        <table className="w-full text-left text-xs">
          <thead>
            <tr>
              <th>Signer</th>
              <th>Decision</th>
              <th>Amount checked</th>
              <th>Authorization</th>
              <th>When</th>
              <th>Reason</th>
            </tr>
          </thead>
          <tbody>
            {current.map((x) => (
              <tr key={x.receipt_id}>
                <td>{x.approver_id}</td>
                <td>{x.decision === "APPROVE" ? "Approved" : "Rejected"}</td>
                <td>
                  {x.amount} {x.currency} (
                  {x.amount_basis.replaceAll("_", " ").toLowerCase()})
                </td>
                <td>{x.decision_basis}</td>
                <td>{x.decided_at}</td>
                <td>{x.reason}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {older > 0 && (
        <p className="text-xs text-slate-400">
          {older} signature(s) on an earlier calculation are kept on record and
          no longer count.
        </p>
      )}
      {canSign ? (
        <div className="flex flex-wrap items-center gap-2">
          <input
            className={`${field} w-80`}
            placeholder="Reason (required)"
            aria-label="Approval reason"
            value={reason}
            onChange={(e) => setReason(e.target.value)}
          />
          <button
            type="button"
            disabled={pending || !reason.trim()}
            onClick={() => decide("APPROVE")}
            className="rounded-lg bg-emerald-600 px-3 py-2 text-xs font-semibold text-white disabled:opacity-40"
          >
            Approve snapshot
          </button>
          <button
            type="button"
            disabled={pending || !reason.trim()}
            onClick={() => decide("REJECT")}
            className="rounded-lg border border-rose-300 px-3 py-2 text-xs font-semibold text-rose-700 disabled:opacity-40"
          >
            Reject
          </button>
        </div>
      ) : (
        <p className="text-xs text-slate-500">
          Signatures are taken only while the run is calculated and not
          finalized.
        </p>
      )}
      {notice && (
        <p
          role="status"
          className={`text-xs ${notice.ok ? "text-emerald-700" : "text-rose-700"}`}
        >
          {notice.message}
        </p>
      )}
      <p className="text-xs text-slate-400">{a.note}</p>
    </section>
  );
}

/** Recorded events for the selected run, and which countries have a rule manifest in force. */
function AuditPanel({ runId }: { runId: string | null }) {
  const [view, setView] = useState<{
    key: string | null;
    data: AuditView;
  } | null>(null);
  useEffect(() => {
    let live = true;
    void loadAuditAction(runId).then((data) => {
      if (live) setView({ key: runId, data });
    });
    return () => {
      live = false;
    };
  }, [runId]);

  if (!view || view.key !== runId)
    return <p className="px-5 py-8 text-sm text-slate-500">Loading…</p>;
  const d = view.data;
  if (!d.ok) return <Unavailable what="Audit trail and coverage" />;
  return (
    <div className="space-y-6 p-4 text-sm">
      {d.note && <p className="text-rose-700">{d.note}</p>}
      <section>
        <h3 className="mb-2 font-semibold">Run audit trail</h3>
        {!runId ? (
          <p className="text-slate-500">
            Select a run to see what was recorded for it.
          </p>
        ) : !d.audit ? (
          <p className="text-slate-500">The audit trail could not be read.</p>
        ) : d.audit.entries.length === 0 ? (
          <p className="text-slate-500">
            Nothing is recorded for this run yet.
          </p>
        ) : (
          <table className="w-full text-left text-xs">
            <thead>
              <tr>
                <th>#</th>
                <th>Event</th>
                <th>Recorded</th>
                <th>Actor</th>
                <th>On event bus</th>
              </tr>
            </thead>
            <tbody>
              {d.audit.entries.map((e) => (
                <tr key={e.sequence}>
                  <td>{e.sequence}</td>
                  <td>{e.event_type}</td>
                  <td>{e.recorded_at}</td>
                  <td>{e.actor_id || "—"}</td>
                  <td>{e.published ? "Published" : "Not yet published"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        {d.audit && (
          <p className="mt-2 text-xs text-slate-400">
            {d.audit.truncated ? "Showing the first entries only. " : ""}
            {d.audit.note}
          </p>
        )}
      </section>
      <section>
        <h3 className="mb-2 font-semibold">Country coverage</h3>
        {!d.coverage ? (
          <p className="text-slate-500">Coverage could not be read.</p>
        ) : d.coverage.entries.length === 0 ? (
          <p className="text-slate-500">
            No jurisdiction has a rule manifest or a run yet.
          </p>
        ) : (
          <table className="w-full text-left text-xs">
            <thead>
              <tr>
                <th>Jurisdiction</th>
                <th>Rule manifest</th>
                <th>Manifests (in force / total)</th>
                <th>Runs</th>
              </tr>
            </thead>
            <tbody>
              {d.coverage.entries.map((c) => (
                <tr key={c.jurisdiction_id}>
                  <td>{c.jurisdiction_id}</td>
                  <td>
                    {c.covered ? "In force" : "Not in force"} — {c.status}
                  </td>
                  <td>
                    {c.effective_manifests} / {c.manifest_count}
                  </td>
                  <td>{c.run_count}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        {d.coverage && (
          <p className="mt-2 text-xs text-slate-400">{d.coverage.note}</p>
        )}
      </section>
    </div>
  );
}

/**
 * The payment steps for a run. Each acts on every instruction in the matching
 * state; the services refuse the ones that fail (a payee with no active
 * account, the approver being the preparer, a changed fingerprint) and the
 * banner lists why. Nothing here marks a payment as paid.
 */
/**
 * Reconciliation for the selected run: run it, certify a matched run (a second
 * person, enforced by the service) and assign or waive each exception. A waiver
 * needs a reason and evidence and stays on the record.
 */
function ReconciliationPanel({
  run,
  loaded,
  promoted,
  recon,
  busy,
  onAct,
}: {
  run: PayrollRun | null;
  loaded: boolean;
  promoted: boolean;
  recon: ReconView | null;
  busy: boolean;
  onAct: (fn: (runId: string) => Promise<RunActionState>) => void;
}) {
  const [open, setOpen] = useState<string | null>(null);
  const [text, setText] = useState({ owner: "", reason: "", evidence: "" });
  const btn =
    "rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold disabled:opacity-50 dark:border-slate-600";
  if (!run)
    return (
      <p className="px-5 py-8 text-sm text-slate-500">
        Select a run in the register to see its reconciliation.
      </p>
    );
  if (!loaded)
    return (
      <p className="px-5 py-8 text-sm text-slate-500">
        Loading reconciliation…
      </p>
    );
  if (!promoted)
    return (
      <p className="px-5 py-8 text-sm text-slate-500">
        Promote the run for payment first; reconciliation compares its payroll
        result with accounting, liabilities, payments and Banking.
      </p>
    );
  if (!recon)
    return (
      <p className="px-5 py-8 text-sm text-slate-500">
        Reconciliation could not be read for this run. Nothing is assumed.
      </p>
    );
  const state = reconState(recon.runs, recon.exceptions);
  const latest = latestReconRun(recon.runs);
  const certifiable = certifiableRun(recon.runs);
  const live = recon.exceptions.filter(isOpenReconException);
  const label =
    state.kind === "certified"
      ? "Certified"
      : state.kind === "awaiting_certification"
        ? "Awaiting certification"
        : state.kind === "break"
          ? "Break"
          : "Not run";
  const gate: GateState =
    state.kind === "certified"
      ? "passed"
      : state.kind === "break"
        ? "blocked"
        : state.kind === "awaiting_certification"
          ? "pending"
          : "not_started";
  return (
    <div className="space-y-4 px-5 py-4 text-sm">
      <div className="flex flex-wrap items-center gap-2">
        <GatePill state={gate} label={label} />
        <button
          type="button"
          className={btn}
          disabled={busy}
          onClick={() =>
            onAct((id) => runReconciliationAction(id, latest !== null))
          }
        >
          {latest ? "Re-perform reconciliation" : "Run reconciliation"}
        </button>
        <button
          type="button"
          className={btn}
          disabled={busy || !certifiable}
          onClick={() => {
            if (
              window.confirm(
                "Certify this reconciliation? You cannot certify a run you executed.",
              )
            )
              onAct(certifyReconciliationAction);
          }}
        >
          Certify
        </button>
      </div>
      {latest && (
        <p className="text-xs text-slate-500">
          Latest run {formatDateTime(latest.executed_at)}: {latest.outcome},{" "}
          {latest.exception_count} exception(s)
          {latest.certified_at
            ? `, certified ${formatDateTime(latest.certified_at)}`
            : ", not certified"}
          .
        </p>
      )}
      {latest && latest.assertions.length > 0 && (
        <ul className="grid gap-1 text-xs md:grid-cols-2">
          {latest.assertions.map((a) => (
            <li key={a.name} className="flex justify-between gap-2">
              <span>
                {humanizeCode(a.name)}
                {toleranceNote(a)}
              </span>
              <GatePill
                state={a.matched ? "passed" : "blocked"}
                label={a.matched ? "Matched" : "Differs"}
              />
            </li>
          ))}
        </ul>
      )}
      <section>
        <h4 className="mb-1 text-xs font-bold uppercase text-slate-500">
          Open exceptions ({live.length})
        </h4>
        {live.length === 0 ? (
          <p className="text-xs text-slate-500">None open.</p>
        ) : (
          <ul className="space-y-2">
            {live.map((e) => (
              <li
                key={e.exception_id}
                className="rounded-lg border border-slate-100 p-2 text-xs dark:border-slate-800"
              >
                <div className="flex justify-between gap-2">
                  <span className="font-medium">{humanizeCode(e.code)}</span>
                  <span className="text-slate-500">
                    {e.state.toLowerCase()}
                    {e.owner ? ` · ${e.owner}` : ""}
                  </span>
                </div>
                <p className="text-slate-500">
                  {e.detail}
                  {e.amount ? ` (${e.amount})` : ""}
                </p>
                {open === e.exception_id ? (
                  <div className="mt-2 space-y-1.5">
                    <input
                      className={`${field} w-full`}
                      placeholder="Owner (principal id)"
                      aria-label="Owner"
                      value={text.owner}
                      onChange={(ev) =>
                        setText({ ...text, owner: ev.target.value })
                      }
                    />
                    <input
                      className={`${field} w-full`}
                      placeholder="Waiver reason"
                      aria-label="Waiver reason"
                      value={text.reason}
                      onChange={(ev) =>
                        setText({ ...text, reason: ev.target.value })
                      }
                    />
                    <input
                      className={`${field} w-full`}
                      placeholder="Waiver evidence reference"
                      aria-label="Waiver evidence reference"
                      value={text.evidence}
                      onChange={(ev) =>
                        setText({ ...text, evidence: ev.target.value })
                      }
                    />
                    <div className="flex gap-2">
                      <button
                        type="button"
                        className={btn}
                        disabled={busy}
                        onClick={() => {
                          onAct(() =>
                            assignReconExceptionAction(
                              e.exception_id,
                              text.owner,
                            ),
                          );
                          setOpen(null);
                        }}
                      >
                        Assign
                      </button>
                      <button
                        type="button"
                        className={btn}
                        disabled={busy}
                        onClick={() => {
                          onAct(() =>
                            waiveReconExceptionAction(
                              e.exception_id,
                              text.reason,
                              text.evidence,
                            ),
                          );
                          setOpen(null);
                        }}
                      >
                        Waive
                      </button>
                      <button
                        type="button"
                        className="px-2 text-slate-500"
                        onClick={() => setOpen(null)}
                      >
                        Cancel
                      </button>
                    </div>
                  </div>
                ) : (
                  <button
                    type="button"
                    className="mt-1 font-semibold text-blue-700"
                    onClick={() => {
                      setOpen(e.exception_id);
                      setText({
                        owner: e.owner ?? "",
                        reason: "",
                        evidence: "",
                      });
                    }}
                  >
                    Assign or waive
                  </button>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

function PaymentActions({
  run,
  promoted,
  instructions,
  busy,
  onAct,
}: {
  run: PayrollRun;
  promoted: boolean;
  instructions: PaymentInstruction[];
  busy: boolean;
  onAct: (fn: (runId: string) => Promise<RunActionState>) => void;
}) {
  const n = (state: string) =>
    instructions.filter((i) => i.state === state).length;
  const btn =
    "rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold disabled:opacity-50 dark:border-slate-600";
  const confirmed = (msg: string, go: () => void) => {
    if (window.confirm(msg)) go();
  };
  if (!promoted) {
    return (
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          className={btn}
          disabled={busy || run.status !== "COMPLETED"}
          onClick={() => onAct(promoteRunAction)}
        >
          Promote for payment
        </button>
        {run.status !== "COMPLETED" && (
          <span className="text-xs text-slate-500">
            Finalize the run first.
          </span>
        )}
      </div>
    );
  }
  return (
    <div className="flex flex-wrap items-center gap-2">
      <button
        type="button"
        className={btn}
        disabled={busy}
        onClick={() => onAct(createInstructionsAction)}
      >
        Create instructions
      </button>
      <button
        type="button"
        className={btn}
        disabled={busy || n("DRAFT") === 0}
        onClick={() => onAct(validateInstructionsAction)}
      >
        Validate ({n("DRAFT")})
      </button>
      <button
        type="button"
        className={btn}
        disabled={busy || n("VALIDATED") === 0}
        onClick={() =>
          confirmed(
            `Approve ${n("VALIDATED")} payment(s)? You approve the exact amount and payee shown; you cannot approve payments you prepared.`,
            () => onAct(approveInstructionsAction),
          )
        }
      >
        Approve ({n("VALIDATED")})
      </button>
      <button
        type="button"
        className={btn}
        disabled={busy || n("APPROVED") === 0}
        onClick={() =>
          confirmed(
            `Hand ${n("APPROVED")} approved payment(s) to Banking? This starts real payments.`,
            () => onAct(submitInstructionsAction),
          )
        }
      >
        Submit to Banking ({n("APPROVED")})
      </button>
    </div>
  );
}

/**
 * Payments for the selected run, from payment-readiness. Counts only: nothing
 * here is settlement, and amounts are per currency, never added across them.
 */
function PaymentsPanel({
  run,
  loaded,
  readiness,
  instructions,
  settlement,
  busy,
  onAct,
}: {
  run: PayrollRun | null;
  loaded: boolean;
  readiness: PaymentReadiness | null;
  instructions: PaymentInstruction[] | null;
  settlement: SettlementMap | null;
  busy: boolean;
  onAct: (fn: (runId: string) => Promise<RunActionState>) => void;
}) {
  if (!run) {
    return (
      <p className="px-5 py-8 text-sm text-slate-500">
        Select a run in the register to see its payment readiness.
      </p>
    );
  }
  if (!loaded) {
    return (
      <p className="px-5 py-8 text-sm text-slate-500">Loading payments…</p>
    );
  }
  if (!readiness) {
    return (
      <p className="px-5 py-8 text-sm text-slate-500">
        Payment readiness could not be read for this run. Nothing is assumed.
      </p>
    );
  }
  const i = readiness.instructions;
  const gate = readiness.close_gate;
  return (
    <div className="space-y-4 px-5 py-4 text-sm">
      <p className="text-xs text-slate-500">{readiness.note}</p>
      <PaymentActions
        run={run}
        promoted={readiness.promoted}
        instructions={instructions ?? []}
        busy={busy}
        onAct={onAct}
      />
      {instructions && instructions.length > 0 && (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="text-slate-500">
              <tr>
                <th className="py-1">Worker</th>
                <th className="text-right">Amount</th>
                <th>State</th>
                <th>Approvals</th>
                <th>Banking status</th>
                <th>Settlement</th>
              </tr>
            </thead>
            <tbody>
              {instructions.map((i) => (
                <tr
                  key={i.instruction_id}
                  className="border-t border-slate-100 dark:border-slate-800"
                >
                  <td className="py-1.5">
                    {(i.worker_id ?? "").slice(0, 8) || "—"}
                  </td>
                  <td className="text-right font-semibold">
                    {i.currency} {i.amount}
                  </td>
                  <td>{i.state.replaceAll("_", " ").toLowerCase()}</td>
                  <td>
                    {i.signatures_collected}/{i.required_signatures}
                  </td>
                  <td>
                    {i.banking_status ?? "—"}
                    {i.banking_error ? ` (${i.banking_error})` : ""}
                  </td>
                  <td>{settlementLabel(settlement?.[i.instruction_id])}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {!readiness.promoted || !i ? (
        <p>
          Run {run.pay_period_code} has not been promoted to a payroll result,
          so there are no payment instructions.
        </p>
      ) : (
        <>
          <dl className="grid grid-cols-2 gap-x-4 gap-y-1.5 text-xs md:grid-cols-4">
            <dt className="text-slate-500">Instructions</dt>
            <dd>
              {i.total}
              {i.truncated ? "+" : ""}
            </dd>
            <dt className="text-slate-500">Approvals missing</dt>
            <dd>{i.approvals_missing}</dd>
          </dl>
          <div className="grid gap-4 md:grid-cols-2">
            <section>
              <h4 className="mb-1 text-xs font-bold uppercase text-slate-500">
                By state
              </h4>
              <ul className="space-y-1 text-xs">
                {Object.entries(i.by_state).map(([k, n]) => (
                  <li key={k} className="flex justify-between">
                    <span>{k.replaceAll("_", " ").toLowerCase()}</span>
                    <span className="font-semibold">{n}</span>
                  </li>
                ))}
              </ul>
            </section>
            <section>
              <h4 className="mb-1 text-xs font-bold uppercase text-slate-500">
                Amount by currency
              </h4>
              <ul className="space-y-1 text-xs">
                {i.by_currency.map((c) => (
                  <li key={c.currency} className="flex justify-between">
                    <span>
                      {c.currency} ({c.instruction_count})
                    </span>
                    <span className="font-semibold">{c.amount}</span>
                  </li>
                ))}
              </ul>
            </section>
          </div>
          {Object.keys(i.banking_by_status).length > 0 && (
            <p className="text-xs text-slate-500">
              Banking status recorded:{" "}
              {Object.entries(i.banking_by_status)
                .map(([k, n]) => `${k} ${n}`)
                .join(", ")}
              . A handoff is not settlement.
            </p>
          )}
        </>
      )}
      <section>
        <h4 className="mb-1 text-xs font-bold uppercase text-slate-500">
          Close gate
        </h4>
        {gate ? (
          <>
            <GatePill
              state={gate.open ? "passed" : "blocked"}
              label={gate.open ? "Open" : "Closed"}
            />
            <ul className="mt-2 space-y-1 text-xs">
              {gate.blockers.map((b, idx) => (
                <li key={`${b.code}-${idx}`}>
                  <span className="font-semibold">{b.code}</span>: {b.detail}
                </li>
              ))}
            </ul>
          </>
        ) : (
          <p className="text-xs text-slate-500">
            {readiness.close_gate_note ?? "Not available."}
          </p>
        )}
      </section>
    </div>
  );
}

/** A status that always carries a text label and a mark, never colour alone. */
function GatePill({ state, label }: { state: GateState; label?: string }) {
  return (
    <Badge tone={GATE_TONE[state]}>
      <span aria-hidden="true">{GATE_MARK[state]} </span>
      {label ?? STATE_TEXT[state]}
    </Badge>
  );
}

/**
 * Payroll Console per company spec ZS-PP-PAY-021-R: scope bar, four status
 * cards, cycle readiness with release conditions, run register and run details
 * with gate checks. Everything shown comes from payroll-run-svc and
 * payroll-exceptions-svc; stages the services cannot answer say so.
 */
export function PayrollConsole({
  runs,
  exceptions,
  structures,
  plans,
  taxProfiles,
  employees,
  asOf,
  viewerId,
}: {
  runs: Read<PayrollRun[]>;
  /** The signed-in principal, so a filing they sent is not offered back to them to acknowledge. */
  viewerId?: string;
  exceptions: Read<PayrollException[]>;
  structures: Read<CompensationStructure[]>;
  plans: Read<BenefitPlan[]>;
  taxProfiles: Read<TaxProfile[]>;
  employees: PayEmployee[];
  asOf: string;
}) {
  const runList = runs.ok ? runs.data : null;
  const allRuns = useMemo(() => runList ?? [], [runList]);
  const excList = exceptions.ok ? exceptions.data : null;
  const allExceptions = useMemo(() => excList ?? [], [excList]);
  const periods = useMemo(() => periodsOf(allRuns), [allRuns]);
  const entities = useMemo(
    () => [...new Set(allRuns.map((r) => r.legal_entity_id))],
    [allRuns],
  );

  const [tab, setTab] = useState<Tab>("runs");
  const [period, setPeriod] = useState<string>(periods[0] ?? "all");
  const [entity, setEntity] = useState("");
  const [search, setSearch] = useState("");
  // Filter on a deferred copy: the box updates on every key, the list
  // re-filters when React has time, so typing never stutters on a long list.
  const deferredSearch = useDeferredValue(search);
  const [status, setStatus] = useState("");
  const [page, setPage] = useState(0);
  const [selected, setSelected] = useState<string | null>(null);

  const [pending, startTransition] = useTransition();
  const [notice, setNotice] = useState<RunActionState | null>(null);
  const act = (fn: () => Promise<RunActionState>, after?: () => void) =>
    startTransition(async () => {
      const r = await fn();
      setNotice(r);
      if (r.ok) after?.();
    });

  /** A payment action; the run is re-read afterwards even if some items failed. */
  const payAct = (fn: (runId: string) => Promise<RunActionState>) => {
    const target = allRuns.find((r) => r.payroll_run_id === selected);
    if (!target) return;
    startTransition(async () => {
      setNotice(await fn(target.payroll_run_id));
      const d = await loadRunDetailAction(target.payroll_run_id);
      setDetail(
        d.ok
          ? {
              runId: target.payroll_run_id,
              slips: d.slips,
              blockers: d.blockers,
              readiness: d.readiness,
              instructions: d.instructions,
              settlement: d.settlement,
              recon: d.recon,
              filings: d.filings,
              filingsError: d.filingsError,
              note: d.note,
            }
          : null,
      );
    });
  };

  const [showStart, setShowStart] = useState(false);
  const [start, setStart] = useState({
    periodStart: "",
    periodEnd: "",
    payDate: "",
    shadow: false,
    jurisdiction: "",
    currency: "",
    packVersion: "",
    packEffective: "",
    payerAccount: "",
  });
  const [detail, setDetail] = useState<{
    runId: string;
    slips: PaySlip[] | null;
    blockers: ReleaseBlockers | null;
    readiness: PaymentReadiness | null;
    instructions: PaymentInstruction[] | null;
    settlement: SettlementMap | null;
    recon: ReconView | null;
    filings: RunFilings | null;
    filingsError?: string;
    note?: string;
  } | null>(null);
  const [finalizeNote, setFinalizeNote] = useState("");
  const [deciding, setDeciding] = useState<string | null>(null);
  const [notes, setNotes] = useState("");
  const [evidence, setEvidence] = useState("");
  const [assigning, setAssigning] = useState<string | null>(null);
  const [assignee, setAssignee] = useState("");
  const [dueDate, setDueDate] = useState("");
  // Read once per render so every row compares against the same instant.
  const now = new Date();

  const inScope = runsInPeriod(allRuns, period).filter(
    (r) => !entity || r.legal_entity_id === entity,
  );
  const kpis = specKpis(inScope, allExceptions);
  const filtered = inScope.filter(
    (r) =>
      matchesRunSearch(r, deferredSearch) &&
      (!status ||
        validationPill(r, openBlockersFor(r.payroll_run_id, allExceptions))
          .state === status),
  );
  const pages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const visible = filtered.slice(
    page * PAGE_SIZE,
    page * PAGE_SIZE + PAGE_SIZE,
  );
  const run = allRuns.find((r) => r.payroll_run_id === selected) ?? null;
  const runBlockers = run
    ? detail?.runId === run.payroll_run_id && detail.blockers
      ? detail.blockers.blocker_count
      : openBlockersFor(run.payroll_run_id, allExceptions)
    : 0;
  const readiness =
    run && detail?.runId === run.payroll_run_id ? detail.readiness : null;
  const recon =
    run && detail?.runId === run.payroll_run_id ? detail.recon : null;
  const settlement =
    run && detail?.runId === run.payroll_run_id && detail.instructions
      ? summarizeSettlement(detail.instructions, detail.settlement)
      : null;
  const stages = run
    ? cycleStages(run, runBlockers, readiness, recon, settlement)
    : [];
  const checks = run
    ? gateChecks(
        run,
        detail?.runId === run.payroll_run_id ? detail.blockers : null,
        runBlockers,
        readiness,
        recon,
        settlement,
        detail?.runId === run.payroll_run_id
          ? { view: detail.filings, error: detail.filingsError }
          : null,
      )
    : [];
  const release = run ? releaseDecision(run, checks) : null;
  const runExceptions = run
    ? exceptionsForRun(allExceptions, run.payroll_run_id)
    : [];
  const awaiting = inScope.filter(
    (r) => r.status === "CALCULATED" && !r.is_shadow_run,
  );

  function open(r: PayrollRun) {
    setSelected(r.payroll_run_id);
    setDetail(null);
    setFinalizeNote("");
    startTransition(async () => {
      const d = await loadRunDetailAction(r.payroll_run_id);
      setDetail(
        d.ok
          ? {
              runId: r.payroll_run_id,
              slips: d.slips,
              blockers: d.blockers,
              readiness: d.readiness,
              instructions: d.instructions,
              settlement: d.settlement,
              recon: d.recon,
              filings: d.filings,
              filingsError: d.filingsError,
              note: d.note,
            }
          : {
              runId: r.payroll_run_id,
              slips: null,
              blockers: null,
              readiness: null,
              instructions: null,
              settlement: null,
              recon: null,
              filings: null,
              filingsError: d.message,
              note: d.message,
            },
      );
    });
  }

  const tabBtn = (id: Tab, label: string, count?: number) => (
    <button
      type="button"
      onClick={() => setTab(id)}
      aria-pressed={tab === id}
      className={`border-b-2 px-3 py-2 text-sm font-semibold ${
        tab === id
          ? "border-blue-600 text-blue-700 dark:text-white"
          : "border-transparent text-slate-500"
      }`}
    >
      {label}
      {count != null && (
        <span className="ml-1.5 text-xs text-slate-400">{count}</span>
      )}
    </button>
  );

  const registerTable = (rows: PayrollRun[]) =>
    rows.length === 0 ? (
      <p className="py-6 text-sm text-slate-500">
        No payroll run in this scope. Use “Run payroll” to start one.
      </p>
    ) : (
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="text-left text-xs text-slate-500">
            <tr>
              <th className="py-2">Run / entity</th>
              <th>Jurisdiction</th>
              <th>Pay period</th>
              <th className="text-right">Net</th>
              <th>Validation</th>
              <th>Release</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => {
              const nb = openBlockersFor(r.payroll_run_id, allExceptions);
              const v = validationPill(r, nb);
              const rel = releasePill(r, nb);
              return (
                <tr
                  key={r.payroll_run_id}
                  className={`border-t border-slate-100 hover:bg-slate-50 dark:border-slate-800 dark:hover:bg-slate-800/40 ${
                    selected === r.payroll_run_id
                      ? "bg-blue-50/60 dark:bg-slate-800/60"
                      : ""
                  }`}
                >
                  <td className="py-2.5">
                    <button
                      type="button"
                      onClick={() => open(r)}
                      className="text-left font-semibold text-blue-700 hover:underline dark:text-blue-300"
                    >
                      {r.pay_period_code}
                      {r.is_shadow_run ? " (shadow)" : ""}
                    </button>
                    <div className="text-xs text-slate-400">
                      Entity {r.legal_entity_id.slice(0, 8)}
                    </div>
                  </td>
                  {r.jurisdiction_code ? (
                    <td className="text-xs">{r.jurisdiction_code}</td>
                  ) : (
                    <td
                      className="text-xs text-slate-400"
                      title="No jurisdiction was recorded when this run was created."
                    >
                      not on record
                    </td>
                  )}
                  <td className="text-xs text-slate-500">
                    {formatDate(r.period_start_date)} –{" "}
                    {formatDate(r.period_end_date)}
                  </td>
                  <td
                    className="text-right font-semibold"
                    title={
                      r.payment_currency
                        ? undefined
                        : "No payment currency was recorded on this run."
                    }
                  >
                    {r.payment_currency ? `${r.payment_currency} ` : ""}
                    {num(r.total_net_pay)}
                  </td>
                  <td>
                    <GatePill state={v.state} label={v.label} />
                  </td>
                  <td>
                    <GatePill state={rel.state} label={rel.label} />
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    );

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3 text-sm text-slate-600">
          <label className="flex items-center gap-2">
            Period
            <select
              className={field}
              value={period}
              onChange={(e) => {
                setPeriod(e.target.value);
                setPage(0);
              }}
            >
              <option value="all">All periods</option>
              {periods.map((p) => (
                <option key={p} value={p}>
                  {periodLabel(p)}
                </option>
              ))}
            </select>
          </label>
          <label className="flex items-center gap-2">
            Entity
            <select
              className={field}
              value={entity}
              onChange={(e) => {
                setEntity(e.target.value);
                setPage(0);
              }}
            >
              <option value="">All entities</option>
              {entities.map((id) => (
                <option key={id} value={id}>
                  {id.slice(0, 8)}
                </option>
              ))}
            </select>
          </label>
          <label className="flex items-center gap-2">
            Country
            <select
              className={`${field} opacity-60`}
              disabled
              title="Runs carry no country, so a country filter would be a guess."
            >
              <option>All</option>
            </select>
          </label>
          <span className="text-xs text-slate-400">
            Live data · as of {asOf}
          </span>
        </div>
        <button
          type="button"
          onClick={() => setShowStart((v) => !v)}
          className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700"
        >
          Run payroll
        </button>
      </div>

      {notice && (
        <p
          role="status"
          className={`rounded-lg px-3 py-2 text-sm ${notice.ok ? "bg-emerald-50 text-emerald-700" : "bg-rose-50 text-rose-700"}`}
        >
          {notice.message}
        </p>
      )}

      {showStart && (
        <Card>
          <CardContent className="grid gap-3 pt-4 md:grid-cols-4">
            <label className="text-xs text-slate-500">
              Period start
              <input
                className={`${field} mt-1 w-full`}
                type="date"
                value={start.periodStart}
                onChange={(e) =>
                  setStart({ ...start, periodStart: e.target.value })
                }
              />
            </label>
            <label className="text-xs text-slate-500">
              Period end
              <input
                className={`${field} mt-1 w-full`}
                type="date"
                value={start.periodEnd}
                onChange={(e) =>
                  setStart({ ...start, periodEnd: e.target.value })
                }
              />
            </label>
            <label className="text-xs text-slate-500">
              Pay date
              <input
                className={`${field} mt-1 w-full`}
                type="date"
                value={start.payDate}
                onChange={(e) =>
                  setStart({ ...start, payDate: e.target.value })
                }
              />
            </label>
            <label className="text-xs text-slate-500">
              Jurisdiction (optional)
              <input
                className={`${field} mt-1 w-full`}
                maxLength={2}
                placeholder="GB"
                value={start.jurisdiction}
                onChange={(e) =>
                  setStart({ ...start, jurisdiction: e.target.value })
                }
              />
            </label>
            <label className="text-xs text-slate-500">
              Payment currency (optional)
              <input
                className={`${field} mt-1 w-full`}
                maxLength={3}
                placeholder="GBP"
                value={start.currency}
                onChange={(e) =>
                  setStart({ ...start, currency: e.target.value })
                }
              />
            </label>
            <label className="text-xs text-slate-500">
              Country pack version (optional)
              <input
                className={`${field} mt-1 w-full`}
                placeholder="e.g. UK-2026.1"
                value={start.packVersion}
                onChange={(e) =>
                  setStart({ ...start, packVersion: e.target.value })
                }
              />
            </label>
            <label className="text-xs text-slate-500">
              Pack effective date
              <input
                className={`${field} mt-1 w-full`}
                type="date"
                value={start.packEffective}
                onChange={(e) =>
                  setStart({ ...start, packEffective: e.target.value })
                }
              />
            </label>
            <label className="text-xs text-slate-500">
              Payer account reference (optional)
              <input
                className={`${field} mt-1 w-full`}
                placeholder="treasury account id"
                value={start.payerAccount}
                onChange={(e) =>
                  setStart({ ...start, payerAccount: e.target.value })
                }
              />
            </label>
            <label className="flex items-end gap-2 pb-2 text-xs text-slate-500">
              <input
                type="checkbox"
                checked={start.shadow}
                onChange={(e) =>
                  setStart({ ...start, shadow: e.target.checked })
                }
              />
              Shadow run (comparison only)
            </label>
            <div className="flex items-end">
              <button
                type="button"
                disabled={pending}
                onClick={() =>
                  act(
                    () => startRunAction(start),
                    () => setShowStart(false),
                  )
                }
                className="rounded-lg bg-navy-900 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50"
              >
                Start run
              </button>
            </div>
          </CardContent>
        </Card>
      )}

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label="Runs this period"
          value={runs.ok ? String(kpis.runs) : "—"}
          icon={Layers}
          tone="navy"
          helper="real runs in the selected scope"
        />
        <StatCard
          label="Employees in runs"
          value={runs.ok ? num(kpis.employees) : "—"}
          icon={Users}
          tone="emerald"
          helper="each entity counted once"
        />
        <StatCard
          label="Blocking exceptions"
          value={
            runs.ok && exceptions.ok ? String(kpis.blockingExceptions) : "—"
          }
          icon={ShieldAlert}
          tone="rose"
          helper={
            exceptions.ok ? "open, require resolution" : "service unavailable"
          }
        />
        <StatCard
          label="Awaiting finalization"
          value={runs.ok ? String(kpis.awaitingApproval) : "—"}
          icon={Clock}
          tone="gold"
          helper="calculated, not yet finalized"
        />
      </div>

      <div className="grid gap-6 xl:grid-cols-[1fr_380px]">
        <div className="space-y-6">
          <Card>
            <CardContent className="space-y-4 pt-4">
              <div>
                <h2 className="text-lg font-bold">Payroll cycle readiness</h2>
                <p className="text-xs text-slate-500">
                  {run
                    ? `${run.pay_period_code} · ${RUN_STATUS_LABEL[run.status]}`
                    : "Select a run to see where it stands."}
                </p>
              </div>
              {run && (
                <>
                  <ol className="grid grid-cols-3 gap-3 md:grid-cols-6">
                    {stages.map((s, i) => (
                      <li key={s.key} className="text-center" title={s.note}>
                        <span
                          className={`mx-auto flex h-9 w-9 items-center justify-center rounded-full text-sm font-bold text-white ${
                            s.state === "passed"
                              ? "bg-emerald-600"
                              : s.state === "blocked"
                                ? "bg-rose-600"
                                : s.state === "pending"
                                  ? "bg-blue-600"
                                  : "bg-slate-400"
                          }`}
                        >
                          {s.state === "passed"
                            ? "✓"
                            : s.state === "blocked"
                              ? "✕"
                              : i + 1}
                        </span>
                        <span className="mt-1 block text-sm font-semibold">
                          {s.label}
                        </span>
                        <span className="block text-xs text-slate-500">
                          {STATE_TEXT[s.state]}
                        </span>
                      </li>
                    ))}
                  </ol>
                  <div>
                    <h3 className="mb-2 text-sm font-bold">
                      Release conditions
                    </h3>
                    <ul className="grid gap-2 md:grid-cols-3">
                      {checks
                        .filter((c) =>
                          ["pack", "g2n", "approval"].includes(c.key),
                        )
                        .map((c) => (
                          <li
                            key={c.key}
                            className="flex items-center justify-between gap-2 rounded-lg bg-slate-50 px-3 py-2 text-xs dark:bg-slate-800/50"
                          >
                            <span className="font-semibold">{c.label}</span>
                            <GatePill state={c.state} />
                          </li>
                        ))}
                    </ul>
                  </div>
                </>
              )}
            </CardContent>
          </Card>

          <Card>
            <div className="flex flex-wrap border-b border-slate-100 px-3 dark:border-slate-800">
              {tabBtn("runs", "Active runs", inScope.length)}
              {tabBtn(
                "exceptions",
                "Exceptions",
                exceptions.ok
                  ? allExceptions.filter(isOpenException).length
                  : undefined,
              )}
              {tabBtn("approvals", "Approvals", awaiting.length)}
              {tabBtn("filings", "Filings")}
              {tabBtn("audit", "Audit & coverage")}
              {tabBtn("payments", "Payments")}
              {tabBtn("reconciliation", "Reconciliation")}
              {tabBtn(
                "compensation",
                "Compensation",
                structures.ok ? structures.data.length : undefined,
              )}
              {tabBtn(
                "benefits",
                "Benefits",
                plans.ok ? plans.data.length : undefined,
              )}
              {tabBtn(
                "tax",
                "Payroll tax",
                taxProfiles.ok ? taxProfiles.data.length : undefined,
              )}
            </div>

            {tab === "runs" &&
              (!runs.ok ? (
                <Unavailable what="Payroll runs" />
              ) : (
                <div className="p-4">
                  <div className="mb-3 flex flex-wrap gap-2">
                    <input
                      className={`${field} w-64`}
                      placeholder="Search run, entity or period…"
                      aria-label="Search runs"
                      value={search}
                      onChange={(e) => {
                        setSearch(e.target.value);
                        setPage(0);
                      }}
                    />
                    <select
                      className={field}
                      aria-label="Validation status"
                      value={status}
                      onChange={(e) => {
                        setStatus(e.target.value);
                        setPage(0);
                      }}
                    >
                      <option value="">Status: All</option>
                      <option value="passed">Validated</option>
                      <option value="blocked">Exceptions</option>
                      <option value="not_started">Not calculated</option>
                      <option value="pending">On hold / reversed</option>
                    </select>
                  </div>
                  {registerTable(visible)}
                  {pages > 1 && (
                    <div className="mt-3 flex items-center justify-between text-xs text-slate-500">
                      <span>
                        Page {page + 1} of {pages} · {filtered.length} runs
                      </span>
                      <span className="flex gap-2">
                        <button
                          type="button"
                          disabled={page === 0}
                          onClick={() => setPage(page - 1)}
                          className="disabled:opacity-40"
                        >
                          Previous
                        </button>
                        <button
                          type="button"
                          disabled={page >= pages - 1}
                          onClick={() => setPage(page + 1)}
                          className="disabled:opacity-40"
                        >
                          Next
                        </button>
                      </span>
                    </div>
                  )}
                  <p className="mt-3 text-xs font-semibold text-slate-500">
                    Local currencies must never be silently aggregated. Runs
                    carry no currency, so no total is added across runs here.
                  </p>
                </div>
              ))}

            {tab === "approvals" &&
              (!runs.ok ? (
                <Unavailable what="Payroll runs" />
              ) : (
                <div className="p-4">
                  <p className="mb-2 text-xs text-slate-500">
                    Calculated runs awaiting their independent signatures. Each
                    signature is bound to the exact calculation; finalize is
                    refused until the required signers have approved it.
                  </p>
                  {registerTable(awaiting)}
                  <ApprovalPanel runId={run?.payroll_run_id ?? null} />
                </div>
              ))}

            {tab === "exceptions" &&
              (!exceptions.ok ? (
                <Unavailable what="Payroll exceptions" />
              ) : allExceptions.length === 0 ? (
                <p className="px-5 py-6 text-sm text-slate-500">
                  No payroll exception is recorded.
                </p>
              ) : (
                <div className="overflow-x-auto p-4">
                  <table className="w-full text-sm">
                    <thead className="text-left text-xs text-slate-500">
                      <tr>
                        <th className="py-2">Type</th>
                        <th>Severity</th>
                        <th>Status</th>
                        <th>Description</th>
                        <th>Assignee</th>
                        <th>Deadline</th>
                        <th>Raised</th>
                      </tr>
                    </thead>
                    <tbody>
                      {allExceptions.map((e) => (
                        <tr
                          key={e.exception_id}
                          className="border-t border-slate-100 dark:border-slate-800"
                        >
                          <td className="py-2.5">
                            {humanizeCode(e.exception_type)}
                          </td>
                          <td>
                            <Badge tone={SEVERITY_TONE[e.severity]}>
                              {humanizeCode(e.severity)}
                            </Badge>
                          </td>
                          <td>{humanizeCode(e.status)}</td>
                          <td className="text-xs text-slate-500">
                            {e.description}
                          </td>
                          <td className="text-xs">
                            {e.assignee ?? (
                              <span className="text-slate-400">
                                not assigned
                              </span>
                            )}
                          </td>
                          <td className="text-xs">
                            {e.due_at ? (
                              <>
                                {formatDate(e.due_at)}
                                {isOverdueException(e, now) && (
                                  <Badge tone="danger">! Overdue</Badge>
                                )}
                              </>
                            ) : (
                              <span className="text-slate-400">none set</span>
                            )}
                          </td>
                          <td className="text-xs text-slate-500">
                            {formatDateTime(e.created_at)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  <p className="mt-3 text-xs text-slate-400">
                    Open a run to assign, resolve or waive its exceptions.
                  </p>
                </div>
              ))}

            {tab === "filings" && (
              <FilingsPanel run={run} viewerId={viewerId} />
            )}
            {tab === "audit" && (
              <AuditPanel runId={run?.payroll_run_id ?? null} />
            )}
            {tab === "payments" && (
              <PaymentsPanel
                run={run}
                loaded={detail?.runId === run?.payroll_run_id}
                readiness={readiness}
                instructions={
                  run && detail?.runId === run.payroll_run_id
                    ? detail.instructions
                    : null
                }
                settlement={
                  run && detail?.runId === run.payroll_run_id
                    ? detail.settlement
                    : null
                }
                busy={pending}
                onAct={payAct}
              />
            )}

            {tab === "reconciliation" && (
              <ReconciliationPanel
                run={run}
                loaded={detail?.runId === run?.payroll_run_id}
                promoted={readiness?.promoted ?? false}
                recon={recon}
                busy={pending}
                onAct={payAct}
              />
            )}

            {tab === "compensation" && (
              <EmployeePayPanel
                mode="compensation"
                employees={employees}
                structures={structures}
                plans={plans}
              />
            )}
            {tab === "benefits" && (
              <EmployeePayPanel
                mode="benefits"
                employees={employees}
                structures={structures}
                plans={plans}
              />
            )}
            {tab === "tax" &&
              (!taxProfiles.ok ? (
                <Unavailable what="Payroll tax profiles" />
              ) : taxProfiles.data.length === 0 ? (
                <p className="px-5 py-6 text-sm text-slate-500">
                  No payroll tax profile is recorded.
                </p>
              ) : (
                <table className="w-full text-sm">
                  <thead className="text-left text-xs text-slate-500">
                    <tr>
                      <th className="px-4 py-2">Jurisdiction</th>
                      <th>Tax engine</th>
                      <th>Provider</th>
                      <th>Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {taxProfiles.data.map((t) => (
                      <tr
                        key={t.profile_id}
                        className="border-t border-slate-100 dark:border-slate-800"
                      >
                        <td className="px-4 py-2.5 font-medium">
                          {t.jurisdiction_code}
                        </td>
                        <td>{humanizeCode(t.tax_engine_type)}</td>
                        <td className="text-xs text-slate-500">
                          {t.provider_endpoint ?? "—"}
                        </td>
                        <td>{humanizeCode(t.status)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              ))}
          </Card>
        </div>

        <aside aria-label="Payroll run details">
          <Card>
            <CardContent className="space-y-4 pt-4 text-sm">
              <div className="flex items-start justify-between gap-2">
                <h2 className="text-lg font-bold">Payroll run details</h2>
                {run && release && (
                  <Badge tone="danger">
                    <span aria-hidden="true">✕ </span>RELEASE BLOCKED
                  </Badge>
                )}
              </div>
              {!run ? (
                <p className="text-slate-500">
                  Select a run in the register to see its gate checks and
                  actions.
                </p>
              ) : (
                <>
                  <div>
                    <h3 className="font-bold">Run {run.pay_period_code}</h3>
                    <p className="break-all text-xs text-blue-700 dark:text-blue-300">
                      {run.payroll_run_id}
                    </p>
                  </div>
                  <dl className="grid grid-cols-2 gap-x-3 gap-y-1.5 text-xs">
                    <dt className="text-slate-500">Legal entity</dt>
                    <dd>{run.legal_entity_id.slice(0, 8)}</dd>
                    <dt className="text-slate-500">Jurisdiction</dt>
                    <dd
                      className={run.jurisdiction_code ? "" : "text-slate-400"}
                    >
                      {run.jurisdiction_code ?? "not on record"}
                    </dd>
                    <dt className="text-slate-500">Country pack</dt>
                    <dd
                      className={
                        run.country_pack_version ? "" : "text-slate-400"
                      }
                    >
                      {run.country_pack_version
                        ? `${run.country_pack_version} from ${formatDate(run.country_pack_effective_date ?? "")}`
                        : "not on record"}
                    </dd>
                    <dt className="text-slate-500">Payer account</dt>
                    <dd
                      className={run.payer_account_ref ? "" : "text-slate-400"}
                    >
                      {run.payer_account_ref ?? "not on record"}
                    </dd>
                    <dt className="text-slate-500">Pay period</dt>
                    <dd>
                      {formatDate(run.period_start_date)} –{" "}
                      {formatDate(run.period_end_date)}
                    </dd>
                    <dt className="text-slate-500">Pay date</dt>
                    <dd>{formatDate(run.payment_date)}</dd>
                    <dt className="text-slate-500">Payment currency</dt>
                    <dd
                      className={run.payment_currency ? "" : "text-slate-400"}
                    >
                      {run.payment_currency ?? "not on record"}
                    </dd>
                    <dt className="text-slate-500">Net payroll</dt>
                    <dd className="font-semibold">{num(run.total_net_pay)}</dd>
                    <dt className="text-slate-500">Gross / tax / other</dt>
                    <dd>
                      {num(run.total_gross_pay)} /{" "}
                      {num(run.total_tax_deductions)} /{" "}
                      {num(run.total_other_deductions)}
                    </dd>
                    <dt className="text-slate-500">Employees</dt>
                    <dd>{run.total_employee_count}</dd>
                    <dt className="text-slate-500">Approver</dt>
                    <dd className="text-slate-400">not on record</dd>
                    <dt className="text-slate-500">Last updated</dt>
                    <dd>{formatDateTime(run.updated_at)}</dd>
                  </dl>

                  <TranslationPanel runId={run.payroll_run_id} />

                  <section>
                    <h3 className="mb-2 font-bold">Release gate checks</h3>
                    <ul className="space-y-1.5">
                      {checks.map((c) => (
                        <li
                          key={c.key}
                          className="flex items-center justify-between gap-2 border-b border-slate-100 pb-1.5 text-xs dark:border-slate-800"
                          title={c.note}
                        >
                          <span>{c.label}</span>
                          <GatePill state={c.state} />
                        </li>
                      ))}
                    </ul>
                    {detail?.runId === run.payroll_run_id && detail.note && (
                      <p className="mt-1 text-xs text-slate-500">
                        {detail.note}
                      </p>
                    )}
                  </section>

                  <div className="space-y-2">
                    {canCalculate(run) && (
                      <button
                        type="button"
                        disabled={pending}
                        onClick={() =>
                          act(() => calculateRunAction(run.payroll_run_id))
                        }
                        className="w-full rounded-lg bg-navy-900 px-3 py-2 text-sm font-semibold text-white disabled:opacity-50"
                      >
                        Calculate run
                      </button>
                    )}
                    {canFinalize(run) && (
                      <>
                        <input
                          className={`${field} w-full`}
                          placeholder="Confirmation note (optional)"
                          aria-label="Confirmation note"
                          value={finalizeNote}
                          onChange={(e) => setFinalizeNote(e.target.value)}
                        />
                        <button
                          type="button"
                          disabled={pending || runBlockers > 0}
                          onClick={() => {
                            if (
                              window.confirm(
                                "Finalize this run? A finalized run is immutable.",
                              )
                            ) {
                              act(() =>
                                finalizeRunAction(
                                  run.payroll_run_id,
                                  finalizeNote,
                                ),
                              );
                            }
                          }}
                          className="w-full rounded-lg bg-amber-500 px-3 py-2 text-sm font-semibold text-white disabled:opacity-50"
                        >
                          Finalize run
                        </button>
                        {runBlockers > 0 && (
                          <p className="text-xs text-rose-700">
                            Resolve or waive the blocking exceptions first.
                          </p>
                        )}
                      </>
                    )}
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => setTab("runs")}
                        className="rounded-lg border border-blue-600 px-3 py-2 text-sm font-semibold text-blue-700"
                      >
                        View run
                      </button>
                      <button
                        type="button"
                        disabled
                        aria-describedby="release-reason"
                        className="rounded-lg bg-slate-200 px-3 py-2 text-sm font-semibold text-slate-500"
                      >
                        Release disabled
                      </button>
                    </div>
                    <p id="release-reason" className="text-xs text-slate-500">
                      {release?.reason}
                    </p>
                  </div>

                  <section>
                    <h3 className="mb-1 text-xs font-semibold uppercase tracking-wide text-slate-400">
                      Exceptions ({runExceptions.length})
                    </h3>
                    {runExceptions.length === 0 ? (
                      <p className="text-xs text-slate-500">
                        None raised against this run.
                      </p>
                    ) : (
                      <ul className="space-y-2">
                        {runExceptions.map((e) => (
                          <li
                            key={e.exception_id}
                            className="rounded-lg border border-slate-100 p-2 text-xs dark:border-slate-800"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-medium">
                                {humanizeCode(e.exception_type)}
                              </span>
                              <Badge tone={SEVERITY_TONE[e.severity]}>
                                {humanizeCode(e.severity)}
                              </Badge>
                            </div>
                            <p className="text-slate-500">{e.description}</p>
                            <p className="text-slate-400">
                              {humanizeCode(e.status)}
                              {e.assignee
                                ? ` · ${e.assignee}`
                                : " · not assigned"}
                              {e.due_at ? ` · due ${formatDate(e.due_at)}` : ""}
                              {isOverdueException(e, now) ? " · ! Overdue" : ""}
                            </p>
                            {e.evidence_ref && (
                              <p className="text-slate-400">
                                Evidence: {e.evidence_ref}
                              </p>
                            )}
                            {isOpenException(e) &&
                              deciding !== e.exception_id &&
                              (assigning === e.exception_id ? (
                                <div className="mt-2 space-y-1.5">
                                  <input
                                    className={`${field} w-full`}
                                    placeholder="Owner (principal id)"
                                    aria-label="Assignee"
                                    value={assignee}
                                    onChange={(ev) =>
                                      setAssignee(ev.target.value)
                                    }
                                  />
                                  <input
                                    className={`${field} w-full`}
                                    type="date"
                                    aria-label="Deadline"
                                    value={dueDate}
                                    onChange={(ev) =>
                                      setDueDate(ev.target.value)
                                    }
                                  />
                                  <div className="flex gap-2">
                                    <button
                                      type="button"
                                      disabled={pending}
                                      onClick={() =>
                                        act(
                                          () =>
                                            assignExceptionAction(
                                              e.exception_id,
                                              assignee,
                                              dueDate,
                                            ),
                                          () => {
                                            setAssigning(null);
                                            setAssignee("");
                                            setDueDate("");
                                          },
                                        )
                                      }
                                      className="rounded-md border border-slate-200 px-2 py-1 font-semibold disabled:opacity-50 dark:border-slate-700"
                                    >
                                      Save
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => setAssigning(null)}
                                      className="px-2 py-1 text-slate-500"
                                    >
                                      Cancel
                                    </button>
                                  </div>
                                </div>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setAssigning(e.exception_id);
                                    setAssignee(e.assignee ?? "");
                                    setDueDate(e.due_at?.slice(0, 10) ?? "");
                                  }}
                                  className="mt-1 mr-3 font-semibold text-blue-700"
                                >
                                  Assign
                                </button>
                              ))}
                            {isOpenException(e) &&
                              (deciding === e.exception_id ? (
                                <div className="mt-2 space-y-1.5">
                                  <input
                                    className={`${field} w-full`}
                                    placeholder="Resolution notes (required)"
                                    aria-label="Resolution notes"
                                    value={notes}
                                    onChange={(ev) => setNotes(ev.target.value)}
                                  />
                                  <input
                                    className={`${field} w-full`}
                                    placeholder="Evidence reference (optional)"
                                    aria-label="Evidence reference"
                                    value={evidence}
                                    onChange={(ev) =>
                                      setEvidence(ev.target.value)
                                    }
                                  />
                                  <div className="flex gap-2">
                                    {(["resolve", "waive"] as const).map(
                                      (d) => (
                                        <button
                                          key={d}
                                          type="button"
                                          disabled={pending}
                                          onClick={() =>
                                            act(
                                              () =>
                                                decideExceptionAction(
                                                  e.exception_id,
                                                  d,
                                                  notes,
                                                  evidence,
                                                ),
                                              () => {
                                                setDeciding(null);
                                                setNotes("");
                                                setEvidence("");
                                              },
                                            )
                                          }
                                          className="rounded-md border border-slate-200 px-2 py-1 font-semibold disabled:opacity-50 dark:border-slate-700"
                                        >
                                          {d === "resolve"
                                            ? "Resolve"
                                            : "Waive"}
                                        </button>
                                      ),
                                    )}
                                  </div>
                                </div>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => setDeciding(e.exception_id)}
                                  className="mt-1 font-semibold text-blue-700"
                                >
                                  Resolve or waive
                                </button>
                              ))}
                          </li>
                        ))}
                      </ul>
                    )}
                  </section>

                  <section>
                    <h3 className="mb-1 text-xs font-semibold uppercase tracking-wide text-slate-400">
                      Pay slips
                    </h3>
                    {detail?.runId !== run.payroll_run_id ? (
                      <p className="text-xs text-slate-500">Loading…</p>
                    ) : detail.slips == null ? (
                      <p className="text-xs text-slate-500">
                        Pay slips could not be read.
                      </p>
                    ) : detail.slips.length === 0 ? (
                      <p className="text-xs text-slate-500">
                        No slips yet. Calculate the run to produce them.
                      </p>
                    ) : (
                      <ul className="max-h-48 space-y-1 overflow-auto text-xs">
                        {detail.slips.map((s) => (
                          <li key={s.slip_id} className="flex justify-between">
                            <span>{s.employee_name || s.employee_number}</span>
                            <span className="text-slate-500">
                              {s.currency} {num(s.net_pay)}
                            </span>
                          </li>
                        ))}
                      </ul>
                    )}
                  </section>
                </>
              )}
            </CardContent>
          </Card>
        </aside>
      </div>

      <EngineBoundaryPanel />

      <details className="rounded-lg border border-slate-200 p-4 text-xs text-slate-500 dark:border-slate-800">
        <summary className="cursor-pointer font-semibold text-slate-600">
          Not available from the backend yet ({BACKEND_GAPS.length})
        </summary>
        <ul className="mt-2 list-disc space-y-1 pl-5">
          {BACKEND_GAPS.map((g) => (
            <li key={g}>{g}</li>
          ))}
        </ul>
      </details>
    </div>
  );
}
