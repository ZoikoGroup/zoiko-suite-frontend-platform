import type { Metadata } from "next";
import Link from "next/link";
import { PageHeader } from "@/components/admin/shared";
import { Empty, Facts, Notice, ReadFailure, Section, ServerConfirms, StatusPill, when } from "@/components/admin/legal-round2/ui";
import { CommandForm } from "@/components/admin/legal-round2/CommandForm";
import { listBoardResolutions } from "@/lib/api/legal";
import { listProxyDelegations } from "@/lib/api/legal-round2";
import { sessionIdentity } from "@/lib/legal-round2/session";

export const metadata: Metadata = { title: "Proxy revoke | Legal | Zoiko Suite" };

export default async function ProxyRevokePage({ searchParams }: { searchParams: Promise<{ resolution?: string }> }) {
  const { resolution } = await searchParams;
  const identity = await sessionIdentity();
  if (!identity) return <Notice tone="warning" title="Sign in again">Your session has expired.</Notice>;
  const resolutionId = (resolution ?? "").trim();

  const [resolutions, delegations] = await Promise.all([
    listBoardResolutions(identity, { legalEntityId: identity.legalEntityId }),
    resolutionId ? listProxyDelegations(identity, resolutionId) : Promise.resolve(null),
  ]);

  return (
    <div className="space-y-6">
      <PageHeader title="Proxy revoke" description="Revoke a proxy delegation on a board resolution. A revocation applies from the moment the service records it; ballots already cast under the proxy are kept." />
      <ServerConfirms />
      <Section id="res" title="Choose a resolution">
        {!resolutions.ok ? (
          <ReadFailure error={resolutions.error} what="the board resolutions" />
        ) : resolutions.data.length === 0 ? (
          <Empty>No board resolutions exist for your legal entity.</Empty>
        ) : (
          <ul className="grid gap-2 sm:grid-cols-2">
            {resolutions.data.map((r) => (
              <li key={r.resolution_id} className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 px-3 py-2 text-sm dark:border-slate-800">
                <Link href={`/admin/legal/proxy-revoke?resolution=${encodeURIComponent(r.resolution_id)}`} className="min-w-0 truncate font-medium underline" aria-current={r.resolution_id === resolutionId ? "true" : undefined}>
                  {r.resolution_number}: {r.title}
                </Link>
                <StatusPill value={r.status} />
              </li>
            ))}
          </ul>
        )}
      </Section>

      {resolutionId && (
        <Section id="proxies" title="Proxy delegations">
          {delegations && !delegations.ok ? (
            <ReadFailure error={delegations.error} what="the proxy delegations" />
          ) : !delegations?.data.proxy_delegations?.length ? (
            <Empty>No proxy has been recorded on this resolution.</Empty>
          ) : (
            <ul className="space-y-3">
              {delegations.data.proxy_delegations.map((p) => {
                const revoked = !!p.revoked_at;
                return (
                  <li key={p.delegation_id} className="space-y-3 rounded-lg border border-slate-200 p-4 dark:border-slate-800">
                    <div className="flex flex-wrap items-center gap-3">
                      <span className="font-mono text-sm font-semibold">{p.delegation_id}</span>
                      <StatusPill value={revoked ? "REVOKED" : p.verification_status} label={revoked ? "Revoked" : "Verification"} />
                      {revoked && <span className="text-sm font-semibold">Revoked</span>}
                    </div>
                    <Facts items={[["Entitlement", p.entitlement_id], ["Proxy party", p.proxy_party_id], ["Instruction", p.instruction], ["Instrument evidence", p.instrument_evidence_ref], ["Valid from", when(p.valid_from)], ["Valid to", when(p.valid_to)], ["Recorded by", p.recorded_by], ["Verified by", p.verified_by ?? undefined], ["Revoked", revoked ? `${when(p.revoked_at)} by ${p.revoked_by}` : undefined], ["Revocation reason", p.revocation_reason ?? undefined]]} />
                    {!revoked && <CommandForm commandKey="proxy.revoke" targetId={resolutionId} targetSub={p.delegation_id} />}
                  </li>
                );
              })}
            </ul>
          )}
        </Section>
      )}
    </div>
  );
}
