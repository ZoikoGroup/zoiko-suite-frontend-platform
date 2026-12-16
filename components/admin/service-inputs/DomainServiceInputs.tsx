"use client";

import { useEffect, useState } from "react";
import {
  Send, CheckCircle2, XCircle, Loader2, ChevronDown, ChevronRight,
  Copy, RefreshCw, Check, Sliders, Filter, Maximize2, Minimize2,
} from "lucide-react";
import { servicesFor, serviceLabel, type DomainPage, type ServiceDef } from "./services";

type Result = { ok: boolean; status: number; ms: number; data: unknown; error?: string };
type Health = { online: boolean; ms: number };

const METHOD_BADGE: Record<string, string> = {
  GET: "bg-sky-100 text-sky-700 dark:bg-sky-900/40 dark:text-sky-300",
  POST: "bg-emerald-100 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-300",
  PATCH: "bg-amber-100 text-amber-700 dark:bg-amber-900/40 dark:text-amber-300",
  DELETE: "bg-red-100 text-red-700 dark:bg-red-900/40 dark:text-red-300",
};

function ServiceRow({
  svc, payload, onPayloadChange, result, health, loading, expanded, onToggle, onFire,
}: {
  svc: ServiceDef;
  payload: string;
  onPayloadChange: (v: string) => void;
  result: Result | null;
  health?: Health;
  loading: boolean;
  expanded: boolean;
  onToggle: () => void;
  onFire: () => void;
}) {
  const [copied, setCopied] = useState(false);
  const label = serviceLabel(svc.name);

  function copyPayload() {
    navigator.clipboard.writeText(payload).catch(() => {});
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  return (
    <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
      <button
        onClick={onToggle}
        aria-expanded={expanded}
        className="w-full flex items-center gap-3 px-4 py-3 text-left hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors"
      >
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="font-semibold text-sm text-slate-800 dark:text-slate-100">{label}</span>
            <span className={`rounded px-1.5 py-0.5 text-[10px] font-bold ${METHOD_BADGE[svc.method]}`}>{svc.method}</span>
            <span className="font-mono text-[11px] text-slate-400 truncate max-w-[240px]">{svc.path}</span>
            {health && (
              <span
                className={`inline-flex items-center gap-1 text-[10px] font-semibold px-1.5 py-0.5 rounded-full border ${
                  health.online
                    ? "text-emerald-700 bg-emerald-50 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800"
                    : "text-rose-700 bg-rose-50 border-rose-200 dark:bg-rose-950/40 dark:text-rose-300 dark:border-rose-800"
                }`}
              >
                <span className={`h-1.5 w-1.5 rounded-full ${health.online ? "bg-emerald-500" : "bg-rose-500"}`} />
                {health.online ? `Live (${health.ms}ms)` : "Offline"}
              </span>
            )}
          </div>
          <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">{svc.description}</p>
        </div>
        {result && (
          <span
            className={`inline-flex items-center gap-1 text-[11px] font-semibold px-2 py-0.5 rounded-full border ${
              result.ok
                ? "text-emerald-600 bg-emerald-50 border-emerald-200 dark:text-emerald-400 dark:bg-emerald-950/40 dark:border-emerald-800"
                : "text-red-600 bg-red-50 border-red-200 dark:text-red-400 dark:bg-red-950/40 dark:border-red-800"
            }`}
          >
            {result.ok ? <CheckCircle2 className="h-3.5 w-3.5" /> : <XCircle className="h-3.5 w-3.5" />}
            HTTP {result.status || "ERR"}
          </span>
        )}
        {expanded ? <ChevronDown className="h-4 w-4 text-slate-400" /> : <ChevronRight className="h-4 w-4 text-slate-400" />}
      </button>

      {expanded && (
        <div className="border-t border-slate-100 dark:border-slate-800 p-4 space-y-3 bg-slate-50/40 dark:bg-slate-900/50">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold text-slate-600 dark:text-slate-400 uppercase tracking-wider flex items-center gap-1.5">
              {svc.method === "GET" ? <Filter className="h-3.5 w-3.5 text-sky-500" /> : <Sliders className="h-3.5 w-3.5 text-indigo-500" />}
              {svc.method === "GET" ? "Query parameters (JSON)" : "Request body (JSON)"}
            </span>
            <div className="flex items-center gap-3">
              <button onClick={copyPayload} className="inline-flex items-center gap-1 text-[11px] text-slate-500 hover:text-slate-800 dark:hover:text-slate-200">
                {copied ? <Check className="h-3 w-3 text-emerald-500" /> : <Copy className="h-3 w-3" />}
                {copied ? "Copied" : "Copy"}
              </button>
              <button
                onClick={() => onPayloadChange(JSON.stringify(svc.input, null, 2))}
                className="inline-flex items-center gap-1 text-[11px] text-slate-500 hover:text-slate-800 dark:hover:text-slate-200"
              >
                <RefreshCw className="h-3 w-3" />
                Reset
              </button>
            </div>
          </div>
          <textarea
            aria-label={`${label} input`}
            value={payload}
            onChange={(e) => onPayloadChange(e.target.value)}
            rows={Math.min(10, Math.max(4, payload.split("\n").length))}
            spellCheck={false}
            className="w-full font-mono text-xs bg-white dark:bg-slate-950 text-slate-800 dark:text-slate-200 p-3 rounded-lg border border-slate-200 dark:border-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
          />
          {svc.method === "GET" && (
            <p className="text-[11px] text-slate-400 italic">For GET requests these fields are sent as query parameters.</p>
          )}
          <div className="flex justify-end">
            <button
              onClick={onFire}
              disabled={loading}
              className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 px-4 py-2 text-xs font-semibold text-white shadow-sm"
            >
              {loading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Send className="h-3.5 w-3.5" />}
              {loading ? "Sending..." : `Send ${svc.method}`}
            </button>
          </div>
          {result && (
            <div className="border-t border-slate-200 dark:border-slate-800 pt-3 space-y-2">
              <p className={`text-xs font-bold ${result.ok ? "text-emerald-700 dark:text-emerald-400" : "text-red-700 dark:text-red-400"}`}>
                HTTP {result.status} {result.ok ? "— Success" : "— Failed"}
                <span className="ml-2 font-mono font-normal text-slate-400">({result.ms}ms)</span>
              </p>
              {result.error && (
                <p className="text-xs font-mono text-red-600 dark:text-red-400 bg-red-50 dark:bg-red-900/20 p-2.5 rounded border border-red-200 dark:border-red-800">
                  {result.error}
                </p>
              )}
              <pre className="text-[11px] font-mono text-slate-800 dark:text-slate-200 whitespace-pre-wrap break-all overflow-auto max-h-48 bg-white dark:bg-slate-950 rounded-lg p-3 border border-slate-200 dark:border-slate-800">
                {typeof result.data === "string" ? result.data : JSON.stringify(result.data, null, 2)}
              </pre>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

/** Readiness of each of a domain's services, by service id. */
async function checkHealth(domain: DomainPage): Promise<Record<number, Health>> {
  const entries = await Promise.all(
    servicesFor(domain).map(async (svc): Promise<[number, Health]> => {
      try {
        const res = await fetch(`/api/backend/ping?port=${svc.port}`, { cache: "no-store" });
        const json = await res.json();
        return [svc.id, { online: json.ok === true, ms: json.ms ?? 0 }];
      } catch {
        return [svc.id, { online: false, ms: 0 }];
      }
    }),
  );
  return Object.fromEntries(entries);
}

/** The sample inputs of one domain's services, with health and send/run-all. */
export function DomainServiceInputs({ domain }: { domain: DomainPage }) {
  const services = servicesFor(domain);
  const [payloads, setPayloads] = useState<Record<number, string>>(() =>
    Object.fromEntries(services.map((s) => [s.id, JSON.stringify(s.input, null, 2)])),
  );
  const [results, setResults] = useState<Record<number, Result>>({});
  const [health, setHealth] = useState<Record<number, Health>>({});
  const [loading, setLoading] = useState<Record<number, boolean>>({});
  const [expanded, setExpanded] = useState<Record<number, boolean>>({});
  // The first health check starts on mount, so the section starts as checking.
  const [pinging, setPinging] = useState(true);
  const [runningAll, setRunningAll] = useState(false);

  const allExpanded = services.every((s) => expanded[s.id]);

  useEffect(() => {
    let live = true;
    checkHealth(domain).then((next) => {
      if (!live) return;
      setHealth(next);
      setPinging(false);
    });
    return () => {
      live = false;
    };
  }, [domain]);

  async function refreshHealth() {
    setPinging(true);
    setHealth(await checkHealth(domain));
    setPinging(false);
  }

  async function fire(svc: ServiceDef) {
    setLoading((p) => ({ ...p, [svc.id]: true }));
    const text = payloads[svc.id] ?? "";
    const t0 = Date.now();
    let result: Result | undefined;
    let body: unknown;
    try {
      body = text.trim() ? JSON.parse(text) : undefined;
    } catch (e) {
      result = { ok: false, status: 0, ms: 0, data: null, error: "Invalid JSON: " + String(e) };
    }
    if (!result) {
      try {
        const res = await fetch("/api/backend/dispatch", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          // Identity headers are set from the session by /api/backend/dispatch.
          body: JSON.stringify({ port: svc.port, path: svc.path, method: svc.method, body }),
        });
        const json = await res.json();
        result = { ok: json.ok, status: json.status, ms: json.ms ?? Date.now() - t0, data: json.data, error: json.error };
      } catch (e) {
        result = { ok: false, status: 0, ms: Date.now() - t0, data: null, error: String(e) };
      }
    }
    const final = result;
    setResults((p) => ({ ...p, [svc.id]: final }));
    setLoading((p) => ({ ...p, [svc.id]: false }));
    setExpanded((p) => ({ ...p, [svc.id]: true }));
  }

  async function runAll() {
    setRunningAll(true);
    setExpanded(Object.fromEntries(services.map((s) => [s.id, true])));
    for (const svc of services) await fire(svc);
    setRunningAll(false);
  }

  const online = services.filter((s) => health[s.id]?.online).length;
  const sent = services.filter((s) => results[s.id]);
  const passed = sent.filter((s) => results[s.id].ok).length;

  return (
    <section
      aria-labelledby={`service-inputs-${domain}`}
      className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-sm"
    >
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 dark:border-slate-800 px-5 py-4">
        <div className="flex items-center gap-3">
          <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-indigo-50 text-indigo-600 dark:bg-indigo-900/30 dark:text-indigo-300">
            <Sliders className="h-4 w-4" />
          </div>
          <div>
            <h2 id={`service-inputs-${domain}`} className="text-sm font-bold text-slate-900 dark:text-white">
              Service inputs
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {online} / {services.length} services live
              {sent.length > 0 && ` · ${passed} / ${sent.length} requests succeeded`}
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={refreshHealth}
            disabled={pinging}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 px-3 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${pinging ? "animate-spin" : ""}`} />
            {pinging ? "Checking..." : "Refresh health"}
          </button>
          <button
            onClick={() => setExpanded(Object.fromEntries(services.map((s) => [s.id, !allExpanded])))}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 px-3 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200"
          >
            {allExpanded ? <Minimize2 className="h-3.5 w-3.5" /> : <Maximize2 className="h-3.5 w-3.5" />}
            {allExpanded ? "Collapse all" : "Expand all"}
          </button>
          <button
            onClick={runAll}
            disabled={runningAll}
            className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 px-3 py-1.5 text-xs font-bold text-white shadow"
          >
            {runningAll ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Send className="h-3.5 w-3.5" />}
            {runningAll ? "Running..." : `Run all ${services.length}`}
          </button>
        </div>
      </div>
      <div className="grid gap-2 p-4">
        {services.map((svc) => (
          <ServiceRow
            key={svc.id}
            svc={svc}
            payload={payloads[svc.id] ?? ""}
            onPayloadChange={(v) => setPayloads((p) => ({ ...p, [svc.id]: v }))}
            result={results[svc.id] ?? null}
            health={health[svc.id]}
            loading={loading[svc.id] ?? false}
            expanded={expanded[svc.id] ?? false}
            onToggle={() => setExpanded((p) => ({ ...p, [svc.id]: !p[svc.id] }))}
            onFire={() => fire(svc)}
          />
        ))}
      </div>
    </section>
  );
}
