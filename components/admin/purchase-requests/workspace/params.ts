import { REQUEST_STATUSES, normaliseRequestStatus, type RequestStatus } from "@/lib/api/purchase-requests";

export type SearchParams = Record<string, string | string[] | undefined>;

export const BASE = "/admin/purchase-requests";

export const TABS = [
  { key: "all", label: "All requests" },
  { key: "mine", label: "My requests" },
  { key: "budget-holds", label: "Budget holds" },
  { key: "ready-for-po", label: "Ready for PO" },
  { key: "history", label: "History" },
] as const;
export type TabKey = (typeof TABS)[number]["key"];

export const INSPECTOR_TABS = [
  { key: "overview", label: "Overview" },
  { key: "approvals", label: "Approvals" },
  { key: "lines", label: "Lines & documents" },
  { key: "audit", label: "Audit trail" },
] as const;
export type InspectorTabKey = (typeof INSPECTOR_TABS)[number]["key"];

export const PAGE_SIZE = 20;

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type WorkspaceParams = {
  tab: TabKey;
  q: string;
  status?: RequestStatus;
  /** Legal entity filter; only ever a UUID. */
  entity?: string;
  /** True when an entity value was given but was not a UUID, and so was dropped. */
  entityRejected: boolean;
  page: number;
  request?: string;
  itab: InspectorTabKey;
  /** Request id whose dry-run validation to show in the inspector. */
  validate?: string;
};

function one(v: string | string[] | undefined): string {
  return (Array.isArray(v) ? v[0] : v)?.trim() ?? "";
}

/** Reads the workspace's URL state. Anything unrecognised falls back to a default. */
export function parseParams(sp: SearchParams): WorkspaceParams {
  const tab = TABS.find((t) => t.key === one(sp.tab))?.key ?? "all";
  const itab = INSPECTOR_TABS.find((t) => t.key === one(sp.itab))?.key ?? "overview";
  // "PENDING" is still accepted so older bookmarked links keep working.
  const rawStatus = normaliseRequestStatus(one(sp.status).toUpperCase());
  const status = (REQUEST_STATUSES as readonly string[]).includes(rawStatus) ? (rawStatus as RequestStatus) : undefined;
  const entityRaw = one(sp.entity);
  const entity = UUID_RE.test(entityRaw) ? entityRaw : undefined;
  const request = one(sp.request);
  const validate = one(sp.validate);
  return {
    tab,
    q: one(sp.q),
    status,
    entity,
    entityRejected: entityRaw !== "" && !entity,
    page: Math.max(1, Number.parseInt(one(sp.page), 10) || 1),
    request: UUID_RE.test(request) ? request : undefined,
    itab,
    validate: UUID_RE.test(validate) ? validate : undefined,
  };
}

/** Builds a link to this page with `overrides` applied over the current state. */
export function hrefFor(
  p: WorkspaceParams,
  overrides: Partial<Record<"tab" | "q" | "status" | "entity" | "page" | "request" | "itab" | "validate", string | number | undefined>> = {},
): string {
  const merged: Record<string, string | number | undefined> = {
    tab: p.tab, q: p.q, status: p.status, entity: p.entity, page: p.page, request: p.request, itab: p.itab, validate: p.validate,
    ...overrides,
  };
  const out = new URLSearchParams();
  for (const [k, v] of Object.entries(merged)) {
    if (v === undefined || v === "") continue;
    if (k === "tab" && v === "all") continue;
    if (k === "page" && Number(v) === 1) continue;
    if (k === "itab" && v === "overview") continue;
    out.set(k, String(v));
  }
  const qs = out.toString();
  return qs ? `${BASE}?${qs}` : BASE;
}
