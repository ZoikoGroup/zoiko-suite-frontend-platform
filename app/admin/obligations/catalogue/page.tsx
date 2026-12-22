import type { Metadata } from "next";
import Link from "next/link";
import type { ReactNode } from "react";
import { ArrowLeft, BookOpen, Globe2, Info, ListChecks, Plus, Siren, X } from "lucide-react";
import { Badge, Card } from "@/components/ui";
import { cn } from "@/lib/utils";
import { formatDate, formatDateTime } from "@/lib/format";
import { Breadcrumbs } from "@/components/admin/shared/Breadcrumbs";
import { ControlsFooter, KpiCard } from "@/components/admin/console";
import { LiveSearchInput } from "@/components/admin/console/LiveSearchInput";
import { SignInAgain } from "@/components/admin/authorization/kit";
import { currentSession } from "@/lib/authz-inbox";
import * as O from "@/lib/api/obligations";
import type { ApiResult } from "@/lib/api/client";
import { listEntities, type LegalEntity } from "@/lib/api/tenants";
import { listAllJurisdictions, type Jurisdiction } from "@/lib/api/jurisdictions/registry";
import { listPrincipals } from "@/lib/api/identity";
import { person } from "@/lib/directory";
import {
  catalogueCounts,
  filterDefinitions,
  filterPolicies,
  milestoneAction,
  offsetLabel,
  scheduleSummary,
  sortedMilestones,
  statusFilterOf,
  type StatusFilter,
} from "@/lib/obligation-catalogue";
import {
  BindEntityForm,
  DefinitionForm,
  EndMappingForm,
  PolicyForm,
  RetireDefinitionForm,
  RetirePolicyForm,
  type DefinitionChoices,
} from "@/components/admin/obligations/catalogue/forms";

export const metadata: Metadata = { title: "Obligation Catalogue | Zoiko Suite" };

const BASE = "/admin/obligations/catalogue";
const KEYS = ["tab", "q", "status", "id", "new", "pane"] as const;
type Query = Partial<Record<(typeof KEYS)[number], string>>;

function queryOf(p: Record<string, string | string[] | undefined>): Query {
  const out: Query = {};
  for (const k of KEYS) {
    const v = Array.isArray(p[k]) ? p[k]?.[0] : p[k];
    if (v) out[k] = v;
  }
  return out;
}

function href(base: Query, changes: Query = {}): string {
  const merged = { ...base, ...changes };
  const sp = new URLSearchParams();
  for (const k of KEYS) if (merged[k]) sp.set(k, merged[k]!);
  const s = sp.toString();
  return s ? `${BASE}?${s}` : BASE;
}

const SOURCE_TYPES = [
  { value: "JURISDICTION_RULE", label: "Regulation (jurisdiction rule)" },
  { value: "FILING_RULE", label: "Filing rule" },
  { value: "CONTRACT_CLAUSE", label: "Contract clause" },
  { value: "POLICY_MANDATE", label: "Internal policy mandate" },
];

const words = (s: string | undefined | null) => (s ? s.charAt(0) + s.slice(1).toLowerCase().replace(/_/g, " ") : "—");

function Unread({ what, error }: { what: string; error: { message: string; status?: number } }) {
  return (
    <p className="rounded-lg bg-amber-50 px-3 py-2 text-[12.5px] text-amber-900 dark:bg-amber-500/10 dark:text-amber-200">
      {what} could not be read{error.status === 403 ? ": your grants do not include OBLIGATION_DEFINITION_READ at platform scope" : `: ${error.message}`}.
    </p>
  );
}

function Fact({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="grid grid-cols-[8.5rem_minmax(0,1fr)] gap-2 py-1 text-[12.5px]">
      <dt className="text-slate-500 dark:text-slate-400">{label}</dt>
      <dd className="min-w-0 break-words text-navy-950 dark:text-slate-200">{children}</dd>
    </div>
  );
}

function Section({ title, children, testId }: { title: string; children: ReactNode; testId?: string }) {
  return (
    <section className="border-t border-slate-200 px-4 py-3 dark:border-slate-800" data-testid={testId}>
      <h3 className="mb-2 text-[13px] font-semibold text-navy-950 dark:text-slate-100">{title}</h3>
      {children}
    </section>
  );
}

function StatusChip({ status }: { status: string }) {
  return <Badge tone={status === "ACTIVE" ? "success" : "neutral"}>{status === "ACTIVE" ? "Active" : words(status)}</Badge>;
}

function PaneLink({ query, pane, children }: { query: Query; pane: string; children: ReactNode }) {
  const open = query.pane === pane;
  return (
    <Link
      href={href(query, { pane: open ? undefined : pane })}
      scroll={false}
      aria-expanded={open}
      className={cn(
        "inline-flex h-9 items-center rounded-lg border px-3 text-[13px] font-medium",
        open
          ? "border-navy-300 bg-navy-50 text-navy-900 dark:border-navy-500/50 dark:bg-navy-500/15 dark:text-navy-100"
          : "border-slate-300 bg-white text-navy-950 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800",
      )}
    >
      {children}
    </Link>
  );
}

export default async function CataloguePage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const query = queryOf(await searchParams);
  const current = await currentSession();
  if (!current) {
    return (
      <div className="mx-auto max-w-3xl rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
        <SignInAgain returnTo={BASE} />
      </div>
    );
  }
  const identity = current.identity;
  const tab = query.tab === "policies" ? "policies" : "definitions";
  const status: StatusFilter = statusFilterOf(query.status);

  const [defsRead, policiesRead, jurRead, entRead, principals] = await Promise.all([
    O.listAllDefinitions(identity),
    O.listEscalationPolicies(identity),
    listAllJurisdictions(identity),
    identity.tenantId ? listEntities(identity.tenantId, identity) : Promise.resolve({ ok: false, error: { kind: "http", message: "no tenant in session" } } as ApiResult<LegalEntity[]>),
    listPrincipals(identity, { pageSize: 200 }),
  ]);

  const defs = defsRead.ok ? defsRead.data.items : [];
  const policies = policiesRead.ok ? policiesRead.data.items : [];
  const jurisdictions = new Map<string, Jurisdiction>();
  if (jurRead.ok) for (const j of jurRead.data) jurisdictions.set(j.jurisdiction_id, j);
  const entities = new Map<string, LegalEntity>();
  if (entRead.ok) for (const e of entRead.data ?? []) entities.set(e.legal_entity_id, e);
  const names = new Map<string, string>();
  const people: { value: string; label: string }[] = [];
  if (principals.ok) {
    for (const p of principals.data.items ?? []) {
      const n = p.display_name || p.email || p.principal_id;
      names.set(p.principal_id, n);
      if (p.principal_type === "HUMAN" && (p.status === "ACTIVE" || !p.status)) people.push({ value: p.principal_id, label: n });
    }
  }
  people.sort((a, b) => a.label.localeCompare(b.label));
  const nameOf = (id: string | null | undefined) => (id ? names.get(id) ?? person(id).name : "—");
  const jurLabel = (id: string | undefined) => {
    const j = id ? jurisdictions.get(id) : undefined;
    return j ? `${j.jurisdiction_code} — ${j.jurisdiction_name}` : id ? `${id.slice(0, 8)}…` : "—";
  };
  const entityLabel = (id: string) => {
    const e = entities.get(id);
    return e ? e.trading_name || e.legal_name : `${id.slice(0, 8)}…`;
  };

  const choices: DefinitionChoices = {
    jurisdictions: [...jurisdictions.values()]
      .filter((j) => j.active_flag)
      .map((j) => ({ value: j.jurisdiction_id, label: `${j.jurisdiction_code} — ${j.jurisdiction_name}` }))
      .sort((a, b) => a.label.localeCompare(b.label)),
    types: O.OBLIGATION_TYPES.map((t) => ({ value: t, label: words(t) })),
    sourceTypes: SOURCE_TYPES,
    severities: [...O.SEVERITY_LEVELS],
    functions: [...O.RESPONSIBLE_FUNCTIONS, "Procurement"],
  };
  const entityOptions = [...entities.values()]
    .map((e) => ({ value: e.legal_entity_id, label: e.trading_name || e.legal_name }))
    .sort((a, b) => a.label.localeCompare(b.label));

  const counts = catalogueCounts(defs, policies);
  const defRows = filterDefinitions(defs, query.q, status);
  const policyRows = filterPolicies(policies, query.q, status);
  const rowCount = tab === "definitions" ? defRows.length : policyRows.length;

  // The details card: the picked row, else the first row of the view.
  const openDef = tab === "definitions" ? defs.find((d) => d.obligation_definition_id === query.id) ?? (query.id ? undefined : defRows[0]) : undefined;
  const openPolicy = tab === "policies" ? policies.find((p) => p.escalation_policy_id === query.id) ?? (query.id ? undefined : policyRows[0]) : undefined;
  const [versions, mappings] = openDef
    ? await Promise.all([O.listDefinitionVersions(openDef.obligation_definition_id, identity), O.listEntityMappings(openDef.obligation_definition_id, identity)])
    : [null, null];
  const today = new Date().toISOString().slice(0, 10);

  const tabLink = (t: string, label: string, n: number) => (
    <Link
      key={t}
      href={href({ tab: t === "definitions" ? undefined : t, q: query.q, status: query.status })}
      scroll={false}
      aria-current={tab === t ? "page" : undefined}
      className={cn(
        "-mb-px border-b-2 px-1 pb-2.5 text-[14px] font-medium",
        tab === t ? "border-gold-500 text-navy-950 dark:text-white" : "border-transparent text-slate-500 hover:text-navy-900 dark:text-slate-400",
      )}
    >
      {label} <span className="ml-1 rounded-full bg-slate-100 px-1.5 py-0.5 text-[11.5px] text-slate-600 dark:bg-slate-800 dark:text-slate-300">{n}</span>
    </Link>
  );

  const card = openDef ? (
    <Card className="overflow-hidden p-0" data-testid="cat-definition-card">
      <div className="flex items-start justify-between gap-2 px-4 pt-4">
        <div className="min-w-0">
          <p className="text-[11.5px] font-medium uppercase tracking-wide text-slate-500">Definition · v{openDef.current_version}</p>
          <h2 className="break-all text-[17px] font-bold text-navy-950 dark:text-slate-100">{openDef.definition_code}</h2>
        </div>
        <StatusChip status={openDef.definition_status} />
      </div>
      <dl className="px-4 py-2">
        <Fact label="Jurisdiction">{jurLabel(openDef.current?.jurisdiction_id)}</Fact>
        <Fact label="Type">{words(openDef.current?.obligation_type)}</Fact>
        <Fact label="Comes from">{SOURCE_TYPES.find((s) => s.value === openDef.current?.obligation_source_type)?.label ?? words(openDef.current?.obligation_source_type)} · {openDef.current?.obligation_source_id}</Fact>
        <Fact label="Source document">{openDef.current?.source_reference || "—"}</Fact>
        <Fact label="Severity">{words(openDef.current?.severity_level)}</Fact>
        <Fact label="Responsible">{openDef.current?.responsible_function || "—"}</Fact>
        {openDef.current?.description && <Fact label="Description">{openDef.current.description}</Fact>}
        <Fact label="Added">{formatDate(openDef.created_at)} by {nameOf(openDef.created_by_principal_id)}</Fact>
        {openDef.retired_at && <Fact label="Retired">{formatDateTime(openDef.retired_at)}</Fact>}
      </dl>
      <Section title="Legal entities it applies to" testId="cat-mappings">
        {!mappings ? null : !mappings.ok ? (
          <Unread what="The bindings" error={mappings.error} />
        ) : mappings.data.length === 0 ? (
          <p className="text-[12.5px] text-slate-500">Not bound to any legal entity yet, so no obligation can be raised from it.</p>
        ) : (
          <ul className="space-y-1.5 text-[12.5px]">
            {[...mappings.data]
              .sort((a, b) => Number(!!a.effective_to) - Number(!!b.effective_to) || b.effective_from.localeCompare(a.effective_from))
              .map((m) => (
                <li key={m.mapping_id} className="flex items-center justify-between gap-2">
                  <span className={cn("min-w-0", m.effective_to && "text-slate-400 line-through decoration-slate-300")}>
                    {entityLabel(m.legal_entity_id)} · from {formatDate(m.effective_from)}
                    {m.effective_to ? ` to ${formatDate(m.effective_to)}` : ""}
                  </span>
                  {!m.effective_to && openDef.definition_status === "ACTIVE" && (
                    <EndMappingForm id={openDef.obligation_definition_id} mappingId={m.mapping_id} entityId={m.legal_entity_id} label={entityLabel(m.legal_entity_id)} />
                  )}
                </li>
              ))}
          </ul>
        )}
        {openDef.definition_status === "ACTIVE" && (
          <div className="mt-3">
            <BindEntityForm key={openDef.obligation_definition_id} id={openDef.obligation_definition_id} entities={entityOptions} today={today} />
          </div>
        )}
      </Section>
      <Section title={`Versions${versions?.ok ? ` (${versions.data.length})` : ""}`} testId="cat-versions">
        {!versions ? null : !versions.ok ? (
          <Unread what="The versions" error={versions.error} />
        ) : (
          <ol className="space-y-1.5 text-[12.5px]">
            {[...versions.data].sort((a, b) => b.version - a.version).map((v) => (
              <li key={v.version}>
                <span className="font-semibold text-navy-950 dark:text-slate-100">v{v.version}</span> · {formatDate(v.created_at)} · {nameOf(v.created_by_principal_id)}
                <span className="block text-slate-500">{v.change_reason || (v.version === 1 ? "First version" : "—")} · {words(v.severity_level)} · {v.source_reference}</span>
              </li>
            ))}
          </ol>
        )}
      </Section>
      {openDef.definition_status === "ACTIVE" && (
        <div className="flex flex-wrap gap-2 border-t border-slate-200 px-4 py-3 dark:border-slate-800">
          <PaneLink query={{ ...query, id: openDef.obligation_definition_id }} pane="version">New version</PaneLink>
          <PaneLink query={{ ...query, id: openDef.obligation_definition_id }} pane="retire">Retire</PaneLink>
          <Link
            href={`/admin/obligations?new=evaluate&definition=${encodeURIComponent(openDef.obligation_definition_id)}`}
            className="inline-flex h-9 items-center rounded-lg bg-gold-500 px-3 text-[13px] font-semibold text-white hover:bg-gold-600"
          >
            Raise an obligation
          </Link>
        </div>
      )}
      {openDef.definition_status === "ACTIVE" && query.pane === "version" && openDef.current && (
        <div className="border-t border-slate-200 px-4 py-3 dark:border-slate-800">
          <DefinitionForm
            key={openDef.obligation_definition_id}
            choices={choices}
            existing={{ id: openDef.obligation_definition_id, code: openDef.definition_code, version: openDef.current_version, content: openDef.current }}
          />
        </div>
      )}
      {query.pane === "retire" && (
        <div className="border-t border-slate-200 px-4 py-3 dark:border-slate-800">
          <RetireDefinitionForm id={openDef.obligation_definition_id} version={openDef.current_version} code={openDef.definition_code} />
        </div>
      )}
    </Card>
  ) : openPolicy ? (
    <Card className="overflow-hidden p-0" data-testid="cat-policy-card">
      <div className="flex items-start justify-between gap-2 px-4 pt-4">
        <div className="min-w-0">
          <p className="text-[11.5px] font-medium uppercase tracking-wide text-slate-500">Escalation policy · v{openPolicy.version}</p>
          <h2 className="break-all text-[17px] font-bold text-navy-950 dark:text-slate-100">{openPolicy.policy_code}</h2>
        </div>
        <StatusChip status={openPolicy.status} />
      </div>
      <dl className="px-4 py-2">
        <Fact label="In force">
          from {formatDateTime(openPolicy.effective_from)}
          {openPolicy.effective_to ? ` to ${formatDateTime(openPolicy.effective_to)}` : ""}
        </Fact>
        <Fact label="Added">{formatDate(openPolicy.created_at)} by {nameOf(openPolicy.created_by)}</Fact>
      </dl>
      <Section title={`Schedule (${openPolicy.milestones?.length ?? 0} steps)`} testId="cat-schedule">
        <ol className="space-y-1.5 text-[12.5px]">
          {sortedMilestones(openPolicy.milestones).map((m, i) => (
            <li key={i} className="flex gap-2">
              <Badge tone={m.kind === "WARNING" ? "warning" : "danger"}>{words(m.kind)}</Badge>
              <span>
                <span className="font-medium text-navy-950 dark:text-slate-100">{offsetLabel(m.offset_seconds)}</span> — {milestoneAction(m, nameOf)}
              </span>
            </li>
          ))}
        </ol>
      </Section>
      <Section title="Other versions of this code">
        {(() => {
          const others = policies.filter((p) => p.policy_code === openPolicy.policy_code && p.escalation_policy_id !== openPolicy.escalation_policy_id).sort((a, b) => b.version - a.version);
          return others.length === 0 ? (
            <p className="text-[12.5px] text-slate-500">None: this is the only version.</p>
          ) : (
            <ul className="space-y-1 text-[12.5px]">
              {others.map((p) => (
                <li key={p.escalation_policy_id}>
                  <Link href={href({ ...query, id: p.escalation_policy_id, pane: undefined, status: "all" })} scroll={false} className="font-medium text-blue-600 hover:underline dark:text-blue-300">
                    v{p.version}
                  </Link>{" "}
                  · {words(p.status)} · {scheduleSummary(p.milestones)}
                </li>
              ))}
            </ul>
          );
        })()}
      </Section>
      {openPolicy.status === "ACTIVE" && (
        <div className="flex flex-wrap gap-2 border-t border-slate-200 px-4 py-3 dark:border-slate-800">
          <PaneLink query={{ ...query, id: openPolicy.escalation_policy_id }} pane="version">New version</PaneLink>
          <PaneLink query={{ ...query, id: openPolicy.escalation_policy_id }} pane="retire">Retire</PaneLink>
        </div>
      )}
      {query.pane === "version" && (
        <div className="border-t border-slate-200 px-4 py-3 dark:border-slate-800">
          <PolicyForm
            key={openPolicy.escalation_policy_id}
            people={people}
            existing={{
              id: openPolicy.escalation_policy_id,
              rowVersion: openPolicy.row_version,
              code: openPolicy.policy_code,
              version: openPolicy.version,
              milestones: openPolicy.milestones ?? [],
              retired: openPolicy.status !== "ACTIVE",
            }}
          />
        </div>
      )}
      {query.pane === "retire" && (
        <div className="border-t border-slate-200 px-4 py-3 dark:border-slate-800">
          <RetirePolicyForm id={openPolicy.escalation_policy_id} rowVersion={openPolicy.row_version} label={`${openPolicy.policy_code} v${openPolicy.version}`} />
        </div>
      )}
    </Card>
  ) : query.id ? (
    <Card className="p-4 text-[12.5px] text-slate-500">That entry is not in this view. <Link href={href(query, { id: undefined })} className="text-blue-600 hover:underline">Close</Link></Card>
  ) : null;

  const listError = tab === "definitions" ? (!defsRead.ok ? defsRead.error : null) : !policiesRead.ok ? policiesRead.error : null;

  return (
    <div className="space-y-3">
      <header className="mb-1 animate-fade-up">
        <Breadcrumbs />
        <div className="mt-1.5 flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex min-w-0 flex-wrap items-center gap-x-5 gap-y-2">
            <h1 className="text-[28px] font-bold leading-tight tracking-tight text-navy-950 sm:text-[32px] dark:text-white">Obligation Catalogue</h1>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-blue-50 px-3.5 py-1.5 text-[13.5px] font-medium text-navy-950 ring-1 ring-blue-100 dark:bg-blue-500/10 dark:text-blue-200 dark:ring-blue-500/30">
              <Info className="h-4 w-4" />
              obligations-svc · live data
            </span>
          </div>
          <div className="flex shrink-0 flex-wrap items-center gap-3">
            <Link
              href="/admin/obligations"
              className="inline-flex h-11 items-center gap-2 rounded-lg border border-slate-300 bg-white px-5 text-[15px] font-medium text-navy-950 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              <ArrowLeft className="h-4 w-4" />
              Obligations Console
            </Link>
            <Link
              href={href(query, { new: query.new ? undefined : tab === "policies" ? "policy" : "definition" })}
              scroll={false}
              className="inline-flex h-11 items-center gap-2 rounded-lg bg-gold-500 px-5 text-[15px] font-semibold text-white shadow-sm shadow-gold-600/20 hover:bg-gold-600"
              data-testid="cat-new"
            >
              <Plus className="h-5 w-5" />
              {tab === "policies" ? "New escalation policy" : "New definition"}
            </Link>
          </div>
        </div>
        <p className="mt-1 text-[15px] text-navy-950/80 dark:text-slate-400">
          The kinds of obligation the business tracks, the legal entities each applies to, and the escalation schedules a deadline clock follows.
        </p>
      </header>

      {query.new && (
        <Card className="p-5" data-testid="cat-new-panel">
          <div className="mb-4 flex items-start justify-between gap-3">
            <div>
              <h2 className="text-[17px] font-bold tracking-tight text-navy-950 dark:text-slate-100">{query.new === "policy" ? "New escalation policy" : "New definition"}</h2>
              <p className="mt-0.5 text-[12.5px] text-slate-500 dark:text-slate-400">
                {query.new === "policy"
                  ? "A schedule of warnings and escalations, timed from a clock's due instant. Saving a code that exists writes its next version; New version on its card also retires the old one."
                  : "A catalogue entry: what the obligation is, where it comes from and who answers for it. Bind it to legal entities next."}
              </p>
            </div>
            <Link href={href(query, { new: undefined })} scroll={false} aria-label="Close" className="rounded-md p-1 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800">
              <X className="h-5 w-5" />
            </Link>
          </div>
          {query.new === "policy" ? <PolicyForm people={people} /> : <DefinitionForm choices={choices} />}
        </Card>
      )}

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <KpiCard
          label="Active definitions"
          value={defsRead.ok ? counts.definitionsActive : "—"}
          icon={BookOpen}
          tone={defsRead.ok ? "navy" : "neutral"}
          status={defsRead.ok ? `${counts.definitionsRetired} retired` : "Could not be read"}
          helper={defsRead.ok ? "kept on record" : undefined}
          href={href({ status: "active" })}
        />
        <KpiCard
          label="Jurisdictions covered"
          value={defsRead.ok ? counts.jurisdictions : "—"}
          icon={Globe2}
          tone={defsRead.ok ? "green" : "neutral"}
          helper={defsRead.ok ? "by active definitions" : "Could not be read"}
        />
        <KpiCard
          label="Active escalation policies"
          value={policiesRead.ok ? counts.policiesActive : "—"}
          icon={Siren}
          tone={policiesRead.ok ? "amber" : "neutral"}
          status={policiesRead.ok ? `${counts.policyCodes} codes` : "Could not be read"}
          helper={policiesRead.ok ? "a code may have several active versions" : undefined}
          href={href({ tab: "policies" })}
        />
        <KpiCard
          label="Revised definitions"
          value={defsRead.ok ? defs.filter((d) => d.definition_status === "ACTIVE" && d.current_version > 1).length : "—"}
          icon={ListChecks}
          tone={defsRead.ok ? "navy" : "neutral"}
          helper={defsRead.ok ? "active, at version 2 or later" : "Could not be read"}
        />
      </div>

      <div className={cn("grid min-w-0 grid-cols-1 items-start gap-3", card && "xl:grid-cols-[minmax(0,1fr)_26rem]")}>
        <section aria-label="Catalogue register" className="min-w-0 overflow-hidden rounded-xl border border-slate-200/80 bg-white shadow-[0_1px_2px_rgba(16,24,40,0.04)] dark:border-slate-800 dark:bg-slate-900">
          <div className="flex gap-6 border-b border-slate-200 px-4 pt-4 dark:border-slate-800">
            {tabLink("definitions", "Definitions", defsRead.ok ? filterDefinitions(defs, query.q, status).length : 0)}
            {tabLink("policies", "Escalation policies", policiesRead.ok ? filterPolicies(policies, query.q, status).length : 0)}
          </div>
          <form action={BASE} method="get" className="flex flex-wrap items-center gap-2 px-4 py-3">
            {tab === "policies" && <input type="hidden" name="tab" value="policies" />}
            {query.status && <input type="hidden" name="status" value={query.status} />}
            <div className="relative min-w-[14rem] flex-1">
              <LiveSearchInput
                name="q"
                defaultValue={query.q ?? ""}
                placeholder={tab === "policies" ? "Search policy code or step…" : "Search code, type, source, function…"}
                announce={`${rowCount} found`}
                className="h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-[13.5px] dark:border-slate-700 dark:bg-slate-900"
              />
            </div>
            <div className="flex overflow-hidden rounded-lg border border-slate-300 text-[13px] dark:border-slate-700" role="group" aria-label="Status">
              {(["active", "retired", "all"] as const).map((s) => (
                <Link
                  key={s}
                  href={href({ ...query, status: s === "active" ? undefined : s, id: undefined, pane: undefined })}
                  scroll={false}
                  aria-current={status === s ? "true" : undefined}
                  className={cn("px-3 py-2", status === s ? "bg-navy-900 text-white" : "bg-white text-navy-950 hover:bg-slate-50 dark:bg-slate-900 dark:text-slate-200")}
                >
                  {words(s)}
                </Link>
              ))}
            </div>
          </form>
          {listError ? (
            <div className="px-4 pb-4"><Unread what={tab === "policies" ? "The escalation policies" : "The catalogue"} error={listError} /></div>
          ) : rowCount === 0 ? (
            <p className="px-5 py-14 text-center text-[13px] text-slate-500" data-testid="cat-empty">
              {query.q ? "Nothing matches this search." : status === "retired" ? "Nothing is retired." : tab === "policies" ? "No escalation policy yet. Start with New escalation policy." : "The catalogue is empty. Start with New definition."}
            </p>
          ) : (
            <div className="max-h-[36rem] overflow-auto">
              <table className="w-full text-left text-[13px]">
                <thead className="sticky top-0 bg-slate-50 text-[12px] text-slate-500 dark:bg-slate-800/80 dark:text-slate-400">
                  {tab === "definitions" ? (
                    <tr>
                      <th className="px-4 py-2 font-medium">Definition</th>
                      <th className="px-3 py-2 font-medium">Jurisdiction</th>
                      <th className="px-3 py-2 font-medium">Severity</th>
                      <th className="px-3 py-2 font-medium">Responsible</th>
                      <th className="px-3 py-2 font-medium">Version</th>
                      <th className="px-3 py-2 font-medium">Status</th>
                    </tr>
                  ) : (
                    <tr>
                      <th className="px-4 py-2 font-medium">Policy</th>
                      <th className="px-3 py-2 font-medium">Schedule</th>
                      <th className="px-3 py-2 font-medium">In force from</th>
                      <th className="px-3 py-2 font-medium">Status</th>
                    </tr>
                  )}
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {tab === "definitions"
                    ? defRows.map((d) => {
                        const sel = openDef?.obligation_definition_id === d.obligation_definition_id;
                        return (
                          <tr key={d.obligation_definition_id} className={cn(sel && "bg-blue-50/60 dark:bg-blue-500/10")} data-testid="cat-row">
                            <td className="px-4 py-2.5">
                              <Link href={href(query, { id: d.obligation_definition_id, pane: undefined })} scroll={false} className="font-semibold text-navy-800 hover:underline dark:text-navy-200">
                                {d.definition_code}
                              </Link>
                              <span className="block text-[12px] text-slate-500">{words(d.current?.obligation_type)} · {d.current?.source_reference}</span>
                            </td>
                            <td className="px-3 py-2.5">{jurisdictions.get(d.current?.jurisdiction_id ?? "")?.jurisdiction_code ?? "—"}</td>
                            <td className="px-3 py-2.5">{words(d.current?.severity_level)}</td>
                            <td className="px-3 py-2.5">{d.current?.responsible_function ?? "—"}</td>
                            <td className="px-3 py-2.5 tabular-nums">v{d.current_version}</td>
                            <td className="px-3 py-2.5"><StatusChip status={d.definition_status} /></td>
                          </tr>
                        );
                      })
                    : policyRows.map((p) => {
                        const sel = openPolicy?.escalation_policy_id === p.escalation_policy_id;
                        return (
                          <tr key={p.escalation_policy_id} className={cn(sel && "bg-blue-50/60 dark:bg-blue-500/10")} data-testid="cat-row">
                            <td className="px-4 py-2.5">
                              <Link href={href(query, { id: p.escalation_policy_id, pane: undefined })} scroll={false} className="font-semibold text-navy-800 hover:underline dark:text-navy-200">
                                {p.policy_code}
                              </Link>
                              <span className="block text-[12px] text-slate-500">version {p.version}</span>
                            </td>
                            <td className="px-3 py-2.5">{scheduleSummary(p.milestones)}</td>
                            <td className="px-3 py-2.5">{formatDate(p.effective_from)}</td>
                            <td className="px-3 py-2.5"><StatusChip status={p.status} /></td>
                          </tr>
                        );
                      })}
                </tbody>
              </table>
            </div>
          )}
          {((tab === "definitions" && defsRead.ok && defsRead.data.truncated) || (tab === "policies" && policiesRead.ok && policiesRead.data.truncated)) && (
            <p className="border-t border-slate-200 px-4 py-2 text-[12px] text-slate-500 dark:border-slate-800">Showing the first 1,000 entries.</p>
          )}
        </section>
        {card && <div className="min-w-0">{card}</div>}
      </div>

      <ControlsFooter right="obligations-svc · live data">
        Required controls: the catalogue is managed at platform scope and an entity is bound at that entity · a change is a new version with its reason,
        and obligations keep the version they were raised from · bindings and policies are end-dated or retired, never deleted · jurisdiction-rules-svc
        confirms every jurisdiction (fail closed)
      </ControlsFooter>
    </div>
  );
}
