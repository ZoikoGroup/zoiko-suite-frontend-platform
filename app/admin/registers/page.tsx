import { randomUUID } from "node:crypto";
import type { Metadata } from "next";
import Link from "next/link";
import { BellRing, BookOpenCheck, CalendarClock, FileBadge2, Gavel, ListChecks, ShieldAlert, Users } from "lucide-react";
import { PageHeader } from "@/components/admin/shared";
import { ControlsFooter, KpiCard, KpiGrid, LifecycleStrip, RegisterCard } from "@/components/admin/console";
import { SignInAgain } from "@/components/admin/authorization/kit";
import {
  BeneficialOwnerReviewView,
  BeneficialOwnersTable,
  CalendarTable,
  LeadTimesView,
  CapTableView,
  LegalDeadlinesView,
  IPTable,
  MattersTable,
  OfficersTable,
  PermitsTable,
} from "@/components/admin/registers/tables";
import { CommandPanel } from "@/components/admin/registers/CommandPanel";
import { LicenceEvaluationsView } from "@/components/admin/registers/LicenceEvaluations";
import { PermitRenewalScheduleView } from "@/components/admin/registers/PermitRenewalSchedule";
import { FeedIntakeView, FeedReevaluate, FeedRulesView, RegisterFeedGapsView } from "@/components/admin/registers/RegisterFeedGaps";
import { versionOf } from "@/lib/versioned-commands";
import { listFeedIntake, listFeedRules, listRegisterFeedGaps } from "@/lib/api/register-feed";
import { IPEncumbranceRegister, OPS_TABS, OpsTab, isOpsTab } from "@/components/admin/registers/OpsTab";
import { OfficerDrawer, RecordDrawer } from "@/components/admin/registers/RecordDrawer";
import { COMMAND_BY_KEY } from "@/lib/register-commands";
import { governanceParams } from "@/lib/legal-governance-commands";
import { buildLegalCalendar } from "@/lib/legal-calendar";
import { currentSession } from "@/lib/authz-inbox";
import type { ApiError } from "@/lib/api/client";
import {
  explainRegisterError,
  expiringWithin,
  getBoard,
  getCapTable,
  listBeneficialOwners,
  reviewBeneficialOwners,
  getRecordDetail,
  listCalendar,
  listIPDeadlines,
  listIPFees,
  listMatterDeadlines,
  listPermitConditions,
  listPermitLeadProfiles,
  listIPLeadProfiles,
  listOfficerLeadProfiles,
  listIPAssets,
  listMatters,
  listOfficers,
  listPermits,
  openMatterCount,
  permitsNeedingAttention,
  listLicenceEvaluations,
  listPermitRenewalSchedule,
} from "@/lib/api/legal-registers";

export const metadata: Metadata = { title: "Corporate & Legal Registers | Zoiko Suite" };

const BASE = "/admin/registers";

const TABS = [
  { key: "ownership", label: "Ownership" },
  { key: "officers", label: "Officers & board" },
  { key: "matters", label: "Legal matters" },
  { key: "ip", label: "Intellectual property" },
  { key: "permits", label: "Permits & licences" },
  { key: "calendar", label: "Obligation calendar" },
  ...OPS_TABS,
] as const;
type TabKey = (typeof TABS)[number]["key"];

/** The commands that create a record, offered on the tab of the register they add to. */
const CREATE_ON: Partial<Record<TabKey, { label: string; keys: string[] }>> = {
  ownership: { label: "Add a share class, propose a transaction or declare a beneficial owner", keys: ["share_class_create", "share_txn_propose", "bo_declare"] },
  officers: { label: "Propose an appointment", keys: ["officer_propose"] },
  matters: { label: "Open a legal matter", keys: ["matter_open"] },
  ip: { label: "Add an IP asset", keys: ["ip_create"] },
  permits: { label: "Add a permit or licence, or evaluate a licence type", keys: ["permit_create", "licence_evaluate"] },
  calendar: { label: "Set notice lead times, or map a register event to a deadline rule", keys: ["permit_set_lead", "ip_set_lead", "officer_set_lead", "feed_rule_create"] },
};

type Params = Record<string, string | string[] | undefined>;

const first = (v: string | string[] | undefined): string | undefined => (Array.isArray(v) ? v[0] : v);

function href(entity: string, tab: TabKey, open?: string): string {
  const p = new URLSearchParams({ tab });
  if (entity) p.set("entity", entity);
  if (open) p.set("open", open);
  return `${BASE}?${p.toString()}`;
}

/** A read that failed stays a failure: it is never drawn as an empty register. */
function Unavailable({ what, error }: { what: string; error: ApiError }) {
  return (
    <div className="m-5 rounded-xl border border-amber-200 bg-amber-50/70 px-4 py-3 text-[12.5px] text-amber-900 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200">
      <span className="font-semibold">{what} could not be read.</span> {explainRegisterError(error.message)}
    </div>
  );
}

export default async function RegistersPage({ searchParams }: { searchParams: Promise<Params> }) {
  const params = await searchParams;
  const current = await currentSession();
  if (!current) {
    return (
      <div className="mx-auto max-w-3xl rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
        <SignInAgain returnTo={BASE} />
      </div>
    );
  }
  const identity = current.identity;
  const entity = first(params.entity) ?? identity.legalEntityId ?? "";
  const tabParam = first(params.tab);
  const tab: TabKey = TABS.some((t) => t.key === tabParam) ? (tabParam as TabKey) : "ownership";

  const header = (
    <PageHeader
      title="Corporate & Legal Registers"
      description="Who owns the entity, who runs it, what it is in dispute over, the intellectual property and permits it relies on, and what falls due. Each register states what it has not checked."
    />
  );

  if (!entity) {
    return (
      <div className="space-y-5">
        {header}
        <div className="rounded-xl border border-slate-200 bg-white px-5 py-10 text-center text-[13px] text-slate-500 dark:border-slate-800 dark:bg-slate-900">
          No legal entity is selected for this session. Open this page with <code>?entity=&lt;legal entity id&gt;</code> to read its registers.
        </div>
      </div>
    );
  }

  // The KPI cards and tab counts need the first six reads on every tab. The rest are read only by the tab that shows them,
  // so an ops tab does not pay for the ownership and calendar registers it never draws.
  const onOwnership = tab === "ownership";
  const onCalendar = tab === "calendar";
  const [cap, owners, boReview, officers, board, matters, ip, permits, overdue, upcoming, matterDl, ipDl, ipFees, conditions, permitLeads, ipLeads, officerLeads, feedGaps, feedRules, feedIntake, licenceEvals, renewalSchedule] = await Promise.all([
    onOwnership ? getCapTable(identity, entity) : null,
    onOwnership ? listBeneficialOwners(identity, entity) : null,
    onOwnership ? reviewBeneficialOwners(identity, entity) : null,
    listOfficers(identity, entity),
    getBoard(identity, entity),
    listMatters(identity, entity, first(params.archived) === "1" ? "ARCHIVED" : undefined),
    listIPAssets(identity, entity),
    listPermits(identity, entity),
    listCalendar(identity, entity, "overdue"),
    onCalendar ? listCalendar(identity, entity, "upcoming") : null,
    onCalendar ? listMatterDeadlines(identity, entity) : null,
    onCalendar ? listIPDeadlines(identity, entity) : null,
    onCalendar ? listIPFees(identity, entity) : null,
    onCalendar ? listPermitConditions(identity, entity) : null,
    onCalendar ? listPermitLeadProfiles(identity, entity) : null,
    onCalendar ? listIPLeadProfiles(identity, entity) : null,
    onCalendar ? listOfficerLeadProfiles(identity, entity) : null,
    onCalendar ? listRegisterFeedGaps(identity, entity) : null,
    onCalendar ? listFeedRules(identity) : null,
    onCalendar ? listFeedIntake(identity, entity) : null,
    tab === "permits" ? listLicenceEvaluations(identity, entity) : null,
    onCalendar ? listPermitRenewalSchedule(identity, entity) : null,
  ]);
  const legalCalendar = matterDl && ipDl && ipFees && conditions ? buildLegalCalendar({ matters: matterDl, ip: ipDl, fees: ipFees, conditions, permits, ipAssets: ip, officers, today: new Date().toISOString().slice(0, 10) }) : null;

  const kpi = {
    directors: board.ok ? board.data.count : null,
    matters: matters.ok ? openMatterCount(matters.data.matters) : null,
    ip: ip.ok ? expiringWithin(ip.data.assets, 90) : null,
    permits: permits.ok ? permitsNeedingAttention(permits.data.permits) : null,
    overdue: overdue.ok ? overdue.data.length : null,
  };
  const show = (n: number | null) => (n === null ? "—" : n);

  // One id per render: it is the idempotency key of anything submitted from this page, and a refresh after a
  // successful write renders a new one, so two separate commands are never mistaken for a retry of each other.
  const correlationId = randomUUID();
  const openId = first(params.open) ?? "";
  const rowHref = (id: string) => href(entity, tab, id);
  const closeHref = href(entity, tab);
  const create = CREATE_ON[tab];

  let drawer: React.ReactNode = null;
  if (openId && tab === "ownership") {
    const b = owners?.ok ? (owners.data.beneficial_owners ?? []).find((x) => x.ubo_id === openId) : undefined;
    drawer = b ? (
      <OfficerDrawer
        id={b.ubo_id}
        rowVersion={versionOf(b)}
        kind="owner"
        heading="Act on this declaration"
        title={`Beneficial owner — ${b.owner_name}`}
        status={b.status}
        closeHref={closeHref}
        entityId={entity}
        correlationId={correlationId}
        facts={[["Owner type", b.owner_type], ["Control", b.control_type], ["Ownership %", b.ownership_percentage != null ? String(b.ownership_percentage) : "—"], ["Holder id", b.source_holder_id ?? "—"], ["Declared by", b.declared_by], ["Confirmed by", b.confirmed_by ?? "not confirmed"], ["Evidence", b.evidence_ref ? `${b.evidence_ref} (carried as given)` : "none"], ["Sanctions screening", b.sanctions_screening_status], ...(b.ceased_on ? ([["Ceased on", b.ceased_on], ["Reason", b.cease_reason ?? ""]] as [string, string][]) : [])]}
      />
    ) : (
      <Unavailable what="That declaration" error={{ status: 404, message: "not found" } as ApiError} />
    );
  } else if (openId && tab === "officers") {
    const o = officers.ok ? (officers.data.officers ?? []).find((x) => x.appointment_id === openId) : undefined;
    drawer = o ? (
      <OfficerDrawer
        id={o.appointment_id}
        rowVersion={versionOf(o)}
        title={`${o.office_title} — ${o.person_id}`}
        status={o.effective_status}
        closeHref={closeHref}
        entityId={entity}
        correlationId={correlationId}
        facts={[["Category", o.office_category], ["Stored status", o.status], ["Term starts", o.term_start], ["Term ends", o.term_end ?? "open"], ["Person identity", `${o.person_identity} (not checked)`], ["Eligibility", `${o.eligibility} (not checked)`]]}
      />
    ) : (
      <Unavailable what="That appointment" error={{ status: 404, message: "not found" } as ApiError} />
    );
  } else if (openId && (tab === "matters" || tab === "ip" || tab === "permits")) {
    const detail = await getRecordDetail(identity, tab === "matters" ? "matter" : tab === "ip" ? "ip" : "permit", openId);
    drawer = detail.ok ? (
      <RecordDrawer detail={detail.data} closeHref={closeHref} entityId={entity} correlationId={correlationId} />
    ) : (
      <Unavailable what="That record" error={detail.error} />
    );
  }

  return (
    <div className="space-y-5">
      {header}

      <LifecycleStrip
        title="Register controls"
        steps={["Recorded with evidence", "changed by new entry, never edited", "standing derived from dates"]}
        separator="→"
        chips={["Tenant-scoped", `Entity ${entity}`]}
      />

      <KpiGrid>
        <KpiCard label="Directors in office" value={show(kpi.directors)} icon={Users} tone={kpi.directors === null ? "neutral" : "navy"} helper="on today's date" href={href(entity, "officers")} />
        <KpiCard label="Open legal matters" value={show(kpi.matters)} icon={Gavel} tone={kpi.matters === null ? "neutral" : "navy"} helper="not closed" href={href(entity, "matters")} />
        <KpiCard label="IP expiring in 90 days" value={show(kpi.ip)} icon={FileBadge2} tone={kpi.ip === null ? "neutral" : kpi.ip > 0 ? "amber" : "green"} helper="registered assets" href={href(entity, "ip")} />
        <KpiCard label="Permits needing attention" value={show(kpi.permits)} icon={ShieldAlert} tone={kpi.permits === null ? "neutral" : kpi.permits > 0 ? "amber" : "green"} helper="expired or expiring in 90 days" href={href(entity, "permits")} />
        <KpiCard label="Overdue obligations" value={show(kpi.overdue)} icon={CalendarClock} tone={kpi.overdue === null ? "neutral" : kpi.overdue > 0 ? "red" : "green"} helper="from the obligation calendar" href={href(entity, "calendar")} />
      </KpiGrid>

      {drawer}

      {create && (
        <details className="rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
          <summary className="cursor-pointer px-5 py-3 text-[13px] font-semibold text-navy-950 dark:text-slate-100">{create.label}</summary>
          <div className="border-t border-slate-100 p-5 dark:border-slate-800">
            <CommandPanel
              commands={create.keys.map((k) => COMMAND_BY_KEY.get(k)!)}
              entityId={entity}
              correlationId={correlationId}
            />
          </div>
        </details>
      )}

      <RegisterCard
        active={tab}
        tabs={TABS.map((t) => ({
          key: t.key,
          label: t.label,
          href: href(entity, t.key),
          count:
            t.key === "officers" ? (officers.ok ? officers.data.count : null)
            : t.key === "matters" ? (matters.ok ? matters.data.count : null)
            : t.key === "ip" ? (ip.ok ? ip.data.count : null)
            : t.key === "permits" ? (permits.ok ? permits.data.count : null)
            : undefined,
        }))}
      >
        {tab === "ownership" && cap && owners && boReview && (
          <>
            {cap.ok ? <CapTableView table={cap.data} /> : <Unavailable what="The share register" error={cap.error} />}
            <div className="border-t border-slate-100 dark:border-slate-800">
              <h3 className="px-5 pt-5 text-[13px] font-semibold text-navy-950 dark:text-slate-100">Beneficial owners</h3>
              {boReview.ok ? <BeneficialOwnerReviewView review={boReview.data} /> : <Unavailable what="The beneficial owner review" error={boReview.error} />}
              {owners.ok ? <BeneficialOwnersTable owners={owners.data.beneficial_owners ?? []} hrefFor={rowHref} /> : <Unavailable what="The beneficial owner declarations" error={owners.error} />}
            </div>
          </>
        )}
        {tab === "officers" && (officers.ok ? <OfficersTable officers={officers.data.officers ?? []} hrefFor={rowHref} /> : <Unavailable what="The officer register" error={officers.error} />)}
        {tab === "matters" && (
          <div className="flex items-center justify-end gap-3 px-5 pt-4 text-[12px]">
            <span className="text-slate-500">{first(params.archived) === "1" ? "Showing archived matters" : "Archived matters are hidden"}</span>
            <Link href={`${href(entity, "matters")}${first(params.archived) === "1" ? "" : "&archived=1"}`} className="font-medium text-navy-700 hover:underline dark:text-slate-200">
              {first(params.archived) === "1" ? "Show current matters" : "Show archived"}
            </Link>
          </div>
        )}
        {tab === "matters" && (matters.ok ? <MattersTable matters={matters.data.matters ?? []} hrefFor={rowHref} /> : <Unavailable what="The legal matters register" error={matters.error} />)}
        {tab === "ip" && (ip.ok ? <IPTable assets={ip.data.assets ?? []} hrefFor={rowHref} /> : <Unavailable what="The IP register" error={ip.error} />)}
        {tab === "ip" && <IPEncumbranceRegister identity={identity} entity={entity} hrefFor={rowHref} />}
        {tab === "permits" && (permits.ok ? <PermitsTable permits={permits.data.permits ?? []} hrefFor={rowHref} /> : <Unavailable what="The permits register" error={permits.error} />)}
        {tab === "permits" && <LicenceEvaluationsView evaluations={licenceEvals} />}
        {isOpsTab(tab) && (
          <OpsTab
            tab={tab}
            identity={identity}
            entity={entity}
            params={{ open: first(params.open), kind: first(params.kind), holder: first(params.holder), as_of: first(params.as_of), basis: first(params.basis), rtype: first(params.rtype), digest: first(params.digest), gov: governanceParams(params) }}
            correlationId={correlationId}
          />
        )}
        {tab === "calendar" && upcoming && legalCalendar && permitLeads && ipLeads && officerLeads && (
          <div className="space-y-4 p-5">
            <div>
              <h3 className="mb-2 flex items-center gap-2 text-[13px] font-semibold text-navy-950 dark:text-slate-100">
                <BookOpenCheck className="h-4 w-4" /> Overdue
              </h3>
              {overdue.ok ? <CalendarTable clocks={overdue.data} empty="Nothing is overdue." /> : <Unavailable what="The overdue calendar" error={overdue.error} />}
            </div>
            <div>
              <h3 className="mb-2 flex items-center gap-2 text-[13px] font-semibold text-navy-950 dark:text-slate-100">
                <CalendarClock className="h-4 w-4" /> Upcoming
              </h3>
              {upcoming.ok ? <CalendarTable clocks={upcoming.data} empty="Nothing is coming due." /> : <Unavailable what="The upcoming calendar" error={upcoming.error} />}
            </div>
            <div>
              <h3 className="mb-2 flex items-center gap-2 text-[13px] font-semibold text-navy-950 dark:text-slate-100">
                <Gavel className="h-4 w-4" /> Matter, IP, permit and officer dates
              </h3>
              <LegalDeadlinesView calendar={legalCalendar} hrefFor={(t, id) => href(entity, t, id)} />
            </div>
            <div>
              <h3 className="mb-2 flex items-center gap-2 text-[13px] font-semibold text-navy-950 dark:text-slate-100">
                <ShieldAlert className="h-4 w-4" /> Register dates with no certified deadline
              </h3>
              <RegisterFeedGapsView gaps={feedGaps} />
              <div className="mt-3 space-y-3">
                <FeedReevaluate entityId={entity} correlationId={correlationId} />
                <FeedIntakeView log={feedIntake} />
              </div>
            </div>
            <div>
              <h3 className="mb-2 flex items-center gap-2 text-[13px] font-semibold text-navy-950 dark:text-slate-100">
                <ListChecks className="h-4 w-4" /> Feed rules
              </h3>
              <FeedRulesView rules={feedRules} entityId={entity} correlationId={correlationId} />
            </div>
            <div>
              <h3 className="mb-2 flex items-center gap-2 text-[13px] font-semibold text-navy-950 dark:text-slate-100">
                <BellRing className="h-4 w-4" /> Permit renewal schedule
              </h3>
              <PermitRenewalScheduleView schedule={renewalSchedule} hrefFor={(id) => href(entity, "permits", id)} />
            </div>
            <div>
              <h3 className="mb-2 flex items-center gap-2 text-[13px] font-semibold text-navy-950 dark:text-slate-100">
                <BellRing className="h-4 w-4" /> Notice lead times
              </h3>
              <LeadTimesView permits={permitLeads} ip={ipLeads} officers={officerLeads} />
            </div>
          </div>
        )}
      </RegisterCard>

      <ControlsFooter right="corporate-actions · contract-lifecycle · filing-tracker · obligations · live data">
        Every change is a new recorded entry made by the service under your own permissions; the console only sends it. Holder and person identity are UNVERIFIED, eligibility NOT_CHECKED, and IP and permit numbers are not checked with the issuing office: the registers carry them as given. Restricted legal matters are shown only to people on their access list.
      </ControlsFooter>
    </div>
  );
}
