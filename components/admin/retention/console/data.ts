// Retention & Holds console: URL state and the reads one render needs.
// Everything a reader can change lives in the URL (?tab, filters, ?page, ?size,
// ?id, ?pane, ?panel), so a filtered view or an open hold can be shared.

import type { SessionIdentity } from "@/lib/auth";
import type { ApiError } from "@/lib/api/client";
import {
  listLegalHolds,
  listRetentionPolicies,
  type LegalHold,
  type RetentionPolicy,
} from "@/lib/api/retention";
import { matchesHold, matchesPolicy } from "@/lib/api/retention-summary";

export const BASE = "/admin/retention";

export type Query = Record<string, string | undefined>;

export const TABS = [
  { key: "holds", label: "Legal holds" },
  { key: "rules", label: "Retention rules" },
  { key: "check", label: "Check a record" },
] as const;
export type TabKey = (typeof TABS)[number]["key"];

export const PAGE_SIZES = [10, 25, 50] as const;

/** The service caps a list at 500 rows. A register this long may be incomplete, and says so. */
export const LIST_LIMIT = 500;

export const FILTER_KEYS = ["q", "status", "class"] as const;

export function href(base: Query, changes: Query = {}): string {
  const merged: Query = { ...base, ...changes };
  const params = new URLSearchParams();
  for (const [k, v] of Object.entries(merged)) if (v !== undefined && v !== "") params.set(k, v);
  const s = params.toString();
  return s ? `${BASE}?${s}` : BASE;
}

export function tabOf(q: Query): TabKey {
  return TABS.some((t) => t.key === q.tab) ? (q.tab as TabKey) : "holds";
}

export function pageOf(q: Query): { page: number; size: number } {
  const page = Math.max(1, Math.floor(Number(q.page) || 1));
  const size = (PAGE_SIZES as readonly number[]).includes(Number(q.size)) ? Number(q.size) : 10;
  return { page, size };
}

export function isFiltered(q: Query): boolean {
  return FILTER_KEYS.some((k) => !!q[k]);
}

export type Read<T> = { data: T | null; error: ApiError | null };

export type RetentionData = {
  holds: Read<LegalHold[]>;
  policies: Read<RetentionPolicy[]>;
};

/** Both registers, in parallel. A failed read stays an error: it is never shown as an empty register. */
export async function loadRetention(identity: SessionIdentity): Promise<RetentionData> {
  const [holds, policies] = await Promise.all([
    listLegalHolds(identity, { limit: LIST_LIMIT }),
    listRetentionPolicies(identity, { limit: LIST_LIMIT }),
  ]);
  return {
    holds: holds.ok ? { data: holds.data ?? [], error: null } : { data: null, error: holds.error },
    policies: policies.ok ? { data: policies.data ?? [], error: null } : { data: null, error: policies.error },
  };
}

/** Active holds first (a live constraint), then newest first. */
export function filterHolds(holds: LegalHold[], q: Query): LegalHold[] {
  return holds
    .filter((h) => matchesHold(h, q.q ?? ""))
    .filter((h) => !q.status || h.hold_status === q.status)
    .filter((h) => !q.class || h.record_class === q.class)
    .sort((a, b) => {
      if (a.hold_status !== b.hold_status) return a.hold_status === "ACTIVE" ? -1 : 1;
      return b.started_at.localeCompare(a.started_at);
    });
}

/** Active rules first, then by class. */
export function filterPolicies(policies: RetentionPolicy[], q: Query): RetentionPolicy[] {
  return policies
    .filter((p) => matchesPolicy(p, q.q ?? ""))
    .filter((p) => !q.status || p.policy_status === q.status)
    .filter((p) => !q.class || p.record_class === q.class)
    .sort((a, b) => {
      if (a.policy_status !== b.policy_status) return a.policy_status === "ACTIVE" ? -1 : 1;
      return a.record_class.localeCompare(b.record_class) || b.effective_from.localeCompare(a.effective_from);
    });
}

export const fmtDate = (iso: string | null | undefined): string =>
  iso ? new Date(iso).toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric", timeZone: "UTC" }) : "—";

export const scopeName = (tenantId: string | null | undefined): string => (tenantId ? "This tenant" : "Platform-wide");
