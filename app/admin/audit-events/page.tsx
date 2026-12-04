import type { Metadata } from "next";
import Form from "next/form";
import { Building2, CalendarDays, Lock, PackageOpen } from "lucide-react";
import { cn } from "@/lib/utils";
import { PageHeader } from "@/components/admin/shared";
import { ControlCards, ControlsFooter, RegisterCard } from "@/components/admin/console";
import { FilterSelect } from "@/components/admin/console/FilterSelect";
import { SignInAgain } from "@/components/admin/authorization/kit";
import { currentSession } from "@/lib/authz-inbox";
import { explainAuditError } from "@/lib/api/audit-events";
import {
  BASE,
  PERIODS,
  TABS,
  daysOf,
  href,
  loadAudit,
  loadOpenEvent,
  loadRedactions,
  pageOf,
  tabOf,
  type Query,
} from "@/components/admin/audit-events/console/data";
import { AuditKpis, AuditPanels } from "@/components/admin/audit-events/console/overview";
import { EventPager, EventTable, EventToolbar, IntegrityTab } from "@/components/admin/audit-events/console/register";
import { EventDrawer } from "@/components/admin/audit-events/console/drawer";
import { VerifyChain } from "@/components/admin/audit-events/console/VerifyChain";
import { exportsRegister } from "@/components/admin/audit-events/console/exports";
import { RequestExportDialog, SealArchiveDialog } from "@/components/admin/audit-events/console/ExportDialogs";
import { RegisterView } from "@/components/admin/authorization/console/register";

export const metadata: Metadata = { title: "Audit Event Store | Zoiko Suite" };

function Unavailable({ what, message }: { what: string; message: string }) {
  return (
    <div className="rounded-xl border border-amber-200 bg-amber-50/70 px-4 py-3 text-[12.5px] text-amber-900 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200">
      <span className="font-semibold">{what} could not be read.</span> {message}
    </div>
  );
}

/** The period selector: a GET form that keeps every other parameter. */
function PeriodSelect({ query }: { query: Query }) {
  return (
    <Form action={BASE} scroll={false} className="inline-flex items-center gap-2">
      {Object.entries(query).map(([k, v]) => (k !== "days" && k !== "page" && v ? <input key={k} type="hidden" name={k} value={v} /> : null))}
      <FilterSelect
        name="days"
        aria-label="Period"
        defaultValue={String(daysOf(query))}
        options={PERIODS}
        icon={<CalendarDays className="h-4 w-4" />}
        className="min-w-44"
        selectClassName="h-10 border-slate-300 text-sm text-navy-900 dark:border-slate-700"
      />
    </Form>
  );
}

export default async function AuditEventsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const query: Query = Object.fromEntries(Object.entries(params).map(([k, v]) => [k, Array.isArray(v) ? v[0] : v]));
  const tab = tabOf(query);
  query.tab = tab === "events" ? undefined : tab;

  const current = await currentSession();
  if (!current) {
    return (
      <div className="mx-auto max-w-3xl rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
        <SignInAgain returnTo={BASE} />
      </div>
    );
  }

  const identity = current.identity;
  const days = daysOf(query);
  const { page, size } = pageOf(query);
  const data = await loadAudit(identity, query);

  // Open the newest event in the inspector, as the other registers do. A reader
  // who closed it (?drawer=closed) keeps it closed until they pick a row.
  const firstRow = data.events?.data?.events[0];
  if (tab === "events" && !query.id && query.drawer !== "closed" && firstRow) {
    data.open = await loadOpenEvent(firstRow.event_id, identity);
  }
  const selectedId = query.id ?? (data.open ? firstRow?.event_id : undefined);

  // The redaction log is read only for the export whose inspector is open: the
  // first row when no ?id is given, none when the reader closed the drawer.
  let redactions: Awaited<ReturnType<typeof loadRedactions>> | null = null;
  if (tab === "exports" && data.exports.data) {
    const openId = query.id === undefined ? data.exports.data[0]?.export_id : query.id || undefined;
    if (openId && data.exports.data.some((e) => e.export_id === openId)) redactions = await loadRedactions(identity, openId);
  }
  const summary = data.summary.data;
  const drawer = tab === "events" && data.open ? <EventDrawer open={data.open} query={query} entities={data.entities} /> : null;

  return (
    <div className="space-y-5">
      <PageHeader
        title="Audit Event Store"
        description="The append-only audit event store: every event the platform's services record, each carrying the hash of the one before it, so an altered or missing event is detectable. Events are never edited or deleted here."
        actions={
          <>
            <PeriodSelect query={query} />
            <VerifyChain />
            <SealArchiveDialog />
            <RequestExportDialog legalEntityId={identity.legalEntityId ?? ""} archives={data.archives.data} />
          </>
        }
      />

      {data.summary.error ? (
        <Unavailable what="The audit summary" message={explainAuditError(data.summary.error)} />
      ) : summary ? (
        <>
          <AuditKpis summary={summary} days={days} exports={data.exports} />
          <AuditPanels summary={summary} days={days} />
        </>
      ) : null}

      <div className={cn("grid min-w-0 grid-cols-1 items-start gap-4", drawer && "2xl:grid-cols-[minmax(0,1fr)_19rem]")}>
        <RegisterCard
          active={tab}
          tabs={TABS.map((t) => ({
            key: t.key,
            label: t.label,
            count: t.key === "events" ? (data.events?.data?.total ?? summary?.total) : t.key === "exports" ? data.exports.data?.length : undefined,
            href: href({ days: query.days }, { tab: t.key === "events" ? undefined : t.key }),
          }))}
        >
          {tab === "events" && <EventToolbar query={query} summary={summary} entities={data.entities} />}
          {tab === "events" &&
            (data.events?.error ? (
              <div className="p-5">
                <Unavailable what="The event register" message={explainAuditError(data.events.error)} />
              </div>
            ) : data.events?.data ? (
              <>
                <EventTable rows={data.events.data.events} query={query} entities={data.entities} selectedId={selectedId} />
                <EventPager query={query} page={page} size={size} total={data.events.data.total} />
              </>
            ) : null)}

          {tab === "exports" && (
            <RegisterView
              spec={exportsRegister({ rows: data.exports.data ?? [], error: data.exports.error, me: identity.principalId ?? "", query, redactions })}
              query={query}
            />
          )}

          {tab === "integrity" &&
            (summary ? (
              <IntegrityTab summary={summary} />
            ) : (
              <div className="p-5">
                <Unavailable what="The integrity results" message={data.summary.error ? explainAuditError(data.summary.error) : "No summary was returned."} />
              </div>
            ))}
        </RegisterCard>
        {drawer}
      </div>

      <ControlCards
        cards={[
          {
            icon: Lock,
            title: "Append-only by design",
            body: "Events cannot be edited or deleted: the database rejects it. Each event carries the hash of the one before it, so an altered or missing event is detectable.",
          },
          {
            icon: Building2,
            title: "Tenant-bound reads",
            body: "Every read is checked against the caller's tenant and a permission, and an archive belongs to one tenant. Nothing crosses tenants.",
          },
          {
            icon: PackageOpen,
            title: "Controlled evidence export",
            body: "An export states its purpose, is approved by a different person than the one who asked, and is sealed with a digest before it is delivered.",
          },
        ]}
      />

      <ControlsFooter right="audit-event-store-svc · live data">
        Required controls: events are append-only · every event is hash-chained to the one before it · reads need AUDIT_EVENT_READ · nothing here can edit or
        delete an event · an evidence export is approved by a different person than asked for it
      </ControlsFooter>
    </div>
  );
}
