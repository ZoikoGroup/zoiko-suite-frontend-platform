import type { ContractStatus } from "@/lib/api/contracts";

export type SearchParams = Record<string, string | string[] | undefined>;

export const TABS = [
  { key: "register", label: "Contract register" },
  { key: "draft-review", label: "Draft & review" },
  { key: "signatures", label: "Signatures" },
  { key: "renewals", label: "Renewals" },
  { key: "obligations", label: "Obligations" },
  { key: "clause-risk", label: "Clause & risk" },
] as const;
export type TabKey = (typeof TABS)[number]["key"];

export const INSPECTOR_TABS = [
  { key: "overview", label: "Overview" },
  { key: "approvals", label: "Approvals" },
  { key: "clauses", label: "Clauses" },
  { key: "obligations", label: "Obligations" },
  { key: "audit", label: "Audit" },
] as const;
export type InspectorTabKey = (typeof INSPECTOR_TABS)[number]["key"];

export const PAGE_SIZE = 20;
export const RENEWAL_WINDOW_DAYS = 90;

const STATUSES: ContractStatus[] = [
  "DRAFT", "REVIEW", "APPROVED", "EXECUTED", "EFFECTIVE", "TERMINATED", "EXPIRED", "ARCHIVED",
];

export type WorkspaceParams = {
  tab: TabKey;
  q: string;
  status?: ContractStatus;
  jurisdiction: string;
  page: number;
  contract?: string;
  itab: InspectorTabKey;
};

function one(v: string | string[] | undefined): string {
  return (Array.isArray(v) ? v[0] : v)?.trim() ?? "";
}

/** Reads the workspace's URL state. Anything unrecognised falls back to a default. */
export function parseParams(sp: SearchParams): WorkspaceParams {
  const tab = TABS.find((t) => t.key === one(sp.tab))?.key ?? "register";
  const itab = INSPECTOR_TABS.find((t) => t.key === one(sp.itab))?.key ?? "overview";
  const status = STATUSES.find((s) => s === one(sp.status).toUpperCase());
  const page = Math.max(1, Number.parseInt(one(sp.page), 10) || 1);
  return {
    tab,
    q: one(sp.q),
    status,
    jurisdiction: one(sp.jurisdiction).toUpperCase(),
    page,
    contract: one(sp.contract) || undefined,
    itab,
  };
}

/** Builds a link to this page with `overrides` applied over the current state. */
export function hrefFor(p: WorkspaceParams, overrides: Partial<Record<keyof WorkspaceParams, string | number | undefined>> = {}): string {
  const merged: Record<string, string | number | undefined> = { ...p, ...overrides };
  const out = new URLSearchParams();
  for (const [k, v] of Object.entries(merged)) {
    if (v === undefined || v === "") continue;
    if (k === "tab" && v === "register") continue;
    if (k === "page" && Number(v) === 1) continue;
    if (k === "itab" && v === "overview") continue;
    out.set(k, String(v));
  }
  const qs = out.toString();
  return qs ? `/admin/legal?${qs}` : "/admin/legal";
}
