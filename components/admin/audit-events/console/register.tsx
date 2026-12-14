// The Audit Event Store register: the toolbar, the table, its pager, and the
// Integrity tab. Everything is a link or a GET form, so the filtered view is the
// URL and the page needs no client state.

import Link from "next/link";
import { Badge } from "@/components/ui";
import {
  DrawerFacts,
  RegisterPager,
  RegisterTable,
  RegisterToolbar,
  TwoLine,
  type RegisterRowView,
} from "@/components/admin/console";
import {
  domainOf,
  formatUtc,
  integrityLabel,
  type AuditEventRow,
  type EventsSummary,
  type IntegrityStatus,
} from "@/lib/api/audit-event-summary";
import type { LegalEntity } from "@/lib/api/tenants";
import { BASE, entityLabel, href, isFiltered, type Query } from "./data";

const TONE = { VERIFIED: "success", LINKED_ONLY: "info", FAILED: "danger" } as const;

export function IntegrityBadge({ status }: { status: IntegrityStatus | undefined }) {
  const { label, detail } = integrityLabel(status);
  return (
    <Badge tone={status ? TONE[status] : "neutral"} title={detail} className="w-fit">
      {label}
    </Badge>
  );
}

/** A link that opens `id` in the inspector, keeping every filter. */
export function openHref(query: Query, id: string): string {
  return href(query, { id, pane: undefined, drawer: undefined });
}

export function EventToolbar({
  query,
  summary,
  entities,
}: {
  query: Query;
  summary: EventsSummary | null;
  entities: Map<string, LegalEntity>;
}) {
  // The type filter lists the period's busiest types; a type already chosen is
  // kept in the list even if it has since dropped out of the top ten.
  const types = new Set((summary?.by_event_type ?? []).map((t) => t.event_type));
  if (query.type) types.add(query.type);

  const keep: Record<string, string> = {};
  for (const k of ["days", "size", "actor"] as const) if (query[k]) keep[k] = query[k]!;

  return (
    <>
      <RegisterToolbar
        action={BASE}
        keep={keep}
        search={{ name: "q", value: query.q ?? "", placeholder: "Correlation ID (exact)" }}
        filters={[
          { name: "type", allLabel: "All event types", options: [...types].sort().map((t) => [t, t] as const), value: query.type ?? "" },
          {
            name: "entity",
            allLabel: "All entities",
            options: [...entities.values()].map((e) => [e.legal_entity_id, e.trading_name || e.legal_name] as const),
            value: query.entity ?? "",
          },
        ]}
        clearHref={isFiltered(query) ? href({ days: query.days }) : undefined}
      />
      {query.actor && (
        <p className="border-b border-slate-100 px-5 py-2 text-[12px] text-slate-600 dark:border-slate-800 dark:text-slate-300">
          Showing events by actor <span className="font-mono">{query.actor}</span> ·{" "}
          <Link href={href(query, { actor: undefined, page: undefined })} scroll={false} className="font-medium text-navy-600 hover:text-navy-800 dark:text-navy-300">
            Remove
          </Link>
        </p>
      )}
    </>
  );
}

const short = (id: string) => (id.length > 12 ? `${id.slice(0, 8)}…` : id);

export function EventTable({
  rows,
  query,
  entities,
  selectedId,
}: {
  rows: AuditEventRow[];
  query: Query;
  entities: Map<string, LegalEntity>;
  selectedId: string | undefined;
}) {
  const view: RegisterRowView[] = rows.map((e) => {
    const open = openHref(query, e.event_id);
    return {
      key: e.event_id,
      href: open,
      selected: e.event_id === selectedId,
      cells: [
        <TwoLine key="t" primary={formatUtc(e.stored_at, false)} secondary={formatUtc(e.stored_at).split(",")[0]} />,
        <Link key="e" href={open} scroll={false} className="block hover:underline">
          <TwoLine primary={e.event_type} secondary={`#${e.sequence_number} · ${e.source_service}`} />
        </Link>,
        <Badge key="d" tone="neutral" className="w-fit">
          {domainOf(e)}
        </Badge>,
        <span key="n" className="whitespace-nowrap">
          {entityLabel(entities, e.legal_entity_id)}
        </span>,
        <span key="a" className="whitespace-nowrap" title={e.principal_id || undefined}>
          {e.principal_name || (e.principal_id ? short(e.principal_id) : "—")}
        </span>,
        <IntegrityBadge key="i" status={e.integrity_status} />,
        e.correlation_id ? (
          <Link
            key="c"
            href={href(query, { q: e.correlation_id, page: undefined, id: undefined })}
            scroll={false}
            title={`Show events with correlation id ${e.correlation_id}`}
            className="block max-w-44 truncate font-mono text-[11.5px] text-navy-600 hover:underline dark:text-navy-300"
          >
            {e.correlation_id}
          </Link>
        ) : (
          "—"
        ),
      ],
    };
  });

  return (
    <RegisterTable
      columns={[
        { label: "Stored (UTC)" },
        { label: "Event type" },
        { label: "Domain" },
        { label: "Entity" },
        { label: "Actor" },
        { label: "Integrity" },
        { label: "Correlation ID" },
      ]}
      rows={view}
      empty={
        isFiltered(query)
          ? "No event matches these filters."
          : "No events were stored in this period. Services record events here automatically as they act; try a longer period."
      }
    />
  );
}

export function EventPager({ query, page, size, total }: { query: Query; page: number; size: number; total: number }) {
  return (
    <RegisterPager
      page={page}
      pageSize={size}
      total={total}
      noun="events"
      hrefFor={(p) => href(query, { page: p <= 1 ? undefined : String(p), id: undefined })}
    />
  );
}

/** The Integrity tab: what the checks counted, and what each result means. */
export function IntegrityTab({ summary }: { summary: EventsSummary }) {
  const { integrity: i } = summary;
  const n = (v: number) => v.toLocaleString("en-GB");
  return (
    <div className="grid gap-6 p-5 lg:grid-cols-2">
      <div>
        <h3 className="text-[13px] font-semibold text-navy-950 dark:text-slate-100">Checks on this period&apos;s events</h3>
        <DrawerFacts
          items={[
            { label: "Events in period", value: n(summary.total) },
            { label: "Events checked", value: n(i.checked) },
            { label: "Verified", value: n(i.verified) },
            { label: "Linked only", value: n(i.linked_only) },
            { label: "Failed", value: n(i.failed) },
          ]}
        />
        {i.truncated && (
          <p className="mt-3 rounded-lg bg-slate-50 px-3 py-2.5 text-[12px] leading-relaxed text-slate-600 dark:bg-slate-800/50 dark:text-slate-300">
            This period holds more events than are re-checked at once, so only the newest {n(i.checked)} were checked. Use Verify integrity in the header to check
            the whole chain.
          </p>
        )}
      </div>
      <div>
        <h3 className="text-[13px] font-semibold text-navy-950 dark:text-slate-100">What each result means</h3>
        <dl className="mt-1 divide-y divide-slate-100 dark:divide-slate-800">
          {(["VERIFIED", "LINKED_ONLY", "FAILED"] as const).map((s) => (
            <div key={s} className="py-3">
              <dt>
                <IntegrityBadge status={s} />
              </dt>
              <dd className="mt-1.5 text-[12px] leading-relaxed text-slate-600 dark:text-slate-300">{integrityLabel(s).detail}</dd>
            </div>
          ))}
        </dl>
        <p className="mt-2 text-[12px] leading-relaxed text-slate-500 dark:text-slate-400">
          These checks cover each event against the one before it. <span className="font-medium">Verify integrity</span> in the header re-checks every link in the
          whole chain, across all tenants, and reports only a verdict and a count.
        </p>
      </div>
    </div>
  );
}
