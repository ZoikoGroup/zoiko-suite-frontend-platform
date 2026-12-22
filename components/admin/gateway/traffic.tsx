// The Gateway page's "Live traffic" tab: gateway-auth-svc's own read-only
// query surface (:8192) in one place — the recent refusals (with each
// decision's full record), the tenant's traffic counters, the rate-limit
// buckets and the API versions it admits. Everything is one replica's memory:
// the tab says so, and fleet history stays in SIEM and Grafana.

import type { ReactNode } from "react";
import { Gauge, ShieldAlert } from "lucide-react";
import { Badge } from "@/components/ui";
import { formatDateTime } from "@/lib/format";
import { DetailDrawer, DrawerFacts, DrawerNote, RegisterBody, RegisterTable, RegisterToolbar, RowLink, TwoLine } from "@/components/admin/console";
import {
  adminConfigured,
  getGatewayDecision,
  getRateLimitState,
  getRouteVersions,
  getTenantUsage,
  listDeniedRequests,
  type GatewayDecision,
  type RateLimitState,
} from "@/lib/api/gateway-admin";
import { DENIAL_REASONS } from "@/lib/api/gateway-auth";

type Query = Record<string, string>;

const UUIDISH = /^[0-9a-z][0-9a-z-]{15,}$/i;

function href(q: Query): string {
  const qs = new URLSearchParams(Object.entries(q).filter(([, v]) => v)).toString();
  return qs ? `/admin/gateway?${qs}` : "/admin/gateway";
}

function tone(status: number): "danger" | "warning" | "info" {
  return status === 403 ? "danger" : status === 401 ? "info" : "warning";
}

function Mini({ title, children, testId }: { title: string; children: ReactNode; testId?: string }) {
  return (
    <section className="rounded-lg border border-slate-200 p-3 text-[12.5px] dark:border-slate-700" data-testid={testId}>
      <h3 className="mb-1.5 font-semibold text-navy-950 dark:text-slate-100">{title}</h3>
      {children}
    </section>
  );
}

function bucket(r: { ok: true; data: RateLimitState } | { ok: false; error: { message: string } }): ReactNode {
  if (!r.ok) return <span className="text-amber-700 dark:text-amber-300">{r.error.message}</span>;
  if (!r.data.enabled) return "off on this replica";
  return `${Math.floor(r.data.remaining_tokens ?? 0)} of ${r.data.burst} left · refills ${r.data.tokens_per_second}/s`;
}

/** Filter the replica's refusals by the search box: a decision id, code, path or principal. */
export function matchDenied(rows: GatewayDecision[], needle: string): GatewayDecision[] {
  const n = needle.trim().toLowerCase();
  if (!n) return rows;
  return rows.filter((d) => [d.decision_id, d.outcome, d.code, d.path, d.principal_id, d.client_key, d.correlation_id].some((v) => (v ?? "").toLowerCase().includes(n)));
}

export async function TrafficRegister({ q, tenantId }: { q: Query; tenantId: string }) {
  const cfg = await adminConfigured();
  if (!cfg.ok) {
    return (
      <div className="p-5 text-[13px] text-slate-600 dark:text-slate-300" data-testid="gw-traffic-off">
        The gateway&apos;s query surface is not connected to this console: {cfg.reason}. Point ZOIKO_GATEWAY_ADMIN_TOKEN_FILE at the file holding gateway-auth-svc&apos;s admin token
        (GATEWAY_ADMIN_TOKEN_FILE on the gateway) to read its recent decisions here.
      </div>
    );
  }
  const scope = q.scope === "all" ? "all" : "tenant";
  const [denied, usage, versions, tenantBucket] = await Promise.all([
    listDeniedRequests(scope === "tenant" ? tenantId : undefined, 500),
    getTenantUsage(tenantId),
    getRouteVersions(),
    getRateLimitState("tenant", tenantId),
  ]);
  const rows = denied.ok ? matchDenied(denied.data, q.q ?? "") : [];

  // The drawer: a row picked from the list, else a decision id typed into the
  // search that is not in the list (looked up directly).
  let selected: GatewayDecision | undefined = q.id ? (denied.ok ? denied.data.find((d) => d.decision_id === q.id) : undefined) : undefined;
  let lookupMiss: string | null = null;
  const typedId = (q.q ?? "").trim();
  if (!selected && (q.id || (typedId && UUIDISH.test(typedId) && rows.length === 0))) {
    const r = await getGatewayDecision(q.id || typedId);
    if (r.ok) selected = r.data;
    else lookupMiss = r.error.status === 404 ? "No decision with that id in this replica's recent window. Older decisions are in SIEM and the logs." : r.error.message;
  }
  const clientBucket = selected ? await getRateLimitState("client", selected.client_key) : null;
  const keep = { tab: "traffic", q: q.q ?? "", scope: q.scope ?? "" };
  // The reason a caller sees (X-Auth-Denial-Reason) is the decision's outcome; code is the problem class.
  const reason = selected ? DENIAL_REASONS.find((r) => r.code === selected!.outcome) ?? DENIAL_REASONS.find((r) => r.code === selected!.code) : undefined;

  const drawer = selected && (
    <DetailDrawer
      heading="Gateway decision"
      closeHref={href(keep)}
      icon={ShieldAlert}
      title={selected.outcome}
      subtitle={`${selected.method} ${selected.path}`}
      status={{ label: String(selected.status), tone: tone(selected.status) }}
    >
      <DrawerFacts
        items={[
          { label: "When", value: formatDateTime(selected.at) },
          { label: "Problem code", value: selected.code },
          { label: "Principal", value: selected.principal_id || "— (no verified identity)" },
          { label: "Tenant", value: selected.tenant_id || "—" },
          { label: "Client", value: selected.client_key },
          { label: "API version", value: selected.api_version || "—" },
          { label: "Correlation", value: selected.correlation_id ? <code className="text-[11px]">{selected.correlation_id}</code> : "—" },
          { label: "Decision id", value: <code className="text-[11px]">{selected.decision_id}</code> },
          { label: "Client's rate bucket", value: clientBucket ? bucket(clientBucket) : "—" },
        ]}
      />
      {selected.detail && <DrawerNote>{selected.detail}</DrawerNote>}
      {reason && (
        <DrawerNote>
          <strong className="text-navy-950 dark:text-slate-100">What to do.</strong> {reason.fix}{" "}
          <a href={href({ tab: "reasons", id: reason.code })} className="text-blue-600 hover:underline dark:text-blue-300">
            More on {reason.code}
          </a>
        </DrawerNote>
      )}
    </DetailDrawer>
  );

  return (
    <RegisterBody drawer={drawer}>
      <div className="grid grid-cols-1 gap-3 px-4 pt-4 md:grid-cols-3" data-testid="gw-traffic-facts">
        <Mini title="Your tenant on this replica" testId="gw-usage">
          {!usage.ok ? (
            <span className="text-amber-700 dark:text-amber-300">{usage.error.message}</span>
          ) : !usage.data ? (
            "No traffic from your tenant has reached this replica since it started."
          ) : (
            <>
              <p>
                <span className="font-semibold">{usage.data.allowed}</span> allowed · <span className="font-semibold">{usage.data.denied}</span> refused ·{" "}
                <span className="font-semibold">{usage.data.rate_limited}</span> rate-limited · <span className="font-semibold">{usage.data.shed}</span> shed
              </p>
              <p className="text-slate-500">since {formatDateTime(usage.data.since)}</p>
            </>
          )}
        </Mini>
        <Mini title="Rate limits" testId="gw-rate">
          <p>Tenant bucket: {bucket(tenantBucket)}</p>
          <p className="text-slate-500">Open a refusal to see its client&apos;s bucket.</p>
        </Mini>
        <Mini title="What the gateway admits" testId="gw-versions">
          {!versions.ok ? (
            <span className="text-amber-700 dark:text-amber-300">{versions.error.message}</span>
          ) : (
            <>
              <p>API versions: {versions.data.supported_versions.length ? versions.data.supported_versions.join(", ") : "any (no version check)"}</p>
              <p>
                Bodies up to {Math.round(versions.data.max_body_bytes / 1024)} KiB{versions.data.compressed_bodies ? `, compressed up to ${Math.round(versions.data.max_compressed_body_size / 1024)} KiB` : ", uncompressed only"}
              </p>
            </>
          )}
        </Mini>
      </div>
      <RegisterToolbar
        action="/admin/gateway"
        keep={{ tab: "traffic", scope: q.scope ?? "" }}
        search={{ name: "q", value: q.q ?? "", placeholder: "Paste a decision id, or search code, path or principal…", announce: `${rows.length} refusals` }}
        filters={[{ name: "scope", allLabel: "Your tenant", options: [["all", "All tenants"]] as const, value: q.scope ?? "" }]}
        clearHref={q.q || q.scope ? href({ tab: "traffic" }) : undefined}
      />
      {!denied.ok ? (
        <p className="px-5 py-8 text-[13px] text-amber-800 dark:text-amber-200" data-testid="gw-traffic-error">The recent refusals could not be read: {denied.error.message}.</p>
      ) : (
        <>
          {lookupMiss && <p className="px-5 pb-2 text-[12.5px] text-amber-800 dark:text-amber-200">{lookupMiss}</p>}
          <RegisterTable
            columns={[{ label: "When" }, { label: "Refusal" }, { label: "Request" }, { label: "Who" }]}
            rows={rows.map((d) => {
              const open = href({ ...keep, id: d.decision_id });
              return {
                key: d.decision_id,
                href: open,
                selected: d.decision_id === selected?.decision_id,
                cells: [
                  formatDateTime(d.at),
                  <span key="code" className="inline-flex items-center gap-1.5">
                    <Badge tone={tone(d.status)}>{d.status}</Badge>
                    <RowLink href={open}>{d.outcome}</RowLink>
                  </span>,
                  <TwoLine key="req" primary={`${d.method} ${d.path}`} secondary={d.api_version ? `version ${d.api_version}` : undefined} />,
                  <TwoLine key="who" primary={d.principal_id || "no verified identity"} secondary={d.client_key} />,
                ],
              };
            })}
            empty={
              <span>
                {q.q ? "No recent refusal matches." : "No refusal in this replica's recent window."} <Gauge className="ml-1 inline h-3.5 w-3.5" /> Only this replica&apos;s memory is
                shown; fleet history is in SIEM.
              </span>
            }
            maxRows={10}
          />
        </>
      )}
    </RegisterBody>
  );
}
