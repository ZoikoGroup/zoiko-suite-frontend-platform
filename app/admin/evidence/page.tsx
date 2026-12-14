import type { Metadata } from "next";
import type { ReactNode } from "react";
import { PageHeader } from "@/components/admin/shared";
import { ControlsFooter, RegisterCard } from "@/components/admin/console";
import { SignInAgain } from "@/components/admin/authorization/kit";
import { RegisterView, type Query, type RegisterSpec } from "@/components/admin/authorization/console/register";
import { SessionChip } from "@/components/admin/authorization/console/SessionChip";
import { CheckTab } from "@/components/admin/evidence/console/check";
import { loadEvidence, loadManifestRecords, type EvidenceData } from "@/components/admin/evidence/console/data";
import { evaluationsRegister } from "@/components/admin/evidence/console/evaluations";
import { AddRequirementDialog, CheckEvidenceDialog, GenerateManifestDialog, NewEvidenceRequestDialog } from "@/components/admin/evidence/console/forms";
import { EvidenceKpis, EvidencePanels } from "@/components/admin/evidence/console/overview";
import { requestsRegister, myRequestsRegister } from "@/components/admin/evidence/console/pbc";
import { requirementsRegister } from "@/components/admin/evidence/console/requirements";
import { href, type EvidenceCtx } from "@/components/admin/evidence/console/shared";
import { manifestsRegister, workflowRegister, type ManifestDetail } from "@/components/admin/evidence/console/manifests";
import { needsAttention } from "@/lib/api/authorization";
import { currentSession } from "@/lib/authz-inbox";

export const metadata: Metadata = { title: "Evidence & Audit | Zoiko Suite" };

const TABS = [
  { key: "requirements", label: "Requirements" },
  { key: "evaluations", label: "Evaluations" },
  { key: "missing", label: "Missing" },
  { key: "requests", label: "Evidence requests" },
  { key: "my-requests", label: "My evidence requests" },
  { key: "manifests", label: "Manifests" },
  { key: "workflow", label: "Workflow history" },
  { key: "check", label: "Check evidence" },
] as const;

type TabKey = (typeof TABS)[number]["key"];

/** Read once per request, outside render, so a re-render cannot change it. */
function requestTime(): number {
  return Date.now();
}

function count(data: EvidenceData, tab: TabKey): number | null | undefined {
  switch (tab) {
    case "requirements":
      return data.requirements.error ? null : data.requirements.rows.length;
    case "evaluations":
      return data.evaluations.error ? null : data.evaluations.rows.length;
    case "missing":
      return data.evaluations.error ? null : data.evaluations.rows.filter((e) => e.outcome === "MISSING").length;
    case "requests":
      return data.requests.error ? null : data.requests.rows.length;
    case "my-requests":
      return data.myRequests.error ? null : data.myRequests.rows.length;
    case "manifests":
      return data.manifests.error ? null : data.manifests.rows.length;
    case "workflow":
      return data.workflow.error ? null : data.workflow.rows.length;
    default:
      return undefined;
  }
}

function registerFor(tab: TabKey, data: EvidenceData, ctx: EvidenceCtx, detail: ManifestDetail): RegisterSpec | null {
  switch (tab) {
    case "manifests":
      return manifestsRegister(data, detail);
    case "workflow":
      return workflowRegister(data);
    case "requirements":
      return requirementsRegister(data, ctx);
    case "evaluations":
      return evaluationsRegister(data);
    case "missing":
      return evaluationsRegister(data, { missingOnly: true });
    case "requests":
      return requestsRegister(data, ctx);
    case "my-requests":
      return myRequestsRegister(data, ctx);
    case "check":
      return null;
  }
}

function tabActions(tab: TabKey, legalEntityId: string): ReactNode {
  switch (tab) {
    case "requests":
      return <NewEvidenceRequestDialog legalEntityId={legalEntityId} />;
    case "my-requests":
      return null;
    case "manifests":
      return <GenerateManifestDialog legalEntityId={legalEntityId} size="sm" />;
    default:
      return null;
  }
}

export default async function EvidencePage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const query: Query = Object.fromEntries(Object.entries(params).map(([k, v]) => [k, Array.isArray(v) ? v[0] : v]));
  const tab: TabKey = TABS.some((t) => t.key === query.tab) ? (query.tab as TabKey) : "requirements";
  query.tab = tab;

  const current = await currentSession();
  if (!current) {
    return (
      <div className="mx-auto max-w-3xl">
        <div className="rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
          <SignInAgain returnTo="/admin/evidence" />
        </div>
      </div>
    );
  }

  const now = requestTime();
  const data = await loadEvidence(current.identity, now);
  const ctx: EvidenceCtx = {
    me: current.identity.principalId,
    tenantId: current.identity.tenantId,
    now,
    canManageRequests: data.canManageRequests,
  };
  const signedOut = [data.summary.error, data.requirements.error].some((e) => e && needsAttention(e) === "signin");
  // The records inside a manifest are read only for the one whose inspector is
  // open: the first row when no ?id is given, none when the drawer is closed.
  let detail: ManifestDetail = null;
  if (tab === "manifests" && !data.manifests.error) {
    const openId = query.id === undefined ? data.manifests.rows[0]?.manifest_id : query.id || undefined;
    const open = data.manifests.rows.find((m) => m.manifest_id === openId);
    if (open?.status === "GENERATED") detail = { id: open.manifest_id, ...(await loadManifestRecords(current.identity, open.manifest_id)) };
  }
  const spec = signedOut ? null : registerFor(tab, data, ctx, detail);
  const entity = current.identity.legalEntityId;

  return (
    <div className="space-y-5">
      <PageHeader
        title="Evidence & Audit"
        description="What evidence must exist before an action may complete, every check the gate has answered, the evidence requested from people, the manifests sealed for auditors, and the workflow history behind them."
        meta={<SessionChip session={current.session} now={now} returnTo="/admin/evidence" />}
        actions={
          <>
            <CheckEvidenceDialog legalEntityId={entity} />
            <AddRequirementDialog legalEntityId={entity} />
          </>
        }
      />

      {signedOut ? (
        <div className="rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
          <SignInAgain returnTo="/admin/evidence" />
        </div>
      ) : (
        <>
          <EvidenceKpis data={data} />
          <EvidencePanels data={data} now={now} />

          <RegisterCard
            active={tab}
            tabs={TABS.map((t) => ({ key: t.key, label: t.label, count: count(data, t.key), href: href({ tab: t.key }) }))}
            actions={tabActions(tab, entity)}
          >
            {spec ? <RegisterView spec={spec} query={query} /> : <CheckTab legalEntityId={entity} />}
          </RegisterCard>
        </>
      )}

      <ControlsFooter right="evidence-requirements-svc · live data">
        Required controls: evidence verified with its owner · a decision is never written when an owner is down · replays never
        change an answer · a reason on every catalogue change · every change made against the version you read
      </ControlsFooter>
    </div>
  );
}
