// A decision's evaluation context, as facts a reader can take in at a glance.
//
// The context is whatever the deciding service recorded with the decision —
// an access check's action, scope and reasons, a workflow stage's rationale, a
// policy evaluation's rule IDs. It is evidence, so none of it is dropped; but
// it was shown as raw JSON, which a governance reader should not have to parse
// (walkthrough, 15 Dec 2026). Each key becomes a labelled row: people by name,
// scopes and entities by name, codes in words, dates as dates, long digests
// shortened (the full value is on hover).

import type { ReactNode } from "react";
import type { LegalEntity } from "@/lib/api/tenants";
import { principalLabel } from "@/lib/directory";
import { formatDateTime } from "@/lib/format";
import { humanizeCode, humanizeKey } from "@/lib/humanize";
import { entityName } from "./data";

/** The authorization platform scope: a check made for the whole tenant. */
const PLATFORM_SCOPE = "00000000-0000-0000-0000-00000000f001";

const LABELS: Record<string, string> = {
  decision_outcome: "Outcome",
  decision: "Outcome",
  evaluated_action: "Action checked",
  on_behalf_of: "Checked for",
  reason_codes: "Reasons",
  reason_code: "Reason",
  decision_basis: "Basis",
  evaluated_scope: "Scope",
  decision_engine: "Decided by",
  policy_set_version: "Policy set version",
  access_decision_id: "Access decision",
  actor_principal_id: "Acted by",
  requested_by_principal_id: "Requested by",
  initiated_by: "Started by",
  acted_as: "Acted as",
  selected_rule_ids: "Rules applied",
  input_fingerprint: "Input fingerprint",
  artifact_digest: "Artifact digest",
  content_digest: "Content digest",
};

/** Shown first, in this order; every other key follows alphabetically. */
const FIRST = ["decision_outcome", "decision", "evaluated_action", "on_behalf_of", "reason_codes", "reason_code", "decision_basis", "evaluated_scope", "decision_engine", "rationale", "result"];

// Keys that hold a principal ID. Not acted_as: that is a role ("named_approver").
const PERSON = /(^on_behalf_of$|principal_id$|^initiated_by$)/;
const ISO_TIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const LONG_HEX = /^(sha256:)?[0-9a-f]{40,}$/i;

type Entities = Map<string, LegalEntity>;

function Mono({ value }: { value: string }) {
  const short = value.length > 20 ? `${value.slice(0, 12)}…${value.slice(-6)}` : value;
  return (
    <span className="font-mono text-[11.5px]" title={value}>
      {short}
    </span>
  );
}

function scalar(key: string, value: string | number | boolean, entities: Entities): ReactNode {
  if (typeof value === "boolean") return value ? "Yes" : "No";
  if (typeof value === "number") return value.toLocaleString();
  const v = value.trim();
  if (!v) return "—";
  if (PERSON.test(key)) return <span title={v}>{principalLabel(v)}</span>;
  if (key === "evaluated_scope" || key.endsWith("entity_id")) {
    if (v === PLATFORM_SCOPE || v === "PLATFORM") return "Whole tenant (platform scope)";
    return <span title={v}>{entityName(entities, v)}</span>;
  }
  if (ISO_TIME.test(v)) return formatDateTime(v);
  if (LONG_HEX.test(v) || UUID.test(v)) return <Mono value={v} />;
  if (key === "decision_engine") return humanizeKey(v);
  // Codes in words ("NO_MATCHING_GRANT" → "No matching grant", "no_grant" →
  // "No grant"); prose and mixed strings are shown as recorded.
  if (/^[a-z0-9]+(_[a-z0-9]+)+$/.test(v)) return humanizeKey(v);
  return humanizeCode(v);
}

function render(key: string, value: unknown, entities: Entities): ReactNode | null {
  if (value === null || value === undefined) return null;
  if (typeof value === "string" || typeof value === "number" || typeof value === "boolean") return scalar(key, value, entities);
  if (Array.isArray(value)) {
    if (value.length === 0) return null;
    if (value.every((x) => typeof x === "string" || typeof x === "number" || typeof x === "boolean")) {
      return (
        <span className="flex flex-wrap gap-1">
          {value.map((x, i) => (
            <span key={i} className="rounded-md bg-slate-100 px-1.5 py-0.5 text-[11.5px] dark:bg-slate-800">
              {scalar(key, x as string | number | boolean, entities)}
            </span>
          ))}
        </span>
      );
    }
    return `${value.length} item${value.length === 1 ? "" : "s"}`;
  }
  return null;
}

/** One row per fact; nested objects become "Parent › child" rows, one level deep. */
function rows(context: Record<string, unknown>, entities: Entities): { label: string; value: ReactNode }[] {
  const keys = Object.keys(context);
  // "decision" (DENY) repeats "decision_outcome" (DENIED): keep the outcome.
  const skip = new Set(keys.includes("decision_outcome") ? ["decision"] : []);
  const ordered = [...FIRST.filter((k) => keys.includes(k)), ...keys.filter((k) => !FIRST.includes(k)).sort()];
  const out: { label: string; value: ReactNode }[] = [];
  for (const k of ordered) {
    if (skip.has(k)) continue;
    const v = context[k];
    const label = LABELS[k] ?? humanizeKey(k);
    if (v && typeof v === "object" && !Array.isArray(v)) {
      for (const [ck, cv] of Object.entries(v as Record<string, unknown>)) {
        const shown = render(ck, cv, entities);
        if (shown !== null) out.push({ label: `${label} › ${LABELS[ck] ?? humanizeKey(ck)}`, value: shown });
      }
      continue;
    }
    const shown = render(k, v, entities);
    if (shown !== null) out.push({ label, value: shown });
  }
  return out;
}

export function EvaluationFacts({
  context,
  entities,
  compact = false,
}: {
  context: unknown;
  entities: Entities;
  /** The drawer's narrow column: label above value. */
  compact?: boolean;
}) {
  if (!context || typeof context !== "object" || Array.isArray(context)) return null;
  const facts = rows(context as Record<string, unknown>, entities);
  if (facts.length === 0) return null;
  return (
    <dl className={compact ? "space-y-2" : "divide-y divide-slate-100 dark:divide-slate-800"}>
      {facts.map((f) =>
        compact ? (
          <div key={f.label}>
            <dt className="text-[11px] font-medium text-slate-500 dark:text-slate-400">{f.label}</dt>
            <dd className="mt-0.5 break-words text-[12px] text-slate-800 dark:text-slate-200">{f.value}</dd>
          </div>
        ) : (
          <div key={f.label} className="grid grid-cols-[12rem_minmax(0,1fr)] gap-3 py-2 text-[13px]">
            <dt className="text-slate-500 dark:text-slate-400">{f.label}</dt>
            <dd className="break-words text-slate-800 dark:text-slate-200">{f.value}</dd>
          </div>
        ),
      )}
    </dl>
  );
}
