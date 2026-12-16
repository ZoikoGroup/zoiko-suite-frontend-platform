import { cookies } from "next/headers";
import { CloudOff, ShieldCheck, FileCheck, AlertTriangle, ShieldAlert } from "lucide-react";
import { PanelEmptyState } from "@/components/admin/shared";
import { SESSION_COOKIE, decodeSession } from "@/lib/auth";
import {
  listFilingRequirements,
  listComplianceEvaluations,
  listComplianceStatusRecords,
  listComplianceGaps,
  COMPLIANCE_DOMAIN_CODES,
  COMPLIANCE_STATUS_CODES,
  EVIDENCE_SUFFICIENCY_STATES,
  listEscalatedExceptions,
  type FilingRequirement,
  type ComplianceEvaluation,
  type ComplianceStatusRecord,
  type ComplianceGap,
  type EscalatedException,
} from "@/lib/api/compliance";
import { RowActions } from "@/components/admin/shared/RowActions";
import { CreateRecordForm } from "@/components/admin/intelligence/CreateRecordForm";
import { opts, type FieldSpec } from "@/components/admin/intelligence/create-state";
import { loadJurisdictionOptions } from "@/components/admin/tax/jurisdiction-options";
import { createComplianceGapAction } from "@/app/admin/compliance/gap-actions";
import { createComplianceStatusAction } from "@/app/admin/compliance/status-actions";

// The recorded status of each compliance domain (Doc 04 §13.1). Every value is
// the reader's; the service's own codes are offered, nothing is preselected.
const STATUS_FIELDS: FieldSpec[] = [
  { name: "domain_code", label: "Compliance domain", kind: "select", required: true, options: opts(...COMPLIANCE_DOMAIN_CODES) },
  { name: "status_code", label: "Status", kind: "select", required: true, options: opts(...COMPLIANCE_STATUS_CODES) },
  { name: "evidence_sufficiency_state", label: "Evidence", kind: "select", required: true, options: opts(...EVIDENCE_SUFFICIENCY_STATES) },
  { name: "evaluated_at", label: "Evaluated at (UTC)", kind: "datetime-local", required: true },
  { name: "status_reason", label: "Reason", kind: "textarea", required: true },
];

export async function FilingTrackerPanel() {
  const store = await cookies();
  const session = decodeSession(store.get(SESSION_COOKIE)?.value);
  if (!session) return <PanelEmptyState icon={ShieldAlert} tone="warning" label="No active session" hint="Sign in to view filing requirements." />;

  const identity = { principalId: session.principalId, tenantId: session.tenantId, legalEntityId: session.legalEntityId };
  const res = await listFilingRequirements(identity);
  if (!res.ok) return <PanelEmptyState icon={CloudOff} tone="warning" label="filing-tracker-svc unavailable" hint={res.error.message} />;

  const requirements: FilingRequirement[] = res.ok ? res.data : [];

  return (
    <div className="space-y-4">
      {requirements.length === 0 ? (
        <PanelEmptyState icon={FileCheck} label="No statutory filing requirements tracked" hint="Filing requirements created in filing-tracker-svc will appear here." />
      ) : (
        <div className="overflow-hidden rounded-lg border border-slate-200 dark:border-slate-800">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 dark:bg-slate-800/60">
              <tr>
                {["Filing Type", "Authority", "Due Date", "Period", "Status"].map((h) => (
                  <th key={h} className="px-4 py-2.5 text-left text-xs font-semibold text-slate-500 dark:text-slate-400">{h}</th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {requirements.map((r) => (
                <tr key={r.filing_id} className="hover:bg-slate-50/60 dark:hover:bg-slate-800/40 transition-colors">
                  <td className="px-4 py-3 font-medium text-slate-800 dark:text-slate-200">{r.filing_type}</td>
                  <td className="px-4 py-3 text-xs text-slate-500 dark:text-slate-400">{r.filing_authority}</td>
                  <td className="px-4 py-3 text-xs font-semibold text-slate-700 dark:text-slate-300">{r.due_date?.slice(0, 10)}</td>
                  <td className="px-4 py-3 text-xs text-slate-500">{r.period_key}</td>
                  <td className="px-4 py-3 text-xs font-bold text-emerald-600">{r.status}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

export async function StatusAndEscalationPanel() {
  const store = await cookies();
  const session = decodeSession(store.get(SESSION_COOKIE)?.value);
  if (!session) return <PanelEmptyState icon={ShieldAlert} tone="warning" label="No active session" hint="Sign in to view compliance status & escalations." />;

  const identity = { principalId: session.principalId, tenantId: session.tenantId, legalEntityId: session.legalEntityId };
  const [statusRes, evalRes, excRes, gapRes, jurisdictions] = await Promise.all([
    listComplianceStatusRecords(identity),
    listComplianceEvaluations(identity),
    listEscalatedExceptions(identity),
    listComplianceGaps(identity),
    loadJurisdictionOptions(),
  ]);

  // Each section reports its own failed read: a failed evaluations read must not
  // hide the gaps and exceptions, which come from separate reads.
  const statuses: ComplianceStatusRecord[] = statusRes.ok ? statusRes.data : [];
  const evaluations: ComplianceEvaluation[] = evalRes.ok ? evalRes.data : [];
  const exceptions: EscalatedException[] = excRes.ok ? excRes.data : [];

  const gaps: ComplianceGap[] = gapRes.ok ? gapRes.data : [];
  const gapFields: FieldSpec[] = [
    {
      name: "jurisdiction_id",
      label: "Jurisdiction",
      kind: "select",
      required: true,
      options: jurisdictions.ok ? jurisdictions.items.map((j) => ({ value: j.id, label: `${j.code} — ${j.name}` })) : [],
      hint: jurisdictions.ok ? undefined : `The jurisdiction register could not be read: ${jurisdictions.error}`,
    },
    { name: "domain_name", label: "Compliance domain", kind: "text", required: true },
    { name: "gap_type", label: "Gap type", kind: "text", required: true },
    { name: "severity", label: "Severity", kind: "select", options: opts("LOW", "MEDIUM", "HIGH", "CRITICAL") },
    { name: "source_reference", label: "Source reference", kind: "text" },
    { name: "description", label: "Description", kind: "textarea" },
    { name: "remediation_plan", label: "Remediation plan", kind: "textarea" },
  ];

  return (
    <div className="space-y-6">
      <div className="space-y-3">
        <h3 className="text-xs font-semibold uppercase tracking-widest text-slate-400 dark:text-slate-500">
          Compliance Status by Domain ({statuses.length})
        </h3>
        <CreateRecordForm
          title="Record compliance status"
          description="compliance-status-svc records the domain's status for your legal entity at version 1; each update bumps the version."
          fields={STATUS_FIELDS}
          action={createComplianceStatusAction}
          submitLabel="Record status"
        />
        {!statusRes.ok ? (
          <PanelEmptyState icon={CloudOff} tone="warning" label="compliance-status-svc status records could not be read" hint={statusRes.error.message} />
        ) : statuses.length === 0 ? (
          <PanelEmptyState icon={ShieldCheck} label="No compliance status recorded" hint="Status records from compliance-status-svc will appear here." />
        ) : (
          <div className="overflow-hidden rounded-lg border border-slate-200 dark:border-slate-800">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 dark:bg-slate-800/60">
                <tr>
                  {["Domain", "Status", "Evidence", "Reason", "Evaluated", "Version", "Actions"].map((h) => (
                    <th key={h} className="px-4 py-2.5 text-left text-xs font-semibold text-slate-500 dark:text-slate-400">{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {statuses.map((cs) => (
                  <tr key={cs.compliance_status_id}>
                    <td className="px-4 py-3 text-xs font-medium text-slate-800 dark:text-slate-200">
                      {cs.domain_code}
                      <span className="block font-mono text-[10px] font-normal text-slate-400">{cs.compliance_status_id}</span>
                    </td>
                    <td className="px-4 py-3 text-xs font-semibold">{cs.status_code}</td>
                    <td className="px-4 py-3 text-xs">{cs.evidence_sufficiency_state}</td>
                    <td className="px-4 py-3 text-xs text-slate-500">{cs.status_reason}</td>
                    <td className="px-4 py-3 text-xs text-slate-500">{cs.evaluated_at?.slice(0, 16).replace("T", " ")}</td>
                    <td className="px-4 py-3 text-xs">{cs.version}</td>
                    <td className="px-4 py-3 min-w-[160px]">
                      <RowActions actions={["compliance-status.update"]} recordId={cs.compliance_status_id} status={cs.status_code} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <div>
        <h3 className="mb-3 text-xs font-semibold uppercase tracking-widest text-slate-400 dark:text-slate-500">
          Compliance Status Evaluations ({evaluations.length})
        </h3>
        {!evalRes.ok ? (
          <PanelEmptyState icon={CloudOff} tone="warning" label="compliance-status-svc evaluations could not be read" hint={evalRes.error.message} />
        ) : evaluations.length === 0 ? (
          <PanelEmptyState icon={ShieldCheck} label="No status evaluations recorded" hint="Evaluations from compliance-status-svc will appear here." />
        ) : (
          <div className="overflow-hidden rounded-lg border border-slate-200 dark:border-slate-800">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 dark:bg-slate-800/60">
                <tr>
                  {["Domain", "Overall Status", "Health score", "Overdue / Open exceptions"].map((h) => (
                    <th key={h} className="px-4 py-2.5 text-left text-xs font-semibold text-slate-500 dark:text-slate-400">{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {evaluations.map((ev) => (
                  <tr key={ev.status_id} className="hover:bg-slate-50/60 dark:hover:bg-slate-800/40 transition-colors">
                    <td className="px-4 py-3 text-xs text-slate-600">{ev.domain_name}</td>
                    <td className="px-4 py-3 text-xs font-semibold text-emerald-600">{ev.overall_status}</td>
                    <td className="px-4 py-3 text-xs font-bold">{Math.round(ev.health_score)}%</td>
                    <td className="px-4 py-3 text-xs text-slate-500">
                      {ev.overdue_obligations} / {ev.open_exceptions}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <div className="space-y-3">
        <h3 className="text-xs font-semibold uppercase tracking-widest text-slate-400 dark:text-slate-500">
          Compliance Gaps ({gaps.length})
        </h3>
        <CreateRecordForm
          title="Record a compliance gap"
          description="compliance-status-svc opens the gap as OPEN for your legal entity."
          fields={gapFields}
          action={createComplianceGapAction}
          submitLabel="Record gap"
        />
        {!gapRes.ok ? (
          <PanelEmptyState icon={CloudOff} tone="warning" label="compliance-status-svc gaps could not be read" hint={gapRes.error.message} />
        ) : gaps.length === 0 ? (
          <PanelEmptyState icon={ShieldCheck} label="No compliance gaps recorded" hint="Gaps recorded in compliance-status-svc will appear here." />
        ) : (
          <div className="overflow-hidden rounded-lg border border-slate-200 dark:border-slate-800">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 dark:bg-slate-800/60">
                <tr>
                  {["Gap", "Domain", "Severity", "Status", "Actions"].map((h) => (
                    <th key={h} className="px-4 py-2.5 text-left text-xs font-semibold text-slate-500 dark:text-slate-400">{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {gaps.map((g) => (
                  <tr key={g.gap_id}>
                    <td className="px-4 py-3 text-xs font-medium text-slate-800 dark:text-slate-200">
                      {g.gap_type}
                      <span className="block font-mono text-[10px] font-normal text-slate-400">{g.gap_id}</span>
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-500">{g.domain_name}</td>
                    <td className="px-4 py-3 text-xs">{g.severity}</td>
                    <td className="px-4 py-3 text-xs font-medium">{g.status}</td>
                    <td className="px-4 py-3 min-w-[160px]">
                      <RowActions actions={["compliance-gap.resolve"]} recordId={g.gap_id} status={g.status} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <div>
        <h3 className="mb-3 text-xs font-semibold uppercase tracking-widest text-slate-400 dark:text-slate-500">
          Escalated Exceptions ({exceptions.length})
        </h3>
        {!excRes.ok ? (
          <PanelEmptyState icon={CloudOff} tone="warning" label="exception-escalation-svc could not be read" hint={excRes.error.message} />
        ) : exceptions.length === 0 ? (
          <PanelEmptyState icon={AlertTriangle} label="No escalated exceptions open" hint="Exceptions in exception-escalation-svc will appear here." />
        ) : (
          <div className="overflow-hidden rounded-lg border border-slate-200 dark:border-slate-800">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 dark:bg-slate-800/60">
                <tr>
                  {["Type", "Linked to", "Severity", "Status", "Actions"].map((h) => (
                    <th key={h} className="px-4 py-2.5 text-left text-xs font-semibold text-slate-500 dark:text-slate-400">{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {exceptions.map((ex) => (
                  <tr key={ex.exception_case_id} className="hover:bg-slate-50/60 dark:hover:bg-slate-800/40 transition-colors">
                    <td className="px-4 py-3 font-medium text-slate-800 dark:text-slate-200">{ex.exception_type}</td>
                    <td className="px-4 py-3 text-xs text-slate-500">
                      {ex.linked_object_type} <span className="font-mono">{ex.linked_object_id}</span>
                    </td>
                    <td className="px-4 py-3 text-xs font-bold text-red-500">{ex.severity_level}</td>
                    <td className="px-4 py-3 text-xs font-medium text-slate-600">{ex.case_status}</td>
                    <td className="px-4 py-3 min-w-[160px]">
                      <RowActions
                        actions={["exception.investigate", "exception.escalate", "exception.record-escalation", "exception.resolve", "exception.close"]}
                        recordId={ex.exception_case_id}
                        status={ex.case_status}
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
