import type { Metadata } from "next";
import { PageHeader } from "@/components/admin/shared";
import { Empty, Facts, Notice, ReadFailure, Section, ServerConfirms, StatusPill, when } from "@/components/admin/legal-round2/ui";
import { CommandForm } from "@/components/admin/legal-round2/CommandForm";
import { CONTAINMENT_SERVICES } from "@/lib/legal-round2/commands";
import { containmentHistory, listContainment, type ContainmentSwitch } from "@/lib/api/legal-round2";
import { classifyRefusal } from "@/lib/legal-round2/errors";
import { sessionIdentity } from "@/lib/legal-round2/session";

export const metadata: Metadata = { title: "Containment | Legal | Zoiko Suite" };

const label = (c: string) => c.replace(/_/g, " ").toLowerCase();

export default async function ContainmentPage() {
  const identity = await sessionIdentity();
  if (!identity) return <Notice tone="warning" title="Sign in again">Your session has expired.</Notice>;

  const results = await Promise.all(
    CONTAINMENT_SERVICES.map(async (s) => {
      const list = await listContainment(identity, s.svc);
      const history = new Map<string, Awaited<ReturnType<typeof containmentHistory>>>();
      if (list.ok) {
        const live = list.data.filter((w) => w.status === "PROPOSED" || w.status === "ENGAGED").slice(0, 6);
        await Promise.all(live.map(async (w) => history.set(w.switch_id, await containmentHistory(identity, s.svc, w.switch_id))));
      }
      return { ...s, list, history };
    }),
  );

  return (
    <div className="space-y-6">
      <PageHeader
        title="Containment switches"
        description="Emergency switches that block one command class for your legal entity. A switch never relaxes a gate; lifting one needs evidence, an independent review and a backlog reconciliation."
      />
      <ServerConfirms />
      <Notice title="What a blocked command looks like">
        While a switch is ENGAGED, the service refuses its command class with <strong>423 containment_active</strong> and nothing changes. If the service cannot read its switches it refuses with <strong>503 containment_unavailable</strong> (default deny). Both are shown as refusals on the forms elsewhere, never as success.
      </Notice>

      {results.map(({ svc, label: name, classes, list, history }) => {
        const switches: ContainmentSwitch[] = list.ok ? list.data : [];
        const engaged = switches.filter((w) => w.status === "ENGAGED");
        const refusal = !list.ok ? classifyRefusal(list.error) : null;
        return (
          <Section key={svc} id={`sw-${svc}`} title={name} subtitle={`Command classes: ${classes.map(label).join(", ")}`}>
            {!list.ok ? (
              <>
                {refusal?.kind === "containment_unavailable" && <Notice tone="danger" title="containment_unavailable">This service cannot read its containment state and refuses its commands by default.</Notice>}
                <ReadFailure error={list.error} what={`${name} switches`} action="CONTAINMENT_SWITCH_READ" />
              </>
            ) : (
              <>
                {engaged.length > 0 ? (
                  <Notice tone="danger" title={`Blocking now: ${engaged.map((w) => label(w.command_class)).join(", ")}`}>
                    These commands are refused for your legal entity (423 containment_active) until each switch is restored.
                  </Notice>
                ) : (
                  <Notice tone="success" title="No switch is engaged">As far as this service reports, none of its command classes is blocked.</Notice>
                )}
                {switches.length === 0 && <Empty>No switch has ever been requested for your legal entity here.</Empty>}
                <ul className="space-y-3">
                  {switches.map((w) => {
                    const h = history.get(w.switch_id);
                    return (
                      <li key={w.switch_id} className="space-y-3 rounded-lg border border-slate-200 p-4 dark:border-slate-800">
                        <div className="flex flex-wrap items-center gap-3">
                          <span className="font-mono text-sm font-semibold">{w.switch_id}</span>
                          <StatusPill value={w.status} label="Switch status" />
                          <span className="text-sm">{label(w.command_class)}</span>
                          {w.overdue_review && <span className="rounded bg-amber-100 px-2 py-0.5 text-xs font-semibold text-amber-900">Review overdue: still blocking</span>}
                          <span className="text-xs text-slate-500">Version {w.row_version ?? "unknown"}</span>
                        </div>
                        <Facts items={[["Purpose", w.purpose], ["Requested by", w.requested_by], ["Approved by", w.approved_by ?? undefined], ["Review deadline", when(w.expires_at)], ["Evidence", w.evidence_ref as string | undefined], ["Review", w.review_ref as string | undefined], ["Reviewed by", w.reviewed_by as string | undefined], ["Reconciliation", w.reconciliation_ref as string | undefined], ["Restored by", w.restored_by as string | undefined]]} />
                        {h && (h.ok ? (
                          <details>
                            <summary className="cursor-pointer text-sm font-semibold">Audit trail ({h.data.length})</summary>
                            <ol className="mt-2 space-y-1 text-xs">{h.data.map((e, i) => <li key={i} className="font-mono">{JSON.stringify(e)}</li>)}</ol>
                          </details>
                        ) : <ReadFailure error={h.error} what="the audit trail" action="CONTAINMENT_SWITCH_READ" />)}
                        <div className="space-y-2">
                          {w.status === "PROPOSED" && (
                            <>
                              <CommandForm commandKey={`containment.${svc}.approve`} targetId={w.switch_id} version={w.row_version} />
                              <CommandForm commandKey={`containment.${svc}.cancel`} targetId={w.switch_id} version={w.row_version} />
                            </>
                          )}
                          {w.status === "ENGAGED" && (
                            <>
                              <CommandForm commandKey={`containment.${svc}.review`} targetId={w.switch_id} version={w.row_version} />
                              <CommandForm commandKey={`containment.${svc}.restore`} targetId={w.switch_id} version={w.row_version} />
                            </>
                          )}
                        </div>
                      </li>
                    );
                  })}
                </ul>
                <CommandForm commandKey={`containment.${svc}.propose`} />
              </>
            )}
          </Section>
        );
      })}
    </div>
  );
}
