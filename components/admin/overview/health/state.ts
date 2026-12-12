// The Domain Health console's state lives in the URL, so a reload or a shared
// link shows the same view.

import { historyRangeOf, type HistoryRange } from "@/lib/api/prometheus";
import type { DomainState } from "@/lib/api/domain-health";

export const BASE = "/admin/overview/domain-health";

export type HealthQuery = {
  /** History window for the timeline. */
  range: HistoryRange;
  /** "all" shows every scraped service in the timeline, not the least available eight. */
  rows?: "all";
  /** Registry filter. */
  status?: DomainState;
  /** "all" lists every domain in the registry, not the first eight. */
  domains?: "all";
  /** The domain open in the inspector. */
  domain?: string;
  /** "all" lists every active alert. */
  alerts?: "all";
  /** A domain key: the incident form is open, filled in for that domain. */
  incident?: string;
  /** "1" shows the probe and Prometheus diagnostics under the banner. */
  diag?: "1";
};

const STATES: readonly DomainState[] = ["operational", "degraded", "unavailable", "unmonitored"];

export function queryOf(sp: Record<string, string | string[] | undefined>): HealthQuery {
  const one = (k: string) => {
    const v = sp[k];
    return (Array.isArray(v) ? v[0] : v)?.trim() || undefined;
  };
  const status = one("status");
  return {
    range: historyRangeOf(one("range")),
    rows: one("rows") === "all" ? "all" : undefined,
    status: STATES.includes(status as DomainState) ? (status as DomainState) : undefined,
    domains: one("domains") === "all" ? "all" : undefined,
    domain: one("domain"),
    alerts: one("alerts") === "all" ? "all" : undefined,
    incident: one("incident"),
    diag: one("diag") === "1" ? "1" : undefined,
  };
}

/** This page with `patch` applied; undefined drops a key. The default range is left out. */
export function href(q: HealthQuery, patch: Partial<Record<keyof HealthQuery, string | undefined>> = {}): string {
  const merged: Record<string, string | undefined> = { ...q, ...patch };
  if (merged.range === "24h") delete merged.range;
  const params = new URLSearchParams();
  for (const [k, v] of Object.entries(merged)) if (v) params.set(k, v);
  const s = params.toString();
  return s ? `${BASE}?${s}` : BASE;
}

/** Hidden inputs that carry the rest of the state through a GET form. */
export function carried(q: HealthQuery, except: (keyof HealthQuery)[]): [string, string][] {
  return (Object.entries(q) as [keyof HealthQuery, string | undefined][])
    .filter(([k, v]) => v && !except.includes(k) && !(k === "range" && v === "24h"))
    .map(([k, v]) => [k, v as string]);
}

export function utcTime(iso: string): string {
  return `${iso.slice(11, 19)} UTC`;
}
