// Who a governance decision was about, for a read-only record: the person
// first, then the service that recorded it.
//
// Most decisions are written by a service (svc-authorization, svc-workflow,
// svc-policy, …) as its own principal; the person it decided for is inside the
// evaluation context, under a name that depends on the writer (walkthrough,
// 16 Dec 2026): authorization, jurisdiction-rules and evidence-requirements
// use on_behalf_of, workflow the acting approver (actor_principal_id), policy
// the person who asked (requested_by_principal_id).

import { person, type Person } from "@/lib/directory";

/** Evaluation-context keys that name the person, most specific first. */
const PERSON_KEYS = ["on_behalf_of", "actor_principal_id", "requested_by_principal_id"] as const;

/** A service or the platform acting on its own, never a person. */
const NOT_A_PERSON = /^(svc-|system|[a-z][a-z0-9-]*-svc$)/i;

export type DecisionWho = {
  /** The person the decision was by or for; null when a service acted alone. */
  person: Person | null;
  /** The service that recorded it on that person's behalf; null when the person recorded it. */
  service: string | null;
  /** One line: "Elena Rostova via svc-authorization", "svc-policy", or a person's name. */
  label: string;
};

export function whoOf(d: { actor_id: string; evaluation_context?: unknown }): DecisionWho {
  const actor = d.actor_id.trim();
  if (!NOT_A_PERSON.test(actor)) {
    const p = person(actor);
    return { person: p, service: null, label: p.name };
  }
  const ctx = d.evaluation_context && typeof d.evaluation_context === "object" ? (d.evaluation_context as Record<string, unknown>) : {};
  for (const key of PERSON_KEYS) {
    const v = ctx[key];
    if (typeof v === "string" && v.trim() && !NOT_A_PERSON.test(v.trim())) {
      const p = person(v.trim());
      return { person: p, service: actor, label: `${p.name} via ${actor}` };
    }
  }
  return { person: null, service: actor, label: actor };
}

const REGIONS = new Intl.DisplayNames(["en"], { type: "region" });

/** "GB"/"UK" → "United Kingdom", "EU" → "European Union"; anything that is
 *  not a two-letter region ("Global", "US-CA") is shown as recorded. */
export function jurisdictionName(code?: string | null): string {
  const c = (code ?? "").trim();
  if (!c) return "—";
  const iso = c.toUpperCase() === "UK" ? "GB" : c.toUpperCase();
  if (!/^[A-Z]{2}$/.test(iso)) return c;
  try {
    const name = REGIONS.of(iso);
    return name && name !== iso ? name : c;
  } catch {
    return c;
  }
}
