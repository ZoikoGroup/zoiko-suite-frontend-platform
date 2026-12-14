"use client";

import { useCallback, useEffect, useState } from "react";
import { RefreshCw } from "lucide-react";

const SERVICES = [
  { name: "anomaly-detection-svc", port: 8190 },
  { name: "forecasting-svc", port: 8191 },
  { name: "compliance-risk-scoring-svc", port: 8192 },
  { name: "reconciliation-intelligence-svc", port: 8196 },
  { name: "reporting-orchestration-svc", port: 8194 },
  { name: "decision-support-svc", port: 8197 },
  { name: "migration-integrity-svc", port: 8195 },
] as const;

type Probe = {
  ok: boolean;
  ms: number;
};

export function IntelligenceServiceStatus() {
  const [status, setStatus] = useState<Record<string, Probe>>({});
  const [loading, setLoading] = useState(true);

  const refresh = useCallback(async () => {
    setLoading(true);
    const entries = await Promise.all(
      SERVICES.map(async (service) => {
        try {
          const response = await fetch(`/api/backend/ping?port=${service.port}`, { cache: "no-store" });
          const data = await response.json() as Probe;
          return [service.name, { ok: response.ok && data.ok, ms: data.ms ?? 0 }] as const;
        } catch {
          return [service.name, { ok: false, ms: 0 }] as const;
        }
      }),
    );
    setStatus(Object.fromEntries(entries));
    setLoading(false);
  }, []);

  useEffect(() => {
    const initialRefresh = window.setTimeout(() => {
      void refresh();
    }, 0);
    const interval = window.setInterval(() => {
      void refresh();
    }, 30_000);
    return () => {
      window.clearTimeout(initialRefresh);
      window.clearInterval(interval);
    };
  }, [refresh]);

  return (
    <div className="space-y-2" aria-label="Intelligence service readiness">
      <div className="flex items-center justify-end">
        <button
          type="button"
          onClick={() => void refresh()}
          disabled={loading}
          className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 px-2 py-1 text-[11px] font-medium text-slate-600 hover:bg-slate-50 disabled:opacity-40 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
        >
          <RefreshCw className={`h-3 w-3 ${loading ? "animate-spin" : ""}`} aria-hidden="true" />
          Refresh status
        </button>
      </div>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-7">
        {SERVICES.map((service) => {
          const probe = status[service.name];
          const online = probe?.ok === true;
          const checked = probe !== undefined;
          return (
            <div
              key={service.name}
              className={`flex items-center justify-between rounded-lg border p-2.5 text-xs font-medium ${
                checked && !online
                  ? "border-red-200 bg-red-50 text-red-700 dark:border-red-900 dark:bg-red-500/10 dark:text-red-300"
                  : "border-slate-200 bg-white text-slate-700 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300"
              }`}
              title={checked ? (online ? `Online · ${probe.ms} ms` : "Offline or not ready") : "Checking"}
            >
              <span className="truncate">{service.name}</span>
              <span
                className={`ml-2 h-2 w-2 shrink-0 rounded-full ${
                  !checked
                    ? "animate-pulse bg-slate-300 dark:bg-slate-600"
                    : online
                      ? "bg-emerald-500"
                      : "bg-red-500"
                }`}
                aria-label={!checked ? "Checking" : online ? "Online" : "Offline"}
              />
            </div>
          );
        })}
      </div>
    </div>
  );
}
