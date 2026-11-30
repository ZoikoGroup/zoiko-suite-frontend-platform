// Document Vault KPI row and panels. Every figure is a count from the vault's own
// summary. Integrity and retention are per-document facts, so they are not here:
// the inspector verifies one document at a time.

import { Archive, FileText, Files, Lock, ShieldAlert } from "lucide-react";
import { BarList, ConsolePanel, KpiCard, KpiGrid, PanelCallout, PanelGrid, PanelNote } from "@/components/admin/console";
import { sensitiveCount, statusLabel, type DocumentsSummary } from "@/lib/api/document-summary";
import { fmtDate } from "./data";

const n = (v: number) => v.toLocaleString("en-GB");

export function DocumentKpis({ s }: { s: DocumentsSummary }) {
  const sensitive = sensitiveCount(s);
  return (
    <KpiGrid>
      <KpiCard
        label="Documents in vault"
        value={n(s.total)}
        icon={FileText}
        status={s.total === 0 ? "None filed yet" : undefined}
        helper={s.total === 0 ? undefined : `${n(s.versions_total)} ${s.versions_total === 1 ? "version" : "versions"} stored`}
      />
      <KpiCard
        label="Restricted & confidential"
        value={n(sensitive)}
        icon={Lock}
        tone={sensitive > 0 ? "amber" : "neutral"}
        status={sensitive > 0 ? "Tight handling" : undefined}
        helper={s.total === 0 ? undefined : `Of ${n(s.total)} documents`}
      />
      <KpiCard
        label="Awaiting classification"
        value={n(s.unclassified)}
        icon={ShieldAlert}
        tone={s.unclassified > 0 ? "amber" : "green"}
        status={s.unclassified > 0 ? "Needs review" : s.total === 0 ? undefined : "All classified"}
        helper="No confirmed classification record"
      />
      <KpiCard
        label="Declared records"
        value={n(s.declared)}
        icon={Archive}
        status={s.declared === 0 && s.total > 0 ? "None declared" : undefined}
        helper="Fixed as records, version locked"
      />
      <KpiCard
        label="Last filing activity"
        value={s.last_updated_at ? fmtDate(s.last_updated_at) : "—"}
        icon={Files}
        tone={s.last_updated_at ? "navy" : "neutral"}
        status={s.last_updated_at ? "UTC" : "No documents"}
        helper={s.last_updated_at ? "Most recent change to any document" : undefined}
      />
    </KpiGrid>
  );
}

export function DocumentPanels({ s }: { s: DocumentsSummary }) {
  const share = (count: number) => (s.total === 0 ? 0 : (count / s.total) * 100);
  return (
    <PanelGrid>
      <ConsolePanel title="Classification mix" description="Share of documents by the label they were filed with">
        {s.total === 0 ? (
          <PanelNote>No document is filed yet.</PanelNote>
        ) : (
          <BarList
            labelWidth="8rem"
            bars={s.by_classification.map((c) => ({
              label: c.key.charAt(0) + c.key.slice(1).toLowerCase(),
              percent: share(c.count),
              display: n(c.count),
              title: `${c.key}: ${n(c.count)} documents`,
            }))}
          />
        )}
      </ConsolePanel>

      <ConsolePanel title="Lifecycle status" description="Where each document sits in its life">
        {s.total === 0 ? (
          <PanelNote>No document is filed yet.</PanelNote>
        ) : (
          <BarList
            labelWidth="8rem"
            bars={s.by_status.map((c) => ({
              label: statusLabel(c.key),
              percent: share(c.count),
              display: n(c.count),
              title: `${statusLabel(c.key)}: ${n(c.count)} documents`,
            }))}
          />
        )}
      </ConsolePanel>

      <ConsolePanel title="Governance checks" description="What needs a person's attention">
        {s.total === 0 ? (
          <PanelNote>Nothing to review until a document is filed.</PanelNote>
        ) : (
          <div className="space-y-3">
            <PanelCallout tone={s.unclassified > 0 ? "warning" : "info"}>
              {s.unclassified > 0
                ? `${n(s.unclassified)} ${s.unclassified === 1 ? "document has" : "documents have"} no confirmed classification record. The label it was filed with is not yet reviewed.`
                : "Every document has a confirmed classification record."}
            </PanelCallout>
            <PanelCallout tone="info">
              Integrity is checked one document at a time: open a document and use Verify integrity to recompute its checksum from the stored bytes.
            </PanelCallout>
          </div>
        )}
      </ConsolePanel>
    </PanelGrid>
  );
}
