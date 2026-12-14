// The immutable event inspector: one event's summary, the result of each
// integrity check behind it, and the other events that share its correlation id.

import Link from "next/link";
import type { ReactNode } from "react";
import { CheckCircle2, MinusCircle, ShieldCheck, XCircle } from "lucide-react";
import { ButtonLink, DetailDrawer, DrawerFacts, DrawerNote } from "@/components/admin/console";
import { CopyableId } from "@/components/admin/shared/CopyableId";
import { domainOf, formatUtc, integrityLabel, type EventDetail } from "@/lib/api/audit-event-summary";
import { explainAuditError } from "@/lib/api/audit-events";
import type { LegalEntity } from "@/lib/api/tenants";
import { cn } from "@/lib/utils";
import { entityLabel, href, type OpenEvent, type Query } from "./data";
import { openHref } from "./register";

const PANES = ["summary", "integrity", "related"] as const;
type Pane = (typeof PANES)[number];

function paneOf(q: Query): Pane {
  return PANES.includes(q.pane as Pane) ? (q.pane as Pane) : "summary";
}

/** A payload value as one readable line: strings as they are, anything else as compact JSON. */
function show(v: unknown): string {
  const s = typeof v === "string" ? v : JSON.stringify(v);
  return s.length > 160 ? `${s.slice(0, 157)}…` : s;
}

function Check({ state, title, children }: { state: "ok" | "fail" | "na"; title: string; children?: ReactNode }) {
  const Icon = state === "ok" ? CheckCircle2 : state === "fail" ? XCircle : MinusCircle;
  return (
    <li className="flex items-start gap-3 py-3">
      <Icon
        aria-hidden
        className={cn(
          "mt-0.5 h-[18px] w-[18px] shrink-0",
          state === "ok" && "text-emerald-600 dark:text-emerald-400",
          state === "fail" && "text-rose-600 dark:text-rose-400",
          state === "na" && "text-slate-400",
        )}
      />
      <div className="min-w-0">
        <p className="text-[12.5px] font-semibold text-navy-950 dark:text-slate-100">
          {title} <span className="sr-only">{state === "ok" ? "passed" : state === "fail" ? "failed" : "not applicable"}</span>
        </p>
        {children && <p className="mt-0.5 text-[12px] leading-snug text-slate-500 dark:text-slate-400">{children}</p>}
      </div>
    </li>
  );
}

function SummaryPane({ d, entities, query }: { d: EventDetail; entities: Map<string, LegalEntity>; query: Query }) {
  const payload = Object.entries(d.payload ?? {});
  return (
    <>
      <DrawerFacts
        items={[
          { label: "Event ID", value: <CopyableId value={d.event_id} label={d.event_id} className="max-w-48 truncate" /> },
          { label: "Domain", value: domainOf(d) },
          { label: "Producer", value: d.source_service },
          { label: "Schema version", value: d.schema_version || "—" },
          { label: "Entity", value: entityLabel(entities, d.legal_entity_id) },
          { label: "Actor", value: d.principal_name || d.principal_id || "—" },
          {
            label: "Correlation",
            value: d.correlation_id ? (
              <Link
                href={href(query, { q: d.correlation_id, id: undefined, page: undefined })}
                scroll={false}
                className="break-all font-mono text-[11.5px] text-navy-600 hover:underline dark:text-navy-300"
              >
                {d.correlation_id}
              </Link>
            ) : (
              "—"
            ),
          },
          ...(d.causation_id ? [{ label: "Caused by", value: <CopyableId value={d.causation_id} label={d.causation_id} className="max-w-48 truncate" /> }] : []),
          { label: "Sequence", value: `#${d.sequence_number.toLocaleString("en-GB")}` },
          { label: "Stored", value: formatUtc(d.stored_at) },
        ]}
      />
      {payload.length > 0 && (
        <>
          <h3 className="mt-4 text-[12px] font-semibold text-navy-950 dark:text-slate-100">Payload</h3>
          <DrawerFacts
            items={payload.map(([k, v]) => ({ label: k, value: <span className="font-mono text-[11.5px] font-medium">{show(v)}</span> }))}
          />
        </>
      )}
    </>
  );
}

function IntegrityPane({ d }: { d: EventDetail }) {
  const i = d.integrity;
  const verdict = integrityLabel(i.status);
  const seq = d.sequence_number;
  const genesis = seq === 1;
  const contiguous = genesis ? true : i.predecessor_sequence === seq - 1;

  return (
    <>
      <p className="text-[12px] leading-relaxed text-slate-600 dark:text-slate-300">{verdict.detail}</p>
      <ul className="mt-1 divide-y divide-slate-100 dark:divide-slate-800">
        <Check state={i.payload_hash_matches === null ? "na" : i.payload_hash_matches ? "ok" : "fail"} title="Payload hash">
          {i.payload_hash_matches === null
            ? "Cannot be re-derived: the event was stored before the hash scheme was recorded."
            : i.payload_hash_matches
              ? `The stored payload re-hashes to the recorded hash (${i.payload_hash_scheme}).`
              : "The stored payload no longer re-hashes to the recorded hash."}
        </Check>
        <Check state={i.previous_link_matches ? "ok" : "fail"} title="Link to the previous event">
          {genesis
            ? "This is the first event in the chain; nothing precedes it."
            : i.previous_link_matches
              ? `Its previous-hash equals the payload hash of event #${i.predecessor_sequence}.`
              : "Its previous-hash does not match the payload hash of the event before it."}
        </Check>
        <Check state={contiguous ? "ok" : "fail"} title="No gap in the sequence">
          {contiguous
            ? genesis
              ? "Sequence starts at 1."
              : `Event #${i.predecessor_sequence} immediately precedes #${seq}.`
            : `Event #${seq - 1} is missing, so an event may have been removed.`}
        </Check>
      </ul>
      <h3 className="mt-3 text-[12px] font-semibold text-navy-950 dark:text-slate-100">Hash receipt</h3>
      <DrawerFacts
        items={[
          { label: "Payload hash", value: <CopyableId value={d.payload_hash} label={d.payload_hash} className="max-w-48 truncate font-mono text-[11.5px]" /> },
          {
            label: "Previous hash",
            value: d.previous_hash ? <CopyableId value={d.previous_hash} label={d.previous_hash} className="max-w-48 truncate font-mono text-[11.5px]" /> : "—",
          },
          { label: "Checked", value: formatUtc(i.checked_at) },
        ]}
      />
      <DrawerNote>This checks one event against its neighbour. Verify integrity in the page header re-checks every link in the whole chain.</DrawerNote>
    </>
  );
}

function RelatedPane({ open, query }: { open: OpenEvent; query: Query }) {
  if (!open.related) return <DrawerNote>This event has no correlation id, so it is not linked to any other event.</DrawerNote>;
  if (open.related.error) return <DrawerNote>{explainAuditError(open.related.error)}</DrawerNote>;
  const events = open.related.data?.events ?? [];
  if (events.length === 0) return <DrawerNote>No other event shares this correlation id.</DrawerNote>;
  return (
    <ul className="divide-y divide-slate-100 dark:divide-slate-800">
      {events.map((e) => (
        <li key={e.event_id} className="py-2.5">
          <Link href={openHref(query, e.event_id)} scroll={false} className="block hover:underline">
            <span className="block truncate text-[12.5px] font-semibold text-navy-950 dark:text-slate-100">{e.event_type}</span>
            <span className="block text-[11.5px] text-slate-500 dark:text-slate-400">
              #{e.sequence_number} · {formatUtc(e.stored_at)}
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

export function EventDrawer({ open, query, entities }: { open: OpenEvent; query: Query; entities: Map<string, LegalEntity> }) {
  const closeHref = href(query, { id: undefined, pane: undefined, drawer: "closed" });

  if (!open.detail.data) {
    return (
      <aside aria-label="Immutable event inspector" className="border-t border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900 xl:border-l xl:border-t-0">
        <p className="text-[12.5px] font-semibold text-navy-950 dark:text-slate-100">Immutable event inspector</p>
        <DrawerNote>{open.detail.error ? explainAuditError(open.detail.error) : "This event could not be read."}</DrawerNote>
        <Link href={closeHref} scroll={false} className="mt-3 inline-block text-[12.5px] font-medium text-navy-600 hover:text-navy-800 dark:text-navy-300">
          Close
        </Link>
      </aside>
    );
  }

  const d = open.detail.data;
  const pane = paneOf(query);
  const verdict = integrityLabel(d.integrity.status);
  const base = { ...query, id: d.event_id };

  return (
    <DetailDrawer
      heading="Immutable event inspector"
      closeHref={closeHref}
      icon={ShieldCheck}
      title={d.event_type}
      subtitle={`${formatUtc(d.stored_at)} · #${d.sequence_number.toLocaleString("en-GB")}`}
      status={{ label: verdict.label, tone: d.integrity.status === "VERIFIED" ? "success" : d.integrity.status === "FAILED" ? "danger" : "info" }}
      panes={[
        { key: "summary", label: "Summary", href: href(base, { pane: undefined }) },
        { key: "integrity", label: "Integrity", href: href(base, { pane: "integrity" }) },
        { key: "related", label: `Related${open.related?.data ? ` (${open.related.data.events.length})` : ""}`, href: href(base, { pane: "related" }) },
      ]}
      activePane={pane}
      actions={
        <>
          {d.correlation_id && (
            <ButtonLink href={href(query, { q: d.correlation_id, id: undefined, page: undefined })}>Same correlation</ButtonLink>
          )}
          {d.principal_id && <ButtonLink href={href(query, { actor: d.principal_id, id: undefined, page: undefined })}>Same actor</ButtonLink>}
        </>
      }
    >
      {pane === "summary" && <SummaryPane d={d} entities={entities} query={query} />}
      {pane === "integrity" && <IntegrityPane d={d} />}
      {pane === "related" && <RelatedPane open={open} query={query} />}
    </DetailDrawer>
  );
}
