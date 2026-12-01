// Audit Event Store console: URL state and the reads one render needs.
//
// Everything a reader can change lives in the URL (?tab, ?days, filters, ?page,
// ?size, ?id, ?pane), so a filtered view or an open event can be bookmarked and
// shared, and the page renders on the server with no client state.

import type { SessionIdentity } from "@/lib/auth";
import type { ApiError } from "@/lib/api/client";
import type { AuditEventRow, EventDetail, EventsSummary } from "@/lib/api/audit-event-summary";
import { getAuditEvent, getAuditSummary, listAuditEvents } from "@/lib/api/audit-events";
import { listEntities, type LegalEntity } from "@/lib/api/tenants";
import { listArchives, listExports, listRedactions } from "@/lib/api/exports";
import type { ArchiveRow, AuditExport, Redaction } from "@/lib/api/export-summary";

export const BASE = "/admin/audit-events";

export type Query = Record<string, string | undefined>;

export const TABS = [
  { key: "events", label: "All events" },
  { key: "integrity", label: "Integrity" },
  { key: "exports", label: "Evidence exports" },
] as const;
export type TabKey = (typeof TABS)[number]["key"];

export const PERIODS = [
  ["7", "Last 7 days"],
  ["14", "Last 14 days"],
  ["30", "Last 30 days"],
  ["90", "Last 90 days"],
] as const;
export const DEFAULT_DAYS = 14;

export const PAGE_SIZES = [10, 25, 50] as const;

/** The register filters the URL can carry. `q` is an exact correlation id. */
export const FILTER_KEYS = ["q", "type", "entity", "actor"] as const;

/** A link to this page with `changes` applied over `base` (undefined drops a key). */
export function href(base: Query, changes: Query = {}): string {
  const merged: Query = { ...base, ...changes };
  const params = new URLSearchParams();
  for (const [k, v] of Object.entries(merged)) if (v !== undefined && v !== "") params.set(k, v);
  const s = params.toString();
  return s ? `${BASE}?${s}` : BASE;
}

export function tabOf(q: Query): TabKey {
  return TABS.some((t) => t.key === q.tab) ? (q.tab as TabKey) : "events";
}

export function daysOf(q: Query): number {
  const n = Number(q.days);
  return PERIODS.some(([d]) => Number(d) === n) ? n : DEFAULT_DAYS;
}

export function pageOf(q: Query): { page: number; size: number } {
  const page = Math.max(1, Math.floor(Number(q.page) || 1));
  const size = (PAGE_SIZES as readonly number[]).includes(Number(q.size)) ? Number(q.size) : 10;
  return { page, size };
}

export function isFiltered(q: Query): boolean {
  return FILTER_KEYS.some((k) => !!q[k]);
}

/** The stored_at window the period selector names, as RFC 3339 the service accepts. */
export function windowOf(q: Query, now: Date = new Date()): { from: string; to: string } {
  const to = now;
  const from = new Date(to.getTime() - daysOf(q) * 24 * 60 * 60 * 1000);
  const rfc = (d: Date) => d.toISOString().replace(/\.\d{3}Z$/, "Z");
  return { from: rfc(from), to: rfc(to) };
}

/** One read's outcome, kept with its error so a panel can say what failed. */
export type Read<T> = { data: T | null; error: ApiError | null };

export type EventPage = { events: AuditEventRow[]; total: number; hashChainValid: boolean };

export type OpenEvent = {
  detail: Read<EventDetail>;
  /** Other events carrying the same correlation id. */
  related: Read<EventPage> | null;
};

export type AuditData = {
  summary: Read<EventsSummary>;
  events: Read<EventPage> | null;
  entities: Map<string, LegalEntity>;
  open: OpenEvent | null;
  /** Evidence exports for the signed-in legal entity (reporting-orchestration-svc). */
  exports: Read<AuditExport[]>;
  /** Sealed archives an export can be cut from (audit-event-store-svc). */
  archives: Read<ArchiveRow[]>;
};

const NO_ENTITY: ApiError = { kind: "http", status: 400, message: "Your session names no legal entity, and exports are read per legal entity." };

/** Every read one render needs, in parallel. */
export async function loadAudit(identity: SessionIdentity, q: Query): Promise<AuditData> {
  const tab = tabOf(q);
  const { page, size } = pageOf(q);
  const { from, to } = windowOf(q);

  const entity = identity.legalEntityId ?? "";
  const asRead = <T,>(r: { ok: true; data: T } | { ok: false; error: ApiError }): Read<T> =>
    r.ok ? { data: r.data, error: null } : { data: null, error: r.error };

  const [summary, events, entities, open, exportsRead, archivesRead] = await Promise.all([
    getAuditSummary({ from, to, entity: q.entity }, identity).then((r) =>
      r.ok ? ({ data: r.summary, error: null } as Read<EventsSummary>) : ({ data: null, error: r.error } as Read<EventsSummary>),
    ),
    tab === "events"
      ? listAuditEvents(
          {
            from,
            to,
            entity: q.entity,
            actor: q.actor,
            eventType: q.type,
            correlationId: q.q?.trim() || undefined,
            limit: size,
            offset: (page - 1) * size,
          },
          identity,
        ).then((r) =>
          r.ok
            ? ({ data: { events: r.events, total: r.total, hashChainValid: r.hashChainValid }, error: null } as Read<EventPage>)
            : ({ data: null, error: r.error } as Read<EventPage>),
        )
      : Promise.resolve(null),
    identity.tenantId ? listEntities(identity.tenantId, identity) : Promise.resolve(null),
    tab === "events" && q.id ? loadOpenEvent(q.id, identity) : Promise.resolve(null),
    entity ? listExports(identity, entity).then(asRead) : Promise.resolve<Read<AuditExport[]>>({ data: null, error: NO_ENTITY }),
    listArchives(identity).then(asRead),
  ]);

  const byId = new Map<string, LegalEntity>();
  if (entities && entities.ok) for (const e of entities.data) byId.set(e.legal_entity_id, e);
  return { summary, events, entities: byId, open, exports: exportsRead, archives: archivesRead };
}

/** One event, plus the other events that share its correlation id. */
export async function loadOpenEvent(id: string, identity: SessionIdentity): Promise<OpenEvent> {
  const found = await getAuditEvent(id, identity);
  const detail: Read<EventDetail> = found.ok ? { data: found.detail, error: null } : { data: null, error: found.error };

  let related: Read<EventPage> | null = null;
  const correlation = found.ok ? found.detail.correlation_id : "";
  if (correlation) {
    const rel = await listAuditEvents({ correlationId: correlation, limit: 25 }, identity);
    related = rel.ok
      ? { data: { events: rel.events.filter((e) => e.event_id !== id), total: rel.total, hashChainValid: rel.hashChainValid }, error: null }
      : { data: null, error: rel.error };
  }
  return { detail, related };
}

/** The entity's display name, else a short id. */
export function entityLabel(entities: Map<string, LegalEntity>, id: string): string {
  const e = entities.get(id);
  if (e) return e.trading_name || e.legal_name;
  if (!id) return "—";
  if (id === "PLATFORM" || id === "00000000-0000-0000-0000-00000000f001") return "Platform";
  return `${id.slice(0, 8)}…`;
}

/** The redactions recorded against one export, read only for the export whose inspector is open. */
export type ExportRedactions = { id: string; rows: Redaction[]; error: ApiError | null };

export async function loadRedactions(identity: SessionIdentity, exportId: string): Promise<ExportRedactions> {
  const r = await listRedactions(identity, exportId);
  return r.ok ? { id: exportId, rows: r.data, error: null } : { id: exportId, rows: [], error: r.error };
}
