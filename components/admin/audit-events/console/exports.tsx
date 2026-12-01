// The Evidence exports register on the Audit Events page: who asked for what,
// who approved it, and where it stands. The inspector offers only the step this
// person may take; the requester is told, in words, that a different person has
// to approve their request.

import { PackageOpen } from "lucide-react";
import { DetailDrawer, DrawerFacts, DrawerNote } from "@/components/admin/console";
import { Chip, Mono, short, who, type RegisterSpec } from "@/components/admin/authorization/console/register";
import { canRedact, exportStatusLabel, exportStatusTone, nextStep, EXPORT_STATUSES, type AuditExport } from "@/lib/api/export-summary";
import { explainExportError } from "@/lib/api/export-summary";
import { formatDateTime } from "@/lib/format";
import type { ApiError } from "@/lib/api/client";
import { BASE, type ExportRedactions, type Query } from "./data";
import { ExportStepDialog, RedactDialog } from "./ExportDialogs";

/** What is held back from this package, and why. Shown for the open export only. */
function RedactionLog({ redactions }: { redactions: ExportRedactions | null }) {
  if (!redactions) return null;
  if (redactions.error) return <DrawerNote>The redaction log could not be read. {explainExportError(`${redactions.error.status ?? ""} ${redactions.error.message}`)}</DrawerNote>;
  if (redactions.rows.length === 0) return <DrawerNote>Nothing is held back from this package.</DrawerNote>;
  return (
    <div className="space-y-2">
      <p className="text-[12px] font-semibold text-navy-950 dark:text-slate-100">
        {redactions.rows.length} held back
      </p>
      <ul className="space-y-1.5 text-[12px] text-slate-600 dark:text-slate-300">
        {redactions.rows.map((r) => (
          <li key={r.decision_id} className="rounded-lg border border-slate-100 px-2.5 py-1.5 dark:border-slate-800">
            <span className="block font-medium text-navy-950 dark:text-slate-100">{r.field_or_scope}</span>
            <span className="block text-slate-500">{r.reason}</span>
            <span className="block text-[11px] text-slate-400">{who(r.decided_by_principal_id)} · {formatDateTime(r.decided_at)}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

function Problem({ error }: { error: ApiError }) {
  const forbidden = error.status === 403;
  return (
    <div className="px-5 py-6 text-sm text-slate-600 dark:text-slate-300">
      {forbidden ? "You don't have access to evidence exports. " : "Evidence exports could not be read. "}
      {explainExportError(`${error.status ?? ""} ${error.message}`)}
    </div>
  );
}

export function exportsRegister(input: {
  rows: AuditExport[];
  error: ApiError | null;
  me: string;
  query: Query;
  redactions: ExportRedactions | null;
}): RegisterSpec {
  const { rows, error, me, query, redactions } = input;
  const byId = new Map(rows.map((e) => [e.export_id, e]));
  return {
    base: BASE,
    keep: query.days ? { days: query.days } : undefined,
    problem: (e) => <Problem error={e} />,
    noun: "exports",
    what: "evidence exports",
    idColumn: "Export",
    columns: [{ label: "Purpose" }, { label: "Archive" }, { label: "Requested by" }, { label: "Requested" }, { label: "State" }],
    searchPlaceholder: "Search purpose, archive or person",
    empty: "No evidence export has been requested. Seal an archive, then request an export from it.",
    error,
    filters: [{ name: "status", allLabel: "Any state", options: EXPORT_STATUSES.map((s) => [s, exportStatusLabel(s)] as const) }],
    rows: rows.map((e) => ({
      id: e.export_id,
      idLabel: short(e.export_id),
      search: [e.export_id, e.purpose, e.archive_id, e.requested_by_principal_id, who(e.requested_by_principal_id)].join(" "),
      facets: { status: e.status },
      cells: [
        <span key="p" className="block max-w-[16rem] truncate">{e.purpose}</span>,
        <Mono key="a">…{e.archive_id.slice(-8)}</Mono>,
        who(e.requested_by_principal_id),
        <span key="r" className="whitespace-nowrap tabular-nums">{formatDateTime(e.created_at)}</span>,
        <Chip key="s" label={exportStatusLabel(e.status)} tone={exportStatusTone(e.status)} />,
      ],
    })),
    drawer: (id, links) => {
      const e = byId.get(id);
      if (!e) return null;
      const step = nextStep(e, me);
      return (
        <DetailDrawer
          heading="Evidence export"
          closeHref={links.close}
          icon={PackageOpen}
          title={e.purpose.length > 60 ? `${e.purpose.slice(0, 57)}…` : e.purpose}
          subtitle={short(e.export_id)}
          status={{ label: exportStatusLabel(e.status), tone: exportStatusTone(e.status) }}
          actions={
            <>
              {canRedact(e.status) && <RedactDialog exp={e} />}
              {step.canRevoke && <ExportStepDialog exp={e} command="revoke" tone="danger" />}
              {step.next && step.allowed && <ExportStepDialog exp={e} command={step.next} tone="accent" />}
            </>
          }
        >
          <DrawerFacts
            items={[
              { label: "Purpose", value: e.purpose },
              { label: "Archive", value: <Mono>{e.archive_id}</Mono> },
              { label: "Company", value: <Mono>{e.legal_entity_id}</Mono> },
              { label: "Requested by", value: who(e.requested_by_principal_id) },
              { label: "Requested", value: formatDateTime(e.created_at) },
              { label: "Approved by", value: e.approved_by_principal_id ? who(e.approved_by_principal_id) : "Not yet" },
              ...(e.approved_at ? [{ label: "Approved", value: formatDateTime(e.approved_at) }] : []),
              ...(e.sealed_at ? [{ label: "Sealed", value: formatDateTime(e.sealed_at) }] : []),
              ...(e.seal_digest ? [{ label: "Seal digest", value: <Mono>{e.seal_digest}</Mono> }] : []),
              ...(e.delivered_to_principal_id ? [{ label: "Delivered to", value: who(e.delivered_to_principal_id) }] : []),
              ...(e.delivered_at ? [{ label: "Delivered", value: formatDateTime(e.delivered_at) }] : []),
              ...(e.revoked_at ? [{ label: "Revoked", value: formatDateTime(e.revoked_at) }] : []),
              { label: "Version", value: `v${e.version}` },
            ]}
          />
          {e.failure_reason && <DrawerNote>Failed: {e.failure_reason}</DrawerNote>}
          {e.revocation_reason && <DrawerNote>Revoked because: {e.revocation_reason}</DrawerNote>}
          <RedactionLog redactions={redactions?.id === e.export_id ? redactions : null} />
          <DrawerNote>{step.say}</DrawerNote>
        </DetailDrawer>
      );
    },
  };
}
