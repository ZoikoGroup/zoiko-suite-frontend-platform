// The Audit Event Store's KPI row and analytic panels. Every figure is the
// service's own (GET /v1/events/summary). What the service cannot supply — the
// producer's emit time, so ingestion latency — is not shown rather than shown
// as a made-up number.

import { Activity, PackageOpen, ShieldAlert, ShieldCheck, Clock } from "lucide-react";
import { BarList, ConsolePanel, KpiCard, KpiGrid, PanelCallout, PanelGrid, PanelNote, Pipeline } from "@/components/admin/console";
import { formatUtc, type EventsSummary } from "@/lib/api/audit-event-summary";
import { summariseExports, type AuditExport } from "@/lib/api/export-summary";
import { href, type Read } from "./data";
import { EventsChart, type DayRow } from "./EventsChart";

const n = (v: number) => v.toLocaleString("en-GB");

/** 99.96, not 100: a figure that rounds up to "all clear" would hide the one event that failed. */
function percentVerified(verified: number, checked: number): string {
  if (checked === 0) return "—";
  const p = Math.floor((verified / checked) * 1000) / 10;
  return `${Number.isInteger(p) ? p.toFixed(0) : p.toFixed(1)}%`;
}

/** Evidence exports, counted from this company's own register: what waits on a second person is the figure that matters. */
function ExportKpi({ exports }: { exports: Read<AuditExport[]> }) {
  if (!exports.data) return <KpiCard label="Evidence export requests" icon={PackageOpen} value="—" tone="neutral" status="Unavailable" helper="could not be read" />;
  const s = summariseExports(exports.data);
  return (
    <KpiCard
      label="Evidence export requests"
      icon={PackageOpen}
      href={href({ tab: "exports" })}
      value={n(s.total)}
      tone={s.awaiting_approval > 0 ? "amber" : s.total > 0 ? "navy" : "neutral"}
      status={s.awaiting_approval > 0 ? `${s.awaiting_approval} awaiting approval` : s.total === 0 ? "None requested" : "None waiting"}
      helper={s.total === 0 ? undefined : `${s.sealed + s.delivered} sealed or delivered`}
    />
  );
}

export function AuditKpis({ summary, days, exports }: { summary: EventsSummary; days: number; exports: Read<AuditExport[]> }) {
  const { integrity: i } = summary;
  const sources = summary.by_source_service.length;
  const sourcesLabel = `${sources}${sources >= 10 ? "+" : ""}`;
  const latest = summary.last_stored_at;

  return (
    <KpiGrid>
      <KpiCard
        label="Events in period"
        value={n(summary.total)}
        icon={Activity}
        status={summary.total === 0 ? "None stored" : undefined}
        helper={`Last ${days} days · ${sourcesLabel} ${sources === 1 ? "source" : "sources"}`}
      />
      <KpiCard
        label="Integrity verified"
        value={percentVerified(i.verified, i.checked)}
        icon={ShieldCheck}
        tone={i.checked === 0 ? "neutral" : i.failed > 0 ? "amber" : "green"}
        status={i.checked === 0 ? "No events to check" : i.failed > 0 ? "Needs investigation" : "All intact"}
        helper={
          i.checked === 0
            ? undefined
            : `${n(i.verified)} of ${n(i.checked)} checked${i.linked_only > 0 ? ` · ${n(i.linked_only)} linked only` : ""}${i.truncated ? " · newest events only" : ""}`
        }
      />
      <KpiCard
        label="Integrity failures"
        value={n(i.failed)}
        icon={ShieldAlert}
        tone={i.failed > 0 ? "red" : "green"}
        status={i.failed > 0 ? "Investigate" : "None"}
        helper="Altered payload or broken link"
      />
      <KpiCard
        label="Latest event"
        value={latest ? formatUtc(latest, false).replace(" UTC", "") : "—"}
        icon={Clock}
        tone={latest ? "navy" : "neutral"}
        status={latest ? "UTC" : "No events in this period"}
        helper={latest ? new Date(latest).toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric", timeZone: "UTC" }) : undefined}
      />
      <ExportKpi exports={exports} />
    </KpiGrid>
  );
}

export function AuditPanels({ summary, days }: { summary: EventsSummary; days: number }) {
  const { integrity: i } = summary;

  const rows: DayRow[] = summary.by_day.map((d) => {
    const at = new Date(`${d.date}T00:00:00Z`);
    return {
      date: at.toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric", timeZone: "UTC" }),
      label: at.toLocaleDateString("en-GB", { day: "2-digit", month: "short", timeZone: "UTC" }),
      count: d.count,
    };
  });

  const share = (count: number) => (summary.total === 0 ? 0 : (count / summary.total) * 100);

  return (
    <PanelGrid>
      <ConsolePanel title="Events per day" description={`Events stored each UTC day, last ${days} days`}>
        {summary.total === 0 ? <PanelNote>No events were stored in this period.</PanelNote> : <EventsChart data={rows} />}
      </ConsolePanel>

      <ConsolePanel title="Where events come from" description="Share of the events stored in this period">
        {summary.total === 0 ? (
          <PanelNote>No events were stored in this period.</PanelNote>
        ) : (
          <div className="space-y-5">
            <div>
              <p className="mb-2.5 text-[11.5px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">Producing services</p>
              <BarList
                labelWidth="11rem"
                bars={summary.by_source_service.slice(0, 5).map((s) => ({
                  label: s.source_service,
                  percent: share(s.count),
                  display: n(s.count),
                  title: `${s.source_service}: ${n(s.count)} events`,
                }))}
              />
            </div>
            <div>
              <p className="mb-2.5 text-[11.5px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">Event types</p>
              <BarList
                labelWidth="11rem"
                bars={summary.by_event_type.slice(0, 5).map((t) => ({
                  label: t.event_type,
                  percent: share(t.count),
                  display: n(t.count),
                  title: `${t.event_type}: ${n(t.count)} events`,
                }))}
              />
            </div>
          </div>
        )}
      </ConsolePanel>

      <ConsolePanel title="Integrity checks" description="Each event is re-hashed and checked against the one before it">
        {summary.total === 0 ? (
          <PanelNote>There are no events to check in this period.</PanelNote>
        ) : (
          <>
            <Pipeline
              stages={[
                { label: "Events in period", value: n(summary.total), caption: "stored" },
                { label: "Checked", value: n(i.checked), caption: i.truncated ? "newest only" : "re-hashed now" },
                { label: "Verified", value: n(i.verified), caption: i.linked_only > 0 ? `+ ${n(i.linked_only)} linked only` : "payload and link intact" },
              ]}
            />
            <div className="mt-4">
              {i.failed > 0 ? (
                <PanelCallout tone="warning">
                  {n(i.failed)} {i.failed === 1 ? "event has" : "events have"} failed a check: the payload no longer matches its hash, or the link to the
                  previous event is broken. Filter the register to find {i.failed === 1 ? "it" : "them"}.
                </PanelCallout>
              ) : (
                <PanelCallout tone="info">
                  {i.linked_only > 0
                    ? `${n(i.linked_only)} older ${i.linked_only === 1 ? "event was" : "events were"} stored before payload hashes could be re-derived; their links are intact, but their payloads cannot be re-checked.`
                    : "Every checked event still hashes to its recorded hash and links to the one before it."}
                </PanelCallout>
              )}
            </div>
          </>
        )}
      </ConsolePanel>
    </PanelGrid>
  );
}
