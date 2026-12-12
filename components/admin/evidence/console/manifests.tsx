// The Manifests and Workflow history registers. A manifest is a sealed set of
// evidence records: the register lists them, the inspector shows what is inside
// and can recompute the checksum. Workflow history is the transition log for
// this company, read-only.

import { Download, History, PackageCheck } from "lucide-react";
import { DetailDrawer, DrawerFacts, DrawerNote } from "@/components/admin/console";
import { Chip, Mono, short, who, type RegisterSpec } from "@/components/admin/authorization/console/register";
import {
  countBySource,
  humanise,
  manifestStatusLabel,
  scenarioLabel,
  sourceLabel,
  SCENARIO_CODES,
  type ManifestRecord,
  type ManifestRow,
  type WorkflowEvent,
} from "@/lib/api/manifest-summary";
import { explainManifestError } from "@/lib/api/manifests";
import { formatDateTime } from "@/lib/format";
import type { ApiError } from "@/lib/api/client";
import type { EvidenceData } from "./data";
import { VerifyManifestDialog } from "./forms";
import { BASE } from "./shared";

const TONE: Record<string, "success" | "warning" | "danger" | "neutral" | "info"> = { GENERATED: "success", PENDING: "warning", FAILED: "danger" };

function Problem({ error, what }: { error: ApiError; what: string }) {
  const forbidden = error.status === 403;
  return (
    <div className="px-5 py-6 text-sm text-slate-600 dark:text-slate-300">
      {forbidden ? `You don't have access to ${what}. ` : `${what[0].toUpperCase()}${what.slice(1)} could not be read. `}
      {explainManifestError(error.message)}
    </div>
  );
}

export type ManifestDetail = { id: string; rows: ManifestRecord[]; error: ApiError | null } | null;

export function manifestsRegister(data: EvidenceData, detail: ManifestDetail): RegisterSpec {
  const rows = data.manifests.rows;
  const byId = new Map(rows.map((m) => [m.manifest_id, m]));
  return {
    base: BASE,
    problem: (error) => <Problem error={error} what="evidence manifests" />,
    noun: "manifests",
    what: "evidence manifests",
    idColumn: "Manifest",
    columns: [{ label: "For" }, { label: "Requested by" }, { label: "Generated" }, { label: "Status" }],
    searchPlaceholder: "Search reference, purpose or person",
    empty: "No manifest has been generated for this company. Use “Generate manifest” to seal the first one.",
    error: data.manifests.error,
    note: rows.length >= 200 ? "The service returns at most 200 manifests at once, so older ones may not be listed." : undefined,
    filters: [
      { name: "status", allLabel: "Any status", options: [["GENERATED", "Generated"], ["PENDING", "Pending"], ["FAILED", "Failed"]] },
      { name: "scenario", allLabel: "Any purpose", options: SCENARIO_CODES.map((c) => [c, scenarioLabel(c)] as const) },
    ],
    rows: rows.map((m) => ({
      id: m.manifest_id,
      idLabel: short(m.manifest_id),
      search: [m.manifest_id, m.scenario_type, scenarioLabel(m.scenario_type), m.requested_by, who(m.requested_by), m.checksum_sha256 ?? ""].join(" "),
      facets: { status: m.status, scenario: m.scenario_type },
      cells: [
        scenarioLabel(m.scenario_type),
        who(m.requested_by),
        <span key="g" className="whitespace-nowrap tabular-nums">{formatDateTime(m.generated_at ?? m.requested_at)}</span>,
        <Chip key="s" label={manifestStatusLabel(m.status)} tone={TONE[m.status] ?? "neutral"} />,
      ],
    })),
    drawer: (id, links) => {
      const m = byId.get(id);
      return m ? <ManifestDrawer m={m} detail={detail?.id === id ? detail : null} close={links.close} /> : null;
    },
  };
}

function ManifestDrawer({ m, detail, close }: { m: ManifestRow; detail: ManifestDetail; close: string }) {
  const sealed = m.status === "GENERATED";
  return (
    <DetailDrawer
      heading="Manifest"
      closeHref={close}
      icon={PackageCheck}
      title={`${scenarioLabel(m.scenario_type)} manifest`}
      subtitle={short(m.manifest_id)}
      status={{ label: manifestStatusLabel(m.status), tone: TONE[m.status] ?? "neutral" }}
      actions={
        sealed ? (
          <>
            <VerifyManifestDialog id={m.manifest_id} />
            <a
              href={`/admin/evidence/manifests/${m.manifest_id}/download`}
              className="inline-flex items-center gap-1.5 rounded-lg bg-gold-500 px-3 py-1.5 text-[12.5px] font-semibold text-white shadow-sm shadow-gold-600/20 hover:bg-gold-600"
            >
              <Download className="h-4 w-4" />
              Download
            </a>
          </>
        ) : null
      }
    >
      <DrawerFacts
        items={[
          { label: "Purpose", value: scenarioLabel(m.scenario_type) },
          { label: "Requested by", value: who(m.requested_by) },
          { label: "Requested", value: formatDateTime(m.requested_at) },
          { label: "Generated", value: m.generated_at ? formatDateTime(m.generated_at) : "—" },
          { label: "Company", value: <Mono>{m.legal_entity_id}</Mono> },
          { label: "Checksum", value: m.checksum_sha256 ? <Mono>{m.checksum_sha256}</Mono> : "Not sealed" },
          { label: "Reference", value: <Mono>{m.manifest_id}</Mono> },
        ]}
      />
      {m.failure_reason && <DrawerNote>Failed: {m.failure_reason}</DrawerNote>}
      <Contents detail={detail} sealed={sealed} />
    </DetailDrawer>
  );
}

function Contents({ detail, sealed }: { detail: ManifestDetail; sealed: boolean }) {
  if (!sealed) return <DrawerNote>A manifest that did not complete holds no sealed records.</DrawerNote>;
  if (!detail) return <DrawerNote>Open this manifest to read the records inside it.</DrawerNote>;
  if (detail.error) return <DrawerNote>The records could not be read. {explainManifestError(detail.error.message)}</DrawerNote>;
  if (detail.rows.length === 0) return <DrawerNote>This manifest was sealed with no records in it.</DrawerNote>;
  const sources = countBySource(detail.rows);
  return (
    <div className="space-y-2">
      <p className="text-[12px] font-semibold text-navy-950 dark:text-slate-100">
        {detail.rows.length} {detail.rows.length === 1 ? "record" : "records"} sealed
      </p>
      <ul className="space-y-1 text-[12px] text-slate-600 dark:text-slate-300">
        {sources.map((s) => (
          <li key={s.key} className="flex justify-between">
            <span>{sourceLabel(s.key)}</span>
            <span className="tabular-nums">{s.count}</span>
          </li>
        ))}
      </ul>
      <ul className="max-h-48 space-y-1 overflow-auto border-t border-slate-100 pt-2 text-[11.5px] text-slate-500 dark:border-slate-800">
        {detail.rows.slice(0, 50).map((r) => (
          <li key={r.manifest_record_id} className="flex justify-between gap-2">
            <span className="truncate">{sourceLabel(r.source_type)} · {short(r.source_record_id)}</span>
            <span className="shrink-0 tabular-nums">{formatDateTime(r.fetched_at)}</span>
          </li>
        ))}
      </ul>
      {detail.rows.length > 50 && <p className="text-[11.5px] text-slate-500">First 50 shown. Download the manifest for every record.</p>}
    </div>
  );
}

/** Top-level scalar fields of an event payload, as label/value pairs. */
function payloadFacts(payload: unknown): { label: string; value: string }[] {
  if (typeof payload !== "object" || payload === null || Array.isArray(payload)) return [];
  return Object.entries(payload as Record<string, unknown>)
    .filter(([, v]) => ["string", "number", "boolean"].includes(typeof v))
    .slice(0, 8)
    .map(([k, v]) => ({ label: humanise(k), value: String(v) }));
}

export function workflowRegister(data: EvidenceData): RegisterSpec {
  const rows = data.workflow.rows;
  const byId = new Map(rows.map((e) => [e.event_id, e]));
  const types = [...new Set(rows.map((e) => e.event_type))].sort();
  return {
    base: BASE,
    problem: (error) => <Problem error={error} what="workflow history" />,
    noun: "workflow events",
    what: "workflow history",
    idColumn: "Event",
    columns: [{ label: "What happened" }, { label: "Workflow" }, { label: "Recorded" }],
    searchPlaceholder: "Search event, workflow or correlation",
    empty: "No workflow transitions were recorded for this company in the last 30 days.",
    error: data.workflow.error,
    filters: [{ name: "type", allLabel: "Any event", options: types.map((t) => [t, humanise(t)] as const) }],
    rows: [...rows]
      .sort((a, b) => b.recorded_at.localeCompare(a.recorded_at))
      .map((e) => ({
        id: e.event_id,
        idLabel: short(e.event_id),
        search: [e.event_id, e.event_type, e.workflow_instance_id, e.correlation_id].join(" "),
        facets: { type: e.event_type },
        cells: [
          humanise(e.event_type),
          <Mono key="w">{short(e.workflow_instance_id)}</Mono>,
          <span key="r" className="whitespace-nowrap tabular-nums">{formatDateTime(e.recorded_at)}</span>,
        ],
      })),
    drawer: (id, links) => {
      const e: WorkflowEvent | undefined = byId.get(id);
      if (!e) return null;
      const extra = payloadFacts(e.payload);
      return (
        <DetailDrawer heading="Workflow event" closeHref={links.close} icon={History} title={humanise(e.event_type)} subtitle={short(e.event_id)}>
          <DrawerFacts
            items={[
              { label: "Recorded", value: formatDateTime(e.recorded_at) },
              { label: "Workflow", value: <Mono>{e.workflow_instance_id}</Mono> },
              { label: "Correlation", value: e.correlation_id ? <Mono>{e.correlation_id}</Mono> : "—" },
              { label: "Company", value: <Mono>{e.legal_entity_id}</Mono> },
              ...extra.map((f) => ({ label: f.label, value: f.value })),
            ]}
          />
        </DetailDrawer>
      );
    },
  };
}
