import type { Metadata } from "next";
import { BookOpenCheck, CalendarClock, FileBadge2, Gavel, ShieldAlert, Users } from "lucide-react";
import { PageHeader } from "@/components/admin/shared";
import { ControlsFooter, KpiCard, KpiGrid, LifecycleStrip, RegisterCard } from "@/components/admin/console";
import { SignInAgain } from "@/components/admin/authorization/kit";
import {
  CalendarTable,
  CapTableView,
  IPTable,
  MattersTable,
  OfficersTable,
  PermitsTable,
} from "@/components/admin/registers/tables";
import { currentSession } from "@/lib/authz-inbox";
import type { ApiError } from "@/lib/api/client";
import {
  explainRegisterError,
  expiringWithin,
  getBoard,
  getCapTable,
  listCalendar,
  listIPAssets,
  listMatters,
  listOfficers,
  listPermits,
  openMatterCount,
  permitsNeedingAttention,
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
] as const;
type TabKey = (typeof TABS)[number]["key"];

type Params = Record<string, string | string[] | undefined>;

const first = (v: string | string[] | undefined): string | undefined => (Array.isArray(v) ? v[0] : v);

function href(entity: string, tab: TabKey): string {
  const p = new URLSearchParams({ tab });
  if (entity) p.set("entity", entity);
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

  const [cap, officers, board, matters, ip, permits, overdue, upcoming] = await Promise.all([
    getCapTable(identity, entity),
    listOfficers(identity, entity),
    getBoard(identity, entity),
    listMatters(identity, entity),
    listIPAssets(identity, entity),
    listPermits(identity, entity),
    listCalendar(identity, entity, "overdue"),
    listCalendar(identity, entity, "upcoming"),
  ]);

  const kpi = {
    directors: board.ok ? board.data.count : null,
    matters: matters.ok ? openMatterCount(matters.data.matters) : null,
    ip: ip.ok ? expiringWithin(ip.data.assets, 90) : null,
    permits: permits.ok ? permitsNeedingAttention(permits.data.permits) : null,
    overdue: overdue.ok ? overdue.data.length : null,
  };
  const show = (n: number | null) => (n === null ? "—" : n);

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
        {tab === "ownership" && (cap.ok ? <CapTableView table={cap.data} /> : <Unavailable what="The share register" error={cap.error} />)}
        {tab === "officers" && (officers.ok ? <OfficersTable officers={officers.data.officers ?? []} /> : <Unavailable what="The officer register" error={officers.error} />)}
        {tab === "matters" && (matters.ok ? <MattersTable matters={matters.data.matters ?? []} /> : <Unavailable what="The legal matters register" error={matters.error} />)}
        {tab === "ip" && (ip.ok ? <IPTable assets={ip.data.assets ?? []} /> : <Unavailable what="The IP register" error={ip.error} />)}
        {tab === "permits" && (permits.ok ? <PermitsTable permits={permits.data.permits ?? []} /> : <Unavailable what="The permits register" error={permits.error} />)}
        {tab === "calendar" && (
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
          </div>
        )}
      </RegisterCard>

      <ControlsFooter right="corporate-actions · contract-lifecycle · filing-tracker · obligations · live data">
        Read-only view. Holder and person identity are UNVERIFIED, eligibility NOT_CHECKED, and IP and permit numbers are not checked with the issuing office: the registers carry them as given. Restricted legal matters are shown only to people on their access list.
      </ControlsFooter>
    </div>
  );
}
