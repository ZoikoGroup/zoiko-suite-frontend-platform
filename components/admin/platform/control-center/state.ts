// The Services Control Center's state lives in the URL, so a reload or a shared
// link shows the same view.

import type { Owner } from "@/lib/api/service-register";
import type { ProbeState } from "@/lib/api/domain-health";

export const BASE = "/admin/platform/control-center";

export const TABS = [
  ["domains", "Domain View"],
  ["services", "Service Register"],
  ["ownership", "Ownership & Status"],
] as const;

export type Tab = (typeof TABS)[number][0];

export type CenterQuery = {
  tab: Tab;
  /** The domain open in the inspector (Domain View) or filtered on (Service Register). */
  domain?: string;
  /** Service Register: text search over name, label, domain and owner. */
  q?: string;
  status?: ProbeState;
  /** An owner's name, or "unassigned" / "split". */
  owner?: Owner | "unassigned" | "split";
};

const STATES: readonly ProbeState[] = ["ready", "not-ready", "unreachable", "config-required", "not-deployed", "unconfigured"];
const OWNERS = ["Shashi", "Rohit", "Vasu", "unassigned", "split"] as const;

export function queryOf(sp: Record<string, string | string[] | undefined>): CenterQuery {
  const one = (k: string) => {
    const v = sp[k];
    return (Array.isArray(v) ? v[0] : v)?.trim() || undefined;
  };
  const tab = one("tab");
  const status = one("status");
  const owner = one("owner");
  return {
    tab: TABS.some(([t]) => t === tab) ? (tab as Tab) : "domains",
    domain: one("domain"),
    q: one("q")?.slice(0, 100),
    status: STATES.includes(status as ProbeState) ? (status as ProbeState) : undefined,
    owner: (OWNERS as readonly string[]).includes(owner ?? "") ? (owner as CenterQuery["owner"]) : undefined,
  };
}

/** This page with `patch` applied; undefined drops a key. The default tab is left out. */
export function href(q: CenterQuery, patch: Partial<Record<keyof CenterQuery, string | undefined>> = {}): string {
  const merged: Record<string, string | undefined> = { ...q, ...patch };
  if (merged.tab === "domains") delete merged.tab;
  const params = new URLSearchParams();
  for (const [k, v] of Object.entries(merged)) if (v) params.set(k, v);
  const s = params.toString();
  return s ? `${BASE}?${s}` : BASE;
}

/** Hidden inputs that carry the rest of the state through a GET form. */
export function carried(q: CenterQuery, except: (keyof CenterQuery)[]): [string, string][] {
  return (Object.entries(q) as [keyof CenterQuery, string | undefined][])
    .filter(([k, v]) => v && !except.includes(k) && !(k === "tab" && v === "domains"))
    .map(([k, v]) => [k, v as string]);
}

export const STATUS_VIEW: Record<ProbeState, { label: string; tone: "success" | "warning" | "danger" | "neutral" }> = {
  ready: { label: "Live", tone: "success" },
  "not-ready": { label: "Not ready", tone: "warning" },
  unreachable: { label: "Unreachable", tone: "danger" },
  "config-required": { label: "Config required", tone: "warning" },
  "not-deployed": { label: "Not deployed", tone: "neutral" },
  unconfigured: { label: "Not connected", tone: "neutral" },
};
