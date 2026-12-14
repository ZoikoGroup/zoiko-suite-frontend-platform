import Link from "next/link";
import { AlertTriangle, CheckCircle2, CircleDashed, X, XCircle } from "lucide-react";
import { cn } from "@/lib/utils";
import { formatDate, formatDateTime, formatMoney } from "@/lib/format";
import {
  describeRequestStatus, getAvailableActions, getPurchaseRequest, getRequestHistory, validatePurchaseRequest,
  type POState, type PurchaseRequest, type ValidationResult,
} from "@/lib/api/purchase-requests";
import { approvalPill, budgetPill, poPill } from "./Register";
import { hrefFor, INSPECTOR_TABS, type WorkspaceParams } from "./params";

type Identity = { principalId: string; tenantId: string; legalEntityId: string };

function Row({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-4 border-b border-slate-100 py-2 text-xs last:border-0 dark:border-slate-800">
      <dt className="text-slate-500">{label}</dt>
      <dd className="text-right font-medium text-slate-800 dark:text-slate-100">{value}</dd>
    </div>
  );
}

const when = (v?: string | null) => (v ? formatDateTime(v) : "—");
const mono = (v?: string | null) => (v ? <span className="break-all font-mono text-[11px]">{v}</span> : "—");

type Req = { state: "ok" | "pending" | "fail" | "unknown"; text: string };

/** Release requirements, each read from the request's own recorded facts. Nothing is inferred as a pass. */
function requirements(r: PurchaseRequest, po: POState | undefined): Req[] {
  const budget: Req =
    r.budget_decision === "ALLOWED" ? { state: "ok", text: "Budget validation recorded" }
    : r.budget_decision === "NOT_REQUIRED" ? { state: "ok", text: "Budget check not required (no controlled category)" }
    : r.budget_decision === "BLOCKED" ? { state: "fail", text: "Budget check refused this spend" }
    : { state: "pending", text: "Budget not yet checked (runs on submit)" };

  const approval: Req =
    r.status === "APPROVED" || r.status === "CONVERTED"
      ? r.approved_by_principal_id && r.approved_by_principal_id !== r.requested_by_principal_id
        ? { state: "ok", text: "Independent approval recorded" }
        : { state: "unknown", text: "Approved, but the approver could not be compared with the requester" }
      : r.status === "PENDING_APPROVAL" ? { state: "pending", text: "Independent approval missing" }
      : r.status === "DRAFT" ? { state: "pending", text: "Not submitted for approval" }
      : { state: "fail", text: `Request is ${describeRequestStatus(r.status).label.toLowerCase()}` };

  // Supplier due diligence lives in vendor-due-diligence-svc and is not read here.
  const supplier: Req = { state: "unknown", text: r.preferred_supplier_ref
    ? `Supplier ${r.preferred_supplier_ref} named; due diligence is not read by this console`
    : "No supplier named; due diligence is not read by this console" };

  const order: Req = !po ? { state: "unknown", text: "Purchase order position not read" }
    : po.state === "NOT_ISSUED" ? { state: "pending", text: "No purchase order issued" }
    : po.state === "UNAVAILABLE" || po.state === "RESTRICTED" ? { state: "unknown", text: `Purchase order position ${po.state.toLowerCase()}` }
    : { state: "ok", text: `Purchase order ${po.po_number ?? ""} is ${po.state.replaceAll("_", " ").toLowerCase()}` };

  return [budget, approval, supplier, order];
}

const ICON = {
  ok: <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" aria-label="Met" />,
  pending: <CircleDashed className="h-3.5 w-3.5 text-amber-600" aria-label="Outstanding" />,
  fail: <XCircle className="h-3.5 w-3.5 text-red-600" aria-label="Failed" />,
  unknown: <CircleDashed className="h-3.5 w-3.5 text-slate-400" aria-label="Not verifiable here" />,
} as const;

function Requirements({ items }: { items: Req[] }) {
  return (
    <div>
      <h4 className="mt-4 text-xs font-semibold text-slate-800 dark:text-slate-100">Release requirements</h4>
      <ul className="mt-2 space-y-1.5 text-xs">
        {items.map((i) => (
          <li key={i.text} className="flex items-start gap-2">
            <span className="mt-0.5 shrink-0">{ICON[i.state]}</span>
            <span className={cn(i.state === "fail" ? "text-red-700 dark:text-red-300" : "text-slate-600 dark:text-slate-300")}>{i.text}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

function ValidationPanel({ v }: { v: ValidationResult }) {
  return (
    <div role="region" aria-label="Validation result" className={cn("mt-3 rounded-lg border p-3 text-xs",
      v.ready_to_submit ? "border-emerald-200 bg-emerald-50 dark:border-emerald-500/30 dark:bg-emerald-500/10" : "border-red-200 bg-red-50 dark:border-red-500/30 dark:bg-red-500/10")}>
      <p className="font-semibold">{v.ready_to_submit ? "Ready to submit" : "Not ready to submit"} <span className="font-normal text-slate-500">· dry run, nothing recorded · {formatDateTime(v.evaluated_at)}</span></p>
      <ul className="mt-2 space-y-1">
        {v.checks.map((c) => (
          <li key={c.code} className="flex justify-between gap-3">
            <span>{c.code.replaceAll("_", " ").toLowerCase()}{c.detail ? <span className="text-slate-500"> — {c.detail}</span> : null}</span>
            <span className="font-medium">{c.status.replaceAll("_", " ").toLowerCase()}</span>
          </li>
        ))}
      </ul>
      {v.budget.map((b) => (
        <p key={b.category} className="mt-2 text-slate-600 dark:text-slate-300">
          {b.category}: {b.outcome ? `${b.outcome.toLowerCase()} (${b.basis?.replaceAll("_", " ")})` : b.detail}
          {b.threshold_amount ? ` · limit ${formatMoney(b.threshold_amount, b.currency_code)}, projected ${formatMoney(b.projected_total ?? 0, b.currency_code)}` : ""}
        </p>
      ))}
      <p className="mt-2 text-slate-500">
        {v.approval.above_threshold ? `Above the ${formatMoney(v.approval.approval_threshold, "")} threshold: an independent approver is needed.` : "At or below the approval threshold."}
        {v.approval.maker_checker ? " The requester cannot approve their own request." : ""}
      </p>
    </div>
  );
}

export async function Inspector({ id, p, identity }: { id: string; p: WorkspaceParams; identity: Identity }) {
  const found = await getPurchaseRequest(id, identity, { includePoState: true });
  const close = hrefFor(p, { request: undefined, itab: "overview", validate: undefined });
  if (!found.ok) {
    return (
      <aside className="border-t border-slate-200 p-4 dark:border-slate-800 lg:border-l lg:border-t-0">
        <Link href={close} className="text-xs text-slate-500 underline">Close</Link>
        <p className="mt-3 text-sm text-slate-600">Request could not be opened: {found.error.message}</p>
      </aside>
    );
  }
  const r = found.data;
  const st = describeRequestStatus(r.status);

  // Read with include=po_state, so the PO position comes from purchase-order-svc
  // the same way the register rows get it.
  const po = r.po_state;

  return (
    <aside aria-label="Request inspector" className="border-t border-slate-200 p-4 dark:border-slate-800 lg:border-l lg:border-t-0">
      <div className="flex items-start justify-between gap-2">
        <h3 className="text-sm font-semibold text-slate-800 dark:text-slate-100">Request details</h3>
        <Link href={close} aria-label="Close inspector" className="text-slate-400 hover:text-slate-700"><X className="h-4 w-4" /></Link>
      </div>
      <p className="mt-2 break-all font-mono text-[11px] text-sky-700 dark:text-sky-300">{r.request_id}</p>
      <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">{r.description}</p>
      <div className="mt-2 flex flex-wrap gap-1.5">{approvalPill(r.status)}{budgetPill(r.budget_decision)}{poPill(po)}</div>

      <nav aria-label="Request detail views" className="mt-3 flex flex-wrap gap-x-4 border-b border-slate-200 dark:border-slate-800">
        {INSPECTOR_TABS.map((t) => (
          <Link key={t.key} href={hrefFor(p, { request: id, itab: t.key })} aria-current={t.key === p.itab ? "page" : undefined}
            className={cn("-mb-px border-b-2 pb-2 text-xs", t.key === p.itab ? "border-amber-500 font-medium text-slate-900 dark:text-slate-100" : "border-transparent text-slate-500 hover:text-slate-800")}>
            {t.label}
          </Link>
        ))}
      </nav>

      <div className="mt-3">
        {p.itab === "overview" && <Overview r={r} po={po} p={p} identity={identity} />}
        {p.itab === "approvals" && <Approvals r={r} id={id} identity={identity} />}
        {p.itab === "lines" && <Lines r={r} />}
        {p.itab === "audit" && <Audit id={id} identity={identity} />}
      </div>
      <p className="sr-only">{st.meaning}</p>
    </aside>
  );
}

async function Overview({ r, po, p, identity }: { r: PurchaseRequest; po: POState | undefined; p: WorkspaceParams; identity: Identity }) {
  const validation = r.status === "DRAFT" && p.validate === r.request_id ? await validatePurchaseRequest(r.request_id, identity) : null;
  return (
    <div>
      <dl>
        <Row label="Legal entity" value={mono(r.legal_entity_id)} />
        <Row label="Requester" value={mono(r.requested_by_principal_id)} />
        <Row label="Currency / amount" value={formatMoney(r.amount, r.currency_code)} />
        <Row label="Cost centre" value={r.cost_center || "—"} />
        <Row label="Budget review" value={r.budget_decision ? `${r.budget_decision.replaceAll("_", " ").toLowerCase()}${r.budget_basis ? ` — ${r.budget_basis}` : ""}` : "—"} />
        <Row label="Required by" value={r.required_date ? formatDate(r.required_date) : "—"} />
        <Row label="Request version" value={`v${r.version}${r.submitted_at ? ` · submitted ${formatDate(r.submitted_at)}` : " · not submitted"}`} />
      </dl>
      <Requirements items={requirements(r, po)} />
      {r.status === "DRAFT" && (
        <div className="mt-4">
          <Link href={hrefFor(p, { request: r.request_id, itab: "overview", validate: r.request_id })} className="inline-flex h-8 items-center rounded-md border border-slate-200 px-3 text-xs font-medium hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800">
            Validate before submitting
          </Link>
          {validation && !validation.ok && (
            <p role="alert" className="mt-3 flex items-start gap-1.5 rounded-md bg-amber-50 p-3 text-xs text-amber-800 dark:bg-amber-500/10 dark:text-amber-200"><AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />Validation could not run: {validation.error.message}</p>
          )}
          {validation?.ok && <ValidationPanel v={validation.data} />}
        </div>
      )}
    </div>
  );
}

async function Approvals({ r, id, identity }: { r: PurchaseRequest; id: string; identity: Identity }) {
  const actions = await getAvailableActions(id, identity);
  return (
    <div>
      <dl>
        <Row label="Status" value={describeRequestStatus(r.status).label} />
        <Row label="Submitted by" value={mono(r.submitted_by_principal_id)} />
        <Row label="Approved by" value={mono(r.approved_by_principal_id)} />
        <Row label="Approved at" value={when(r.approved_at)} />
        <Row label="Rejected by" value={mono(r.rejected_by_principal_id)} />
        {r.rejection_reason && <Row label="Rejection reason" value={r.rejection_reason} />}
        <Row label="Approvals voided by amendment" value={r.approval_invalidated_count ?? 0} />
      </dl>
      <h4 className="mt-4 text-xs font-semibold text-slate-800 dark:text-slate-100">What you may do now</h4>
      {actions.ok
        ? <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">{actions.data.available_actions.length ? actions.data.available_actions.join(", ") : "Nothing: this request is in a final state, or you are barred by segregation of duties."}</p>
        : <p className="mt-1 text-xs text-amber-700">Could not be read: {actions.error.message}</p>}
      <p className="mt-3 text-xs text-slate-500">Approve, reject and cancel are done from the decision form below the register.</p>
    </div>
  );
}

function Lines({ r }: { r: PurchaseRequest }) {
  const lines = r.lines ?? [];
  return (
    <div>
      {lines.length === 0 ? <p className="text-xs text-slate-500">No lines recorded.</p> : (
        <ul className="space-y-2">
          {lines.map((l) => (
            <li key={l.line_number} className="rounded-md border border-slate-100 p-2.5 text-xs dark:border-slate-800">
              <p className="flex justify-between gap-3 font-medium text-slate-800 dark:text-slate-100"><span>{l.line_number}. {l.description || l.item_ref}</span><span className="tabular-nums">{formatMoney(l.amount, l.currency_code)}</span></p>
              <p className="mt-0.5 text-slate-500">{l.quantity} {l.unit_of_measure ?? ""} · {l.category}{l.cost_center ? ` · ${l.cost_center}` : ""}{l.preferred_supplier_ref ? ` · ${l.preferred_supplier_ref}` : ""}</p>
            </li>
          ))}
        </ul>
      )}
      <h4 className="mt-4 text-xs font-semibold text-slate-800 dark:text-slate-100">Attachments</h4>
      {(r.attachment_refs?.length ?? 0) === 0 ? <p className="mt-1 text-xs text-slate-500">None recorded.</p> : (
        <ul className="mt-1 list-disc pl-4 text-xs text-slate-600 dark:text-slate-300">{r.attachment_refs!.map((a) => <li key={a} className="break-all font-mono">{a}</li>)}</ul>
      )}
      <p className="mt-2 text-xs text-slate-400">References only: they are not checked against the document vault.</p>
    </div>
  );
}

async function Audit({ id, identity }: { id: string; identity: Identity }) {
  const h = await getRequestHistory(id, identity);
  if (!h.ok) return <p className="text-xs text-amber-700">History could not be read: {h.error.message}</p>;
  if (h.data.length === 0) return <p className="text-xs text-slate-500">No history recorded.</p>;
  return (
    <ol className="space-y-2 border-l border-slate-200 pl-3 dark:border-slate-700">
      {h.data.map((e) => (
        <li key={e.history_id} className="text-xs">
          <p className="font-medium text-slate-800 dark:text-slate-100">{e.action.replaceAll("_", " ").toLowerCase()} <span className="font-normal text-slate-500">· v{e.version}</span></p>
          <p className="text-slate-500">{e.from_status ? `${e.from_status} → ` : ""}{e.to_status} · {when(e.created_at)} · <span className="font-mono">{e.actor.slice(0, 8)}</span></p>
          {e.reason && <p className="text-slate-600 dark:text-slate-300">{e.reason}</p>}
        </li>
      ))}
    </ol>
  );
}
