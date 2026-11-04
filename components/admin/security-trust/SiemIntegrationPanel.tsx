"use client";

import { useState, useEffect } from "react";
import { AlertOctagon, RefreshCw } from "lucide-react";
import type { SiemEvent } from "@/lib/api/security-trust";

const SEVERITY_BADGES: Record<string, string> = {
  CRITICAL: "bg-red-100 text-red-700 dark:bg-red-950 dark:text-red-300 border-red-200 dark:border-red-900",
  HIGH: "bg-amber-100 text-amber-700 dark:bg-amber-950 dark:text-amber-300 border-amber-200 dark:border-amber-900",
  MEDIUM: "bg-blue-100 text-blue-700 dark:bg-blue-950 dark:text-blue-300 border-blue-200 dark:border-blue-900",
  LOW: "bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300 border-slate-200 dark:border-slate-700",
};

export function SiemIntegrationPanel() {
  const [events, setEvents] = useState<SiemEvent[]>([]);
  const [loading, setLoading] = useState(true);
  const [severityFilter, setSeverityFilter] = useState<string>("ALL");
  const [error, setError] = useState<string | null>(null);
  const [exporterNote, setExporterNote] = useState<string | null>(null);

  const fetchEvents = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/v1/security/events", { signal: AbortSignal.timeout(10_000) });
      const body = await res.json().catch(() => null);
      if (!res.ok || !Array.isArray(body?.events)) {
        setEvents([]);
        setError(
          res.status === 401
            ? "Your session has expired. Sign in again to load this panel."
            : `siem-integration-svc: ${body?.error ?? `HTTP ${res.status}`}`,
        );
        return;
      }
      setEvents(body.events);
      // Events are read per exporter; say so when not every exporter was read.
      setExporterNote(
        body.exporter_count > body.exporters_read
          ? `Showing events from ${body.exporters_read} of ${body.exporter_count} exporters.`
          : body.exporter_count === 0
            ? "No SIEM exporters are configured for this legal entity."
            : null,
      );
    } catch {
      setEvents([]);
      setError("siem-integration-svc could not be reached through the console API.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchEvents();
  }, []);

  const filtered = severityFilter === "ALL" ? events : events.filter((e) => e.severity === severityFilter);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
        <div className="flex items-center gap-2">
          <span>Recorded SIEM events (no external delivery is configured)</span>
          <span className="font-mono text-[11px] text-slate-400">siem-integration-svc</span>
        </div>

        <div className="flex items-center gap-2">
          <select
            value={severityFilter}
            onChange={(e) => setSeverityFilter(e.target.value)}
            className="rounded border border-slate-200 bg-white px-2 py-1 text-xs dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
          >
            <option value="ALL">All Severities</option>
            <option value="CRITICAL">Critical</option>
            <option value="HIGH">High</option>
            <option value="MEDIUM">Medium</option>
            <option value="LOW">Low</option>
          </select>

          <button
            type="button"
            onClick={fetchEvents}
            className="inline-flex items-center gap-1 hover:text-slate-700 dark:hover:text-slate-200"
          >
            <RefreshCw className={`h-3 w-3 ${loading ? "animate-spin" : ""}`} />
            Refresh
          </button>
        </div>
      </div>

      {loading && events.length === 0 ? (
        <div className="space-y-2 animate-pulse">
          <div className="h-10 rounded-md bg-slate-100 dark:bg-slate-800" />
          <div className="h-10 rounded-md bg-slate-100 dark:bg-slate-800" />
        </div>
      ) : error ? (
        <p className="text-xs text-amber-600 dark:text-amber-400 bg-amber-50 dark:bg-amber-500/10 rounded-lg px-3 py-2">{error}</p>
      ) : filtered.length === 0 ? (
        <div className="rounded-lg border border-dashed border-slate-200 p-8 text-center dark:border-slate-800">
          <AlertOctagon className="mx-auto h-8 w-8 text-slate-400" />
          <p className="mt-2 text-xs text-slate-500">{exporterNote ?? "No security telemetry events matching filter."}</p>
        </div>
      ) : (
        <div className="divide-y divide-slate-100 overflow-hidden rounded-lg border border-slate-200 bg-white dark:divide-slate-800 dark:border-slate-800 dark:bg-slate-900">
          {exporterNote && <p className="px-3.5 py-2 text-[11px] text-slate-500">{exporterNote}</p>}
          {filtered.map((evt) => (
            <div key={evt.id} className="p-3.5 transition hover:bg-slate-50 dark:hover:bg-slate-800/50">
              <div className="flex items-start justify-between gap-3">
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <span
                      className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-semibold ${
                        SEVERITY_BADGES[evt.severity] || SEVERITY_BADGES.LOW
                      }`}
                    >
                      {evt.severity}
                    </span>
                    <span className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                      {evt.event_type}
                    </span>
                    <span className="font-mono text-[11px] text-slate-400">
                      {evt.source_service}
                    </span>
                  </div>
                  <p className="text-xs text-slate-600 dark:text-slate-300">{evt.message}</p>
                  <p className="font-mono text-[11px] text-slate-400">
                    Exporter: {evt.exporter_id} • Status: {evt.status === "DELIVERED" ? "RECORDED" : evt.status}
                  </p>
                </div>

                <div className="text-right text-[11px] text-slate-400">
                  <div>{new Date(evt.timestamp).toLocaleString()}</div>
                  <div className="text-[10px] font-mono">{evt.id}</div>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
