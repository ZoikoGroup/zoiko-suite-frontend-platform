import type { Metadata } from "next";
import { randomUUID } from "node:crypto";
import Link from "next/link";
import { Plus, Snowflake } from "lucide-react";
import { cn } from "@/lib/utils";
import { PageHeader } from "@/components/admin/shared";
import { ButtonLink, ConsolePanel, ControlsFooter, LifecycleStrip, RegisterCard } from "@/components/admin/console";
import { SignInAgain } from "@/components/admin/authorization/kit";
import { EngageHoldForm, RecordPolicyForm, ResolveForm } from "@/components/admin/retention/RetentionForms";
import { currentSession } from "@/lib/authz-inbox";
import { explainRetentionError } from "@/lib/api/retention";
import { summariseRetention } from "@/lib/api/retention-summary";
import {
  BASE,
  LIST_LIMIT,
  TABS,
  filterHolds,
  filterPolicies,
  href,
  loadRetention,
  pageOf,
  tabOf,
  type Query,
} from "@/components/admin/retention/console/data";
import { RetentionKpis, RetentionPanels } from "@/components/admin/retention/console/overview";
import { HoldTable, RegisterFilters, RegisterPage, RuleTable } from "@/components/admin/retention/console/register";
import { HoldDrawer, RuleDrawer } from "@/components/admin/retention/console/drawer";

export const metadata: Metadata = { title: "Retention & Holds | Zoiko Suite" };

function Unavailable({ what, message }: { what: string; message: string }) {
  return (
    <div className="rounded-xl border border-amber-200 bg-amber-50/70 px-4 py-3 text-[12.5px] text-amber-900 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200">
      <span className="font-semibold">{what} could not be read.</span> {message}
    </div>
  );
}

export default async function RetentionPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const params = await searchParams;
  const query: Query = Object.fromEntries(Object.entries(params).map(([k, v]) => [k, Array.isArray(v) ? v[0] : v]));
  const tab = tabOf(query);
  query.tab = tab === "holds" ? undefined : tab;

  const current = await currentSession();
  if (!current) {
    return (
      <div className="mx-auto max-w-3xl rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
        <SignInAgain returnTo={BASE} />
      </div>
    );
  }

  const identity = current.identity;
  const data = await loadRetention(identity);
  const holds = data.holds.data;
  const policies = data.policies.data;
  const summary = holds && policies ? summariseRetention(holds, policies) : null;
  const { page, size } = pageOf(query);

  const heldRows = holds && tab === "holds" ? filterHolds(holds, query) : [];
  const ruleRows = policies && tab === "rules" ? filterPolicies(policies, query) : [];
  const rows = tab === "holds" ? heldRows : ruleRows;
  const slice = rows.slice((page - 1) * size, page * size);

  // The first row opens in the inspector, unless the reader closed it.
  const selectedId = query.id ?? (query.drawer !== "closed" ? (slice[0] as { legal_hold_id?: string; retention_policy_id?: string } | undefined)?.[tab === "holds" ? "legal_hold_id" : "retention_policy_id"] : undefined);
  const openHold = tab === "holds" && selectedId ? holds?.find((h) => h.legal_hold_id === selectedId) : undefined;
  const openRule = tab === "rules" && selectedId ? policies?.find((p) => p.retention_policy_id === selectedId) : undefined;
  const correlationId = randomUUID();
  const drawer = openHold ? (
    <HoldDrawer hold={openHold} query={query} correlationId={correlationId} />
  ) : openRule ? (
    <RuleDrawer rule={openRule} query={query} />
  ) : null;

  const panel = query.panel === "hold" || query.panel === "rule" ? query.panel : undefined;
  const closePanel = href(query, { panel: undefined });
  const truncated = (holds?.length ?? 0) >= LIST_LIMIT || (policies?.length ?? 0) >= LIST_LIMIT;

  return (
    <div className="space-y-5">
      <PageHeader
        title="Retention & Holds"
        description="Govern how long each class of record is kept, and freeze records under a legal hold. An active hold overrides every retention rule, and nothing here deletes a record."
        actions={
          <>
            <ButtonLink href={href(query, { panel: "rule" })} icon={Plus}>
              Record rule
            </ButtonLink>
            <ButtonLink href={href(query, { panel: "hold" })} icon={Snowflake}>
              Engage legal hold
            </ButtonLink>
          </>
        }
      />

      <LifecycleStrip
        title="Records lifecycle controls"
        steps={["Retention rule recorded", "a legal hold overrides it", "release approved by a second person"]}
        separator="→"
        chips={["Tenant-scoped"]}
      />

      {data.holds.error || data.policies.error ? (
        <Unavailable
          what={data.holds.error && data.policies.error ? "The retention registers" : data.holds.error ? "The legal-hold register" : "The retention rules"}
          message={explainRetentionError((data.holds.error ?? data.policies.error)!.message)}
        />
      ) : null}

      {summary && (
        <>
          <RetentionKpis s={summary} />
          <RetentionPanels s={summary} />
        </>
      )}

      {truncated && (
        <Unavailable what="A register may be incomplete: it" message={`holds ${LIST_LIMIT} rows, the most this service returns at once, so older entries may not be listed.`} />
      )}

      {panel && (
        <ConsolePanel
          title={panel === "hold" ? "Engage a legal hold" : "Record a retention rule"}
          description={panel === "hold" ? "Freezes the records in scope until the hold is released." : "How long a class of record must be kept."}
          link={{ label: "Close", href: closePanel }}
        >
          {panel === "hold" ? <EngageHoldForm correlationId={correlationId} /> : <RecordPolicyForm correlationId={correlationId} />}
        </ConsolePanel>
      )}

      <div className={cn("grid min-w-0 grid-cols-1 items-start gap-4", drawer && "2xl:grid-cols-[minmax(0,1fr)_19rem]")}>
        <RegisterCard
          active={tab}
          tabs={TABS.map((t) => ({
            key: t.key,
            label: t.label,
            count: t.key === "holds" ? holds?.length : t.key === "rules" ? policies?.length : undefined,
            href: href({}, { tab: t.key === "holds" ? undefined : t.key }),
          }))}
        >
          {tab === "holds" &&
            (holds ? (
              <>
                <RegisterFilters
                  query={query}
                  classes={[...new Set(holds.map((h) => h.record_class).filter((c): c is string => !!c))].sort()}
                  statuses={[["ACTIVE", "Active"], ["RELEASED", "Released"]]}
                />
                <HoldTable rows={slice as typeof holds} query={query} selectedId={selectedId} />
                <RegisterPage query={query} page={page} size={size} total={rows.length} noun="holds" />
              </>
            ) : (
              <div className="p-5">
                <Unavailable what="The legal-hold register" message={data.holds.error ? explainRetentionError(data.holds.error.message) : "No data was returned."} />
              </div>
            ))}

          {tab === "rules" &&
            (policies ? (
              <>
                <RegisterFilters
                  query={query}
                  classes={[...new Set(policies.map((p) => p.record_class))].sort()}
                  statuses={[["ACTIVE", "Active"], ["SUPERSEDED", "Superseded"], ["RETIRED", "Retired"]]}
                />
                <RuleTable rows={slice as typeof policies} query={query} selectedId={selectedId} />
                <RegisterPage query={query} page={page} size={size} total={rows.length} noun="rules" />
              </>
            ) : (
              <div className="p-5">
                <Unavailable what="The retention rules" message={data.policies.error ? explainRetentionError(data.policies.error.message) : "No data was returned."} />
              </div>
            ))}

          {tab === "check" && (
            <div className="space-y-3 p-5">
              <p className="text-[12.5px] text-slate-600 dark:text-slate-300">
                Ask whether a record class is frozen by a legal hold and which retention rule applies. The answer is two separate findings; the caller applies them.
              </p>
              <ResolveForm />
            </div>
          )}
        </RegisterCard>
        {drawer}
      </div>

      <ControlsFooter right="retention-registry-svc · live data">
        Required controls: an active hold overrides retention · releasing a hold records its approver · reads need LEGAL_HOLD_READ · nothing here deletes a record
        {" · "}
        <Link href={href({}, { tab: "check" })} scroll={false} className="font-medium text-navy-600 hover:underline dark:text-navy-300">
          Check a record
        </Link>
      </ControlsFooter>
    </div>
  );
}
