// Figures for the Retention & Holds console, derived from the two registers
// retention-registry-svc serves (rules and legal holds). Pure and import-free
// at runtime, so node tests load it directly.
//
// The service stores rules and holds only. It has no per-record inventory and no
// disposition workflow, so nothing here counts "records under governance" or
// "disposition approvals": those numbers would have no source.

import type { LegalHold, RetentionPolicy } from "./retention";

export type ClassCoverage = {
  record_class: string;
  /** Active rules for this class. */
  rules: number;
  /** The longest minimum retention any active rule sets for the class, in days. */
  longest_min_days: number;
  /** An active hold freezes this class (its own, or one with no class: everything). */
  frozen: boolean;
};

export type RetentionSummary = {
  holds: {
    total: number;
    active: number;
    released: number;
    /** Active holds that apply to every tenant. */
    active_platform_wide: number;
    /** Active holds with no record class: they freeze every class in scope. */
    active_all_classes: number;
  };
  rules: {
    total: number;
    active: number;
    /** Superseded or retired. */
    inactive: number;
    /** Distinct record classes with at least one active rule. */
    classes: number;
  };
  /** Record classes named by an active hold. */
  held_classes: string[];
  /** Active rule classes whose deletion is blocked by an active hold. */
  frozen_rule_classes: number;
  coverage: ClassCoverage[];
};

export function summariseRetention(holds: LegalHold[], policies: RetentionPolicy[]): RetentionSummary {
  const activeHolds = holds.filter((h) => h.hold_status === "ACTIVE");
  const allClasses = activeHolds.some((h) => !h.record_class);
  const heldSet = new Set(activeHolds.map((h) => h.record_class).filter((c): c is string => !!c));

  const byClass = new Map<string, { rules: number; longest: number }>();
  for (const p of policies) {
    if (p.policy_status !== "ACTIVE") continue;
    const cur = byClass.get(p.record_class) ?? { rules: 0, longest: 0 };
    cur.rules += 1;
    cur.longest = Math.max(cur.longest, p.min_retention_days);
    byClass.set(p.record_class, cur);
  }

  const coverage: ClassCoverage[] = [...byClass.entries()]
    .map(([record_class, v]) => ({
      record_class,
      rules: v.rules,
      longest_min_days: v.longest,
      frozen: allClasses || heldSet.has(record_class),
    }))
    .sort((a, b) => b.longest_min_days - a.longest_min_days || a.record_class.localeCompare(b.record_class));

  const active = policies.filter((p) => p.policy_status === "ACTIVE").length;

  return {
    holds: {
      total: holds.length,
      active: activeHolds.length,
      released: holds.length - activeHolds.length,
      active_platform_wide: activeHolds.filter((h) => !h.tenant_id).length,
      active_all_classes: activeHolds.filter((h) => !h.record_class).length,
    },
    rules: { total: policies.length, active, inactive: policies.length - active, classes: byClass.size },
    held_classes: [...heldSet].sort(),
    frozen_rule_classes: coverage.filter((c) => c.frozen).length,
    coverage,
  };
}

/** 2,555 days reads as "7 yrs"; anything that is not close to whole years stays in days. */
export function formatDays(days: number): string {
  if (days >= 365) {
    const years = days / 365;
    const rounded = Math.round(years * 10) / 10;
    if (Math.abs(years - Math.round(years)) < 0.05 || days % 365 === 0) return `${Math.round(years)} ${Math.round(years) === 1 ? "yr" : "yrs"}`;
    return `${rounded} yrs`;
  }
  return `${days.toLocaleString("en-GB")} days`;
}

/** Text search over the fields a person remembers a hold by. */
export function matchesHold(h: LegalHold, q: string): boolean {
  const needle = q.trim().toLowerCase();
  if (!needle) return true;
  return [h.scope_description, h.authority, h.record_class ?? "", h.entity_ref ?? "", h.legal_hold_id, ...(h.custodians_objects ?? [])].some((s) =>
    s.toLowerCase().includes(needle),
  );
}

export function matchesPolicy(p: RetentionPolicy, q: string): boolean {
  const needle = q.trim().toLowerCase();
  if (!needle) return true;
  return [p.record_class, p.jurisdiction_code ?? "", p.legal_regulatory_basis, p.retention_policy_id].some((s) => s.toLowerCase().includes(needle));
}
