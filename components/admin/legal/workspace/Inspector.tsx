import Link from "next/link";
import { AlertTriangle, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { formatDate, formatDateTime, formatMoney } from "@/lib/format";
import {
  getContract, getExecutionReadiness, listContractDeviations, listContractVersions,
  type Contract, type ExecutionReadiness, type WriteIdentity,
} from "@/lib/api/contracts";
import { listObligationsPage } from "@/lib/api/legal";
import { ContractStatusBadge } from "../ContractStatusBadge";
import { hrefFor, INSPECTOR_TABS, type WorkspaceParams } from "./params";

const CHECK_LABEL: Record<string, string> = {
  contract_approved: "Contract approved",
  signature_sent: "Signature requested",
  deviations_cleared: "Deviations cleared",
  signatory_authority: "Signatory authority",
  signature_completed: "E-signature completed",
};

function Row({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-4 border-b border-slate-100 py-2 text-xs last:border-0 dark:border-slate-800">
      <dt className="text-slate-500">{label}</dt>
      <dd className="text-right font-medium text-slate-800 dark:text-slate-100">{value}</dd>
    </div>
  );
}

const when = (v?: string | null) => (v ? formatDateTime(v) : "—");

function Unavailable({ what, message }: { what: string; message: string }) {
  return <p className="rounded-md bg-amber-50 p-3 text-xs text-amber-800 dark:bg-amber-500/10 dark:text-amber-200">{what} could not be read: {message}</p>;
}

/** The gate's verdict. Advisory checks are shown but never counted as blockers. */
function Gate({ r }: { r: ExecutionReadiness }) {
  const blockers = r.checks.filter((c) => c.status !== "PASS" && !c.advisory && c.status !== "NOT_EVALUATED");
  return (
    <div className="space-y-2">
      {blockers.length > 0 && (
        <div role="alert" className="rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-800 dark:border-red-500/30 dark:bg-red-500/10 dark:text-red-200">
          <p className="flex items-center gap-1.5 font-semibold"><AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />Execution blocked</p>
          <ul className="mt-1.5 list-disc space-y-0.5 pl-4">
            {blockers.map((b) => <li key={b.code}>{CHECK_LABEL[b.code] ?? b.code}: {b.detail ?? b.status.toLowerCase()}</li>)}
          </ul>
        </div>
      )}
      <ul className="space-y-1 text-xs">
        {r.checks.map((c) => (
          <li key={c.code} className="flex justify-between gap-3">
            <span className="text-slate-600 dark:text-slate-300">{CHECK_LABEL[c.code] ?? c.code}{c.advisory ? " (advisory)" : ""}</span>
            <span className={cn("font-medium", c.status === "PASS" ? "text-emerald-600" : c.advisory || c.status === "NOT_EVALUATED" ? "text-slate-500" : "text-red-600")}>
              {c.status === "NOT_EVALUATED" ? "Needs signatory" : c.status.toLowerCase().replace("_", " ")}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

export async function Inspector({ id, p, identity }: { id: string; p: WorkspaceParams; identity: WriteIdentity }) {
  const found = await getContract(id, identity);
  const close = hrefFor(p, { contract: undefined, itab: "overview" });
  if (!found.ok) {
    return (
      <aside className="border-t border-slate-200 p-4 dark:border-slate-800 lg:border-l lg:border-t-0">
        <Link href={close} className="text-xs text-slate-500 underline">Close</Link>
        <p className="mt-3 text-sm text-slate-600">Contract could not be opened: {found.error.message}</p>
      </aside>
    );
  }
  const c: Contract = found.data;

  return (
    <aside aria-label="Contract inspector" className="border-t border-slate-200 p-4 dark:border-slate-800 lg:border-l lg:border-t-0">
      <div className="flex items-start justify-between gap-2">
        <h3 className="text-sm font-semibold text-slate-800 dark:text-slate-100">Contract inspector</h3>
        <Link href={close} aria-label="Close inspector" className="text-slate-400 hover:text-slate-700"><X className="h-4 w-4" /></Link>
      </div>
      <div className="mt-3 flex items-start justify-between gap-2">
        <div>
          <p className="text-base font-semibold leading-snug text-slate-900 dark:text-slate-100">{c.title}</p>
          <p className="mt-0.5 text-xs text-slate-500">{c.counterparty_name || c.counterparty_id}</p>
        </div>
        <ContractStatusBadge status={c.status} />
      </div>

      <nav aria-label="Inspector sections" className="mt-4 flex flex-wrap gap-x-4 border-b border-slate-200 text-xs dark:border-slate-800">
        {INSPECTOR_TABS.map((t) => (
          <Link key={t.key} href={hrefFor(p, { itab: t.key })} aria-current={p.itab === t.key ? "page" : undefined}
            className={cn("-mb-px border-b-2 pb-2", p.itab === t.key ? "border-amber-500 font-medium text-slate-900 dark:text-slate-100" : "border-transparent text-slate-500 hover:text-slate-800")}>
            {t.label}
          </Link>
        ))}
      </nav>

      <div className="mt-4 space-y-4">
        {p.itab === "overview" && <Overview c={c} identity={identity} />}
        {p.itab === "approvals" && <Approvals c={c} />}
        {p.itab === "clauses" && <Clauses c={c} identity={identity} />}
        {p.itab === "obligations" && <Obligations c={c} identity={identity} />}
        {p.itab === "audit" && <Audit c={c} identity={identity} />}
      </div>

      <div className="mt-5">
        <Link href={`/admin/legal/${c.contract_id}`} className="inline-flex h-9 w-full items-center justify-center rounded-md border border-slate-200 text-sm font-medium hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800">
          Open contract
        </Link>
      </div>
    </aside>
  );
}

async function Overview({ c, identity }: { c: Contract; identity: WriteIdentity }) {
  // The gate only means something for a contract on its way to execution.
  const [gate, devs] = await Promise.all([
    c.status === "APPROVED" ? getExecutionReadiness(c.contract_id, identity) : Promise.resolve(null),
    listContractDeviations(c.contract_id, identity),
  ]);
  const open = devs.ok ? devs.data.filter((d) => d.status === "OPEN" || d.status === "REJECTED").length : 0;
  return (
    <>
      {gate && (gate.ok ? <Gate r={gate.data} /> : <Unavailable what="The execution gate" message={gate.error.message} />)}
      {c.status !== "APPROVED" && open > 0 && (
        <div role="alert" className="rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-800 dark:border-red-500/30 dark:bg-red-500/10 dark:text-red-200">
          {open} open deviation{open === 1 ? "" : "s"} must be cleared before this contract can be executed.
        </div>
      )}
      <dl>
        <Row label="Legal entity" value={<span className="font-mono">{c.legal_entity_id}</span>} />
        <Row label="Jurisdiction" value={c.jurisdiction || "Not set"} />
        <Row label="Contract value" value={formatMoney(c.total_value, c.currency)} />
        <Row label="Term" value={`${formatDate(c.effective_from)} → ${c.effective_to ? formatDate(c.effective_to) : "open-ended"}`} />
        <Row label="Renewal" value={c.auto_renew ? `Auto-renews${c.renewal_notice_days != null ? `, ${c.renewal_notice_days} days' notice` : ""}` : "Manual"} />
        <Row label="Contract type" value={c.contract_type} />
        <Row label="Signature" value={c.signature_status.replace("_", " ").toLowerCase()} />
        <Row label="Document" value={c.document_hash ? `Hash ${c.document_hash.slice(0, 12)}…` : c.document_vault_id ? "In vault, no hash" : "Not recorded"} />
        <Row label="Version" value={`v${c.version}`} />
      </dl>
    </>
  );
}

function Approvals({ c }: { c: Contract }) {
  return (
    <dl>
      <Row label="Submitted by" value={c.submitted_by ?? "—"} />
      <Row label="Submitted" value={when(c.submitted_at)} />
      <Row label="Approved by" value={c.approved_by ?? "—"} />
      <Row label="Approved" value={when(c.approved_at)} />
      <Row label="Governance decision" value={c.governance_decision_id ? <span className="font-mono">{c.governance_decision_id}</span> : "—"} />
      <Row label="Signature sent" value={when(c.signature_sent_at)} />
      <Row label="Signed by (evidence)" value={c.signed_by ?? "—"} />
      <Row label="Execution recorded by" value={c.execution_recorded_by ?? "—"} />
      <Row label="Executed" value={when(c.executed_at)} />
    </dl>
  );
}

async function Clauses({ c, identity }: { c: Contract; identity: WriteIdentity }) {
  const devs = await listContractDeviations(c.contract_id, identity);
  if (!devs.ok) return <Unavailable what="Deviations" message={devs.error.message} />;
  return (
    <div className="space-y-3">
      {devs.data.length === 0 ? <p className="text-xs text-slate-500">No deviations raised against this contract.</p> : (
        <ul className="space-y-2">
          {devs.data.map((d) => (
            <li key={d.deviation_id} className="rounded-lg border border-slate-200 p-2.5 text-xs dark:border-slate-700">
              <div className="flex justify-between gap-2">
                <span className="font-medium text-slate-800 dark:text-slate-100">{d.description}</span>
                <span className={cn("shrink-0 font-semibold", d.status === "OPEN" || d.status === "REJECTED" ? "text-red-600" : "text-emerald-600")}>{d.status.toLowerCase()}</span>
              </div>
              <p className="mt-1 text-slate-500">{d.risk_level} risk · raised by {d.raised_by} · {formatDateTime(d.raised_at)}</p>
              {d.decided_by && <p className="text-slate-500">Decided by {d.decided_by}{d.decision_note ? `: ${d.decision_note}` : ""}</p>}
            </li>
          ))}
        </ul>
      )}
      <p className="text-[11px] text-slate-400">Contracts are not yet linked to clauses in the clause library, so only deviations raised here are shown.</p>
    </div>
  );
}

async function Obligations({ c, identity }: { c: Contract; identity: WriteIdentity }) {
  const res = await listObligationsPage(identity, { sourceType: "CONTRACT", sourceId: c.contract_id, limit: 50 });
  if (!res.ok) return <Unavailable what="Obligations" message={res.error.message} />;
  if (res.data.obligations.length === 0) return <p className="text-xs text-slate-500">No obligations recorded against this contract.</p>;
  return (
    <ul className="space-y-2">
      {res.data.obligations.map((o) => (
        <li key={o.obligation_id} className="rounded-lg border border-slate-200 p-2.5 text-xs dark:border-slate-700">
          <div className="flex justify-between gap-2">
            <span className="font-medium text-slate-800 dark:text-slate-100">{o.title}</span>
            <span className="shrink-0 text-slate-500">{o.status.toLowerCase().replace("_", " ")}</span>
          </div>
          <p className="mt-1 text-slate-500">Due {formatDate(o.due_date)} · {o.risk_level} risk</p>
        </li>
      ))}
    </ul>
  );
}

async function Audit({ c, identity }: { c: Contract; identity: WriteIdentity }) {
  const res = await listContractVersions(c.contract_id, identity);
  if (!res.ok) return <Unavailable what="Version history" message={res.error.message} />;
  return (
    <ol className="space-y-3 border-l border-slate-200 pl-3 dark:border-slate-700">
      {[...res.data].reverse().map((v) => (
        <li key={v.version_id} className="text-xs">
          <p className="font-medium text-slate-800 dark:text-slate-100">v{v.version_number} · {v.status.toLowerCase()}</p>
          <p className="text-slate-500">{v.change_summary}</p>
          <p className="text-slate-400">{v.created_by} · {formatDateTime(v.created_at)}</p>
        </li>
      ))}
    </ol>
  );
}
