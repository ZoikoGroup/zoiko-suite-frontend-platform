import { Card } from "@/components/ui";
import { CommandForm } from "./CommandForm";
import { EvidenceList, Facts, Notice, StatusPill, when } from "./ui";
import type { DisputeDetail } from "@/lib/api/legal-round2";

/** One dispute: its status with reasons, the decision as the service recorded it, and the commands its status allows. */
export function DisputeCard({ d }: { d: DisputeDetail }) {
  const status = d.case_state ?? d.status;
  const decided = status === "RESOLVED";
  const latest = d.successor_decisions?.length ? Math.max(...d.successor_decisions.map((s) => s.successor_version)) : 0;
  const quarantined = d.reconciliation_status === "QUARANTINED";
  return (
    <Card className="space-y-4 p-5">
      <div className="flex flex-wrap items-center gap-3">
        <h3 className="font-mono text-sm font-semibold">{d.dispute_id}</h3>
        <StatusPill value={status} label="Dispute status" />
        {d.outcome_code && <StatusPill value={d.outcome_code} label="Outcome" />}
        <span className="text-xs text-slate-500">Version {d.row_version}</span>
      </div>
      <Facts
        items={[
          ["Disputed scope", d.disputed_scope],
          ["Raised", `${when(d.raised_at) ?? ""} by ${d.raised_by}`],
          ["Raised against obligation revision", d.obligation_revision],
          ["Reason", d.reason],
          ["Counterparty position", d.counterparty_position],
          ["Escalation reason", d.escalation_reason],
          ["Withdrawn", d.withdrawn_at ? `${when(d.withdrawn_at)} by ${d.withdrawn_by}: ${d.withdrawal_reason ?? ""}` : undefined],
        ]}
      />
      <EvidenceList refs={d.evidence_refs} label="Dispute evidence" />

      {quarantined && (
        <Notice tone="warning" title="Quarantined legacy case">
          This case could not be mapped to the decision taxonomy. It cannot be decided here: it needs a supervised reconciliation on the Reconciliation screen.
        </Notice>
      )}

      {(decided || d.outcome_code) && (
        <div className="space-y-3 rounded-lg border border-slate-200 p-4 dark:border-slate-800">
          <h4 className="text-sm font-semibold">Decision as recorded by the service</h4>
          <Facts
            items={[
              ["Outcome", d.outcome_code],
              ["Rule (policy) version", d.policy_version],
              ["Decision date", d.decision_date],
              ["Effective date", d.effective_date],
              ["Scope decided", d.resolution_scope],
              ["Decided", d.resolved_at ? `${when(d.resolved_at)} by ${d.resolved_by}` : undefined],
              ["Reason", d.resolution],
              ["Decision model", d.decision_model === 1 ? "Decided before the current rules; facts shown as recorded then" : d.decision_model === 2 ? "Decided under the current rules" : undefined],
            ]}
          />
          {!!d.scope_items?.length && (
            <ul className="list-disc space-y-0.5 pl-5 text-sm">
              {d.scope_items.map((s) => <li key={s.issue}><strong>{s.issue}</strong>: {s.reason}</li>)}
            </ul>
          )}
          <EvidenceList refs={d.resolution_evidence_refs} label="Decision evidence" />
          <EvidenceList refs={d.remedy_command_refs} label="Remedy command references (recorded, never applied here)" />
          <p className="text-xs text-slate-500">A decision closes the case only. It does not complete, waive or correct the obligation or change its due date: any remedy is a separate command approved by someone else.</p>
        </div>
      )}

      {!!d.successor_decisions?.length && (
        <div className="space-y-2">
          <h4 className="text-sm font-semibold">Successor decisions (append-only, oldest first)</h4>
          <ol className="space-y-2">
            {d.successor_decisions.map((s) => (
              <li key={s.successor_version} className="rounded-lg border border-slate-200 p-3 text-sm dark:border-slate-800">
                <p className="font-medium">Version {s.successor_version} supersedes version {s.supersedes_version}: <StatusPill value={s.outcome_code} /></p>
                <Facts items={[["Reason", s.reason], ["Rule version", s.policy_version], ["Decision date", s.decision_date], ["Effective date", s.effective_date], ["Scope", s.resolution_scope], ["Recorded", s.recorded_at ? `${when(s.recorded_at)} by ${s.adjudicator_id ?? ""}` : undefined]]} />
                <EvidenceList refs={s.evidence_refs} />
                <EvidenceList refs={s.remedy_command_refs} label="Remedy references" />
              </li>
            ))}
          </ol>
        </div>
      )}

      {!!d.history?.length && (
        <details>
          <summary className="cursor-pointer text-sm font-semibold">History ({d.history.length})</summary>
          <ol className="mt-2 space-y-1 text-sm">
            {d.history.map((h) => (
              <li key={h.seq} className="text-slate-700 dark:text-slate-300">
                {when(h.occurred_at)}: {h.from_status ? `${h.from_status} → ` : ""}{h.to_status} by {h.actor_id}{h.note ? `, ${h.note}` : ""}
              </li>
            ))}
          </ol>
        </details>
      )}

      {!quarantined && (
        <div className="space-y-2">
          {status === "OPEN" && <CommandForm commandKey="dispute.start_review" targetId={d.dispute_id} version={d.row_version} />}
          {status === "IN_REVIEW" && <CommandForm commandKey="dispute.escalate" targetId={d.dispute_id} version={d.row_version} />}
          {(status === "IN_REVIEW" || status === "ESCALATED") && <CommandForm commandKey="dispute.resolve" targetId={d.dispute_id} version={d.row_version} />}
          {(status === "OPEN" || status === "IN_REVIEW" || status === "ESCALATED") && <CommandForm commandKey="dispute.withdraw" targetId={d.dispute_id} version={d.row_version} />}
          {decided && <CommandForm commandKey="dispute.successor" targetId={d.dispute_id} version={d.row_version} initial={{ supersedes_version: String(latest) }} />}
        </div>
      )}
    </Card>
  );
}
