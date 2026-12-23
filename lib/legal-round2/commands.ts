// Round 2 Legal console: the commands the screens may send, as data.
//
// Only a command named here can be sent. Each entry is taken from the backend openapi.yaml of its service (route,
// body fields, required action); nothing here is invented. The service authorizes every command itself and the
// console shows its answer as given. Pure data and pure functions, so the same table renders the form (client),
// validates and builds the body (server) and is covered by unit tests.

import type { ServiceName } from "@/lib/api/config";

export type FieldKind = "text" | "textarea" | "select" | "date" | "datetime" | "list" | "scope_items" | "integer";
type Options = readonly (readonly [string, string])[];

export type FieldSpec = {
  name: string;
  label: string;
  kind: FieldKind;
  required?: boolean;
  options?: Options;
  hint?: string;
  initial?: string;
};

export type Round2Command = {
  key: string;
  title: string;
  description: string;
  service: ServiceName;
  /** Path template. {id} and {sub} are filled from the form's target. */
  path: string;
  /** The permission the service checks (x-required-action). */
  action: string;
  /** Sends the record's row_version, last read, as expected_version. */
  versioned?: boolean;
  /** Fields the session supplies, never the reader. */
  session?: readonly "legal_entity_id"[];
  fields: readonly FieldSpec[];
  danger?: boolean;
  /** Plain statement of what the service confirming means. */
  done: string;
  /** Plain statement of independence rules, shown before the reader tries. */
  independence?: string;
};

const MERITS: Options = [["UPHELD", "Upheld"], ["REJECTED", "Rejected"], ["PARTIALLY_UPHELD", "Partially upheld"], ["SETTLED", "Settled"]];
const SCOPES: Options = [["OBLIGATION", "The obligation"], ["BREACH", "The breach"], ["FULFILMENT", "Fulfilment"], ["DUE_DATE", "The due date"]];

const evidence = (hint = "Documents or vault records, separated by commas or new lines. They are cited, not read."): FieldSpec => ({
  name: "evidence_refs", label: "Evidence references", kind: "list", required: true, hint,
});
const decisionFields = (): FieldSpec[] => [
  { name: "reason", label: "Reason for the decision", kind: "textarea", required: true },
  { name: "policy_version", label: "Rule (policy) version", kind: "text", required: true, hint: "The version of the dispute policy the decision was taken under." },
  { name: "decision_date", label: "Decision date", kind: "date", required: true, hint: "Not in the future." },
  { name: "effective_date", label: "Effective date", kind: "date", required: true },
  { name: "scope_items", label: "Accepted issues", kind: "scope_items", hint: "Partially upheld only: one per line as  issue | reason. Refused for any other outcome." },
  { name: "remedy_command_refs", label: "Remedy command references", kind: "list", hint: "Required unless the outcome is rejected (for settled: the settlement instrument). Recorded only, never applied here." },
  evidence(),
];

const OBLIGATION: ServiceName = "obligationTracking";
const OT = "/v1/obligation-disputes/{id}";

const base: Round2Command[] = [
  { key: "dispute.start_review", title: "Start the review", service: OBLIGATION, path: `${OT}/start-review`, action: "OBLIGATION_DISPUTE_REVIEW", versioned: true,
    description: "Moves an open case into review.", independence: "The reviewer must be a different person from the one who raised the case.",
    fields: [{ name: "note", label: "Note", kind: "textarea" }], done: "The service moved the case into review." },
  { key: "dispute.escalate", title: "Escalate", service: OBLIGATION, path: `${OT}/escalate`, action: "OBLIGATION_DISPUTE_ESCALATE", versioned: true,
    description: "Optional step for a case already in review. An open case cannot skip review.",
    fields: [{ name: "escalation_reason", label: "Why it is escalated", kind: "textarea", required: true }], done: "The service escalated the case." },
  { key: "dispute.resolve", title: "Resolve with an outcome", service: OBLIGATION, path: `${OT}/resolve`, action: "OBLIGATION_DISPUTE_RESOLVE", versioned: true, danger: true,
    description: "Decides a case in review or escalated. Final. It closes the case only: it never completes, waives or corrects the obligation, and any remedy is a separate command.",
    independence: "The decision-maker must be independent of the person who raised the case (identity, not role).",
    fields: [
      { name: "outcome_code", label: "Outcome", kind: "select", required: true, options: MERITS },
      { name: "resolution", label: "Reason for the decision", kind: "textarea", required: true },
      { name: "policy_version", label: "Rule (policy) version", kind: "text", required: true, hint: "The version of the dispute policy the decision was taken under." },
      { name: "decision_date", label: "Decision date", kind: "date", required: true, hint: "Not in the future." },
      { name: "effective_date", label: "Effective date", kind: "date", required: true },
      { name: "resolution_scope", label: "Scope decided", kind: "select", options: SCOPES, hint: "The disputed scope when left blank. It cannot be wider than that." },
      { name: "scope_items", label: "Accepted issues", kind: "scope_items", hint: "Partially upheld only: one per line as  issue | reason." },
      { name: "remedy_command_refs", label: "Remedy command references", kind: "list", hint: "Required unless the outcome is rejected. Recorded only, never applied here." },
      evidence(),
    ],
    done: "The service recorded the decision and closed the case. The obligation itself was not changed." },
  { key: "dispute.withdraw", title: "Withdraw", service: OBLIGATION, path: `${OT}/withdraw`, action: "OBLIGATION_DISPUTE_WITHDRAW", versioned: true, danger: true,
    description: "Ends an open case without a merits decision. Final.", independence: "Only the person who raised the case may withdraw it.",
    fields: [{ name: "withdrawal_reason", label: "Why it is withdrawn", kind: "textarea", required: true }], done: "The service recorded the withdrawal." },
  { key: "dispute.successor", title: "Record a successor decision", service: OBLIGATION, path: `${OT}/successor-decisions`, action: "OBLIGATION_DISPUTE_SUCCESSOR_RECORD", versioned: true, danger: true,
    description: "A finalised decision is never edited: a correction is a new versioned decision that supersedes the latest one. The earlier decision and the obligation are unchanged.",
    independence: "The adjudicator must be independent of the person who raised the case.",
    fields: [
      { name: "supersedes_version", label: "Supersedes decision version", kind: "integer", required: true, hint: "0 for the decision on the case, otherwise the latest successor version. This is the concurrency token." },
      { name: "outcome_code", label: "Outcome", kind: "select", required: true, options: MERITS },
      ...decisionFields().slice(0, 1),
      { name: "resolution_scope", label: "Scope decided", kind: "select", options: SCOPES },
      ...decisionFields().slice(1),
    ],
    done: "The service recorded a new versioned decision. Earlier decisions stay on record." },
  { key: "quarantine.propose", title: "Propose a reconciliation (maker)", service: OBLIGATION, path: `${OT}/quarantine-reconciliations`, action: "OBLIGATION_DISPUTE_QUARANTINE_RECONCILE_PROPOSE", versioned: true,
    description: "Proposes the correct state and outcome for a quarantined case. Nothing changes on the case until a different person approves.",
    independence: "The person who raised the case may not propose.",
    fields: [
      { name: "target_state", label: "Target state", kind: "select", required: true, options: [["RESOLVED", "Resolved"], ["WITHDRAWN", "Withdrawn"]] },
      { name: "outcome_code", label: "Outcome", kind: "select", required: true, options: [...MERITS, ["WITHDRAWN", "Withdrawn (target state withdrawn only)"]] },
      ...decisionFields(),
    ],
    done: "The service recorded the proposal. The case stays quarantined until another person approves." },
  { key: "quarantine.approve", title: "Approve this proposal (checker)", service: OBLIGATION, path: `${OT}/quarantine-reconciliations/{sub}/approve`, action: "OBLIGATION_DISPUTE_QUARANTINE_RECONCILE_APPROVE", versioned: true, danger: true,
    description: "Approving marks the case reconciled. Its status, outcome and the obligation are untouched.",
    independence: "The approver must be independent of the proposer, the person who raised the case, and the original decider and any successor adjudicator.",
    fields: [{ name: "note", label: "Note", kind: "textarea" }], done: "The service approved the proposal and marked the case reconciled." },
  { key: "quarantine.reject", title: "Reject this proposal (checker)", service: OBLIGATION, path: `${OT}/quarantine-reconciliations/{sub}/reject`, action: "OBLIGATION_DISPUTE_QUARANTINE_RECONCILE_APPROVE", versioned: true, danger: true,
    description: "The case stays quarantined and a new proposal may be made.", independence: "Same independence rules as approval.",
    fields: [{ name: "note", label: "Reason for rejecting", kind: "textarea", required: true }], done: "The service rejected the proposal. The case stays quarantined." },
  { key: "proxy.revoke", title: "Revoke this proxy", service: "boardResolutions", path: "/v1/resolutions/{id}/proxy-delegations/{sub}/revoke", action: "RESOLUTION_PROXY_REVOKE", danger: true,
    description: "Prospective only: effective from the server's time when recorded. Ballots already cast under it are kept and counted; a vote cast with it afterwards is refused. A delegation is revoked once.",
    fields: [{ name: "reason", label: "Reason", kind: "textarea", required: true }, { name: "evidence_ref", label: "Evidence reference", kind: "text" }],
    done: "The service recorded the revocation." },
];

export const CONTAINMENT_SERVICES = [
  { svc: "boardResolutions", label: "Board resolutions", classes: ["VOTING_INITIATION", "VOTE_CAST"] },
  { svc: "contracts", label: "Contract lifecycle", classes: ["SIGNATURE_DISPATCH", "EXECUTION_CERTIFICATION"] },
  { svc: "obligationTracking", label: "Obligation tracking", classes: ["DISPUTE_FINALIZATION"] },
  { svc: "corporateActions", label: "Corporate actions", classes: ["SHARE_FILING_CERTIFICATION"] },
] as const satisfies readonly { svc: ServiceName; label: string; classes: readonly string[] }[];

export const OUTBOX_SERVICES = [
  { svc: "clauseTemplate", label: "Clause templates" },
  { svc: "contracts", label: "Contract lifecycle" },
  { svc: "corporateActions", label: "Corporate actions" },
  { svc: "filingTracker", label: "Filing tracker" },
  { svc: "obligationTracking", label: "Obligation tracking" },
  { svc: "obligations", label: "Obligations register" },
] as const satisfies readonly { svc: ServiceName; label: string }[];

const containment: Round2Command[] = CONTAINMENT_SERVICES.flatMap(({ svc, classes }) => {
  const P = "/v1/containment-switches";
  const mk = (op: string, c: Omit<Round2Command, "key" | "service">): Round2Command => ({ ...c, key: `containment.${svc}.${op}`, service: svc });
  return [
    mk("propose", { title: "Request a containment switch", path: P, action: "CONTAINMENT_SWITCH_REQUEST", session: ["legal_entity_id"],
      description: "Records a request. It blocks nothing until a different person approves it. A switch only blocks the command class and never relaxes a gate.",
      fields: [
        { name: "command_class", label: "Command class", kind: "select", required: true, options: classes.map((c) => [c, c.replace(/_/g, " ").toLowerCase()] as const) },
        { name: "purpose", label: "Purpose", kind: "textarea", required: true, hint: "At least 10 characters." },
        { name: "expires_at", label: "Review deadline (UTC)", kind: "datetime", required: true, hint: "At most 30 days ahead. An engaged switch keeps blocking past it until restored." },
      ], done: "The service recorded the request. Nothing is blocked until it is approved." }),
    mk("approve", { title: "Approve and engage", path: `${P}/{id}/approve`, action: "CONTAINMENT_SWITCH_APPROVE", versioned: true, danger: true,
      description: "Engages the switch: the command class is refused (423 containment_active) for the legal entity until it is restored.",
      independence: "The approver must differ from the requester.", fields: [], done: "The service engaged the switch." }),
    mk("cancel", { title: "Withdraw the request", path: `${P}/{id}/cancel`, action: "CONTAINMENT_SWITCH_REQUEST", versioned: true,
      description: "Withdraws a proposed switch. An engaged switch is lifted only by restore.", fields: [], done: "The service withdrew the request." }),
    mk("review", { title: "Record evidence and independent review", path: `${P}/{id}/review`, action: "CONTAINMENT_SWITCH_REVIEW", versioned: true,
      description: "Evidence and review that must be on record before a restore. A later review replaces an earlier one; both stay in the history.",
      independence: "The reviewer must differ from the requester and the approver.",
      fields: [{ name: "evidence_ref", label: "Evidence reference", kind: "text", required: true }, { name: "review_ref", label: "Review reference", kind: "text", required: true }],
      done: "The service recorded the evidence and review." }),
    mk("restore", { title: "Restore (lift the switch)", path: `${P}/{id}/restore`, action: "CONTAINMENT_SWITCH_RESTORE", versioned: true, danger: true,
      description: "Lifts an engaged switch after evidence, independent review and backlog reconciliation. Prospective only: nothing refused meanwhile is replayed.",
      independence: "The restorer must be none of the requester, approver and reviewer.",
      fields: [{ name: "reconciliation_ref", label: "Backlog reconciliation reference", kind: "text", required: true }], done: "The service lifted the switch." }),
  ];
});

const outbox: Round2Command[] = OUTBOX_SERVICES.flatMap(({ svc }) => {
  const P = "/v1/admin/outbox";
  const mk = (op: string, c: Omit<Round2Command, "key" | "service">): Round2Command => ({ ...c, key: `outbox.${svc}.${op}`, service: svc });
  return [
    mk("request", { title: "Request a redrive", path: `${P}/redrives`, action: "OUTBOX_REDRIVE_REQUEST", session: ["legal_entity_id"],
      description: "Up to the direct limit runs at once for you. More is a bulk redrive that waits for a different person to approve before it expires. Original event ids and payloads are preserved and no business command is re-run.",
      fields: [
        { name: "event_type", label: "Event type", kind: "text" },
        { name: "event_ids", label: "Event ids", kind: "list", hint: "Optional list of quarantined event ids." },
        { name: "older_than_seconds", label: "Older than (seconds)", kind: "integer" },
        { name: "reason", label: "Reason", kind: "textarea", required: true },
        { name: "evidence_ref", label: "Evidence reference", kind: "text" },
      ], done: "The service accepted the redrive request." }),
    mk("approve", { title: "Approve and execute", path: `${P}/redrives/{id}/approve`, action: "OUTBOX_REDRIVE_APPROVE", danger: true,
      description: "Executes a bulk redrive. Eligibility is re-checked at execution and rows published since are skipped and counted.",
      independence: "The approver must differ from the requester.", fields: [{ name: "note", label: "Note", kind: "textarea" }], done: "The service executed the redrive." }),
    mk("reject", { title: "Reject", path: `${P}/redrives/{id}/reject`, action: "OUTBOX_REDRIVE_APPROVE", danger: true,
      description: "Rejects a bulk redrive request.", independence: "The decider must differ from the requester.",
      fields: [{ name: "note", label: "Reason for rejecting", kind: "textarea", required: true }], done: "The service rejected the redrive request." }),
    mk("requeue", { title: "Requeue this one event", path: `${P}/{id}/requeue`, action: "OUTBOX_EVENT_REQUEUE",
      description: "Redrives one quarantined event for one authorized actor. The event id and payload are untouched.",
      fields: [{ name: "reason", label: "Reason", kind: "textarea", required: true }, { name: "evidence_ref", label: "Evidence reference", kind: "text" }],
      done: "The service requeued the event." }),
  ];
});

export const ROUND2_COMMANDS: readonly Round2Command[] = [...base, ...containment, ...outbox];
export const COMMAND_BY_KEY: ReadonlyMap<string, Round2Command> = new Map(ROUND2_COMMANDS.map((c) => [c.key, c]));

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const REF_RE = /^[A-Za-z0-9._:~-]{1,200}$/;

/** Split a list field on commas and line breaks. */
export function parseList(raw: string): string[] {
  return [...new Set(raw.split(/[\n,]/).map((s) => s.trim()).filter(Boolean))];
}

/** One accepted issue per line, as "issue | reason". Returns null when a line is malformed. */
export function parseScopeItems(raw: string): { issue: string; reason: string }[] | null {
  const out: { issue: string; reason: string }[] = [];
  for (const line of raw.split("\n").map((l) => l.trim()).filter(Boolean)) {
    const at = line.indexOf("|");
    const issue = at < 0 ? "" : line.slice(0, at).trim();
    const reason = at < 0 ? "" : line.slice(at + 1).trim();
    if (!issue || !reason) return null;
    out.push({ issue, reason });
  }
  return out;
}

export type BuildContext = { legalEntityId?: string; version?: number; now?: Date };
export type BuildResult = { ok: true; body: Record<string, unknown> } | { ok: false; message: string };

/** Validate the form values and build the JSON body the service expects. The service re-validates everything. */
export function buildBody(cmd: Round2Command, values: Record<string, string>, ctx: BuildContext = {}): BuildResult {
  const body: Record<string, unknown> = {};
  const now = ctx.now ?? new Date();
  for (const f of cmd.fields) {
    const raw = (values[f.name] ?? "").trim();
    if (!raw) {
      if (f.required) return { ok: false, message: `${f.label} is required.` };
      continue;
    }
    switch (f.kind) {
      case "list": {
        const list = parseList(raw);
        if (f.name === "event_ids" && list.some((v) => !/^[0-9a-f-]{36}$/i.test(v))) return { ok: false, message: `${f.label} must be event ids (UUIDs).` };
        if (f.name !== "event_ids" && list.some((v) => !REF_RE.test(v) && v.length > 500)) return { ok: false, message: `${f.label}: a reference is too long.` };
        body[f.name] = list;
        break;
      }
      case "scope_items": {
        const items = parseScopeItems(raw);
        if (!items) return { ok: false, message: `${f.label}: write each as "issue | reason".` };
        body[f.name] = items;
        break;
      }
      case "date":
        if (!DATE_RE.test(raw)) return { ok: false, message: `${f.label} must be a date (YYYY-MM-DD).` };
        if (f.name === "decision_date" && raw > now.toISOString().slice(0, 10)) return { ok: false, message: `${f.label} may not be in the future.` };
        body[f.name] = raw;
        break;
      case "datetime": {
        const d = new Date(raw.length === 16 ? `${raw}:00Z` : raw);
        if (Number.isNaN(d.getTime())) return { ok: false, message: `${f.label} is not a valid date and time.` };
        if (f.name === "expires_at") {
          if (d <= now) return { ok: false, message: `${f.label} must be in the future.` };
          if (d.getTime() - now.getTime() > 30 * 86400_000) return { ok: false, message: `${f.label} can be at most 30 days ahead.` };
        }
        body[f.name] = d.toISOString();
        break;
      }
      case "integer": {
        if (!/^\d+$/.test(raw)) return { ok: false, message: `${f.label} must be a whole number.` };
        body[f.name] = Number(raw);
        break;
      }
      case "select":
        if (!f.options?.some(([v]) => v === raw)) return { ok: false, message: `Choose a valid ${f.label.toLowerCase()}.` };
        body[f.name] = raw;
        break;
      default:
        body[f.name] = raw;
    }
  }
  if (cmd.key === "containment.obligationTracking.propose" || cmd.key.endsWith(".propose")) {
    if (cmd.key.startsWith("containment.") && String(body.purpose ?? "").length < 10) return { ok: false, message: "Purpose must be at least 10 characters." };
  }
  if (cmd.key === "quarantine.propose" || cmd.key === "dispute.resolve" || cmd.key === "dispute.successor") {
    const outcome = body.outcome_code;
    const items = body.scope_items as unknown[] | undefined;
    if (outcome === "PARTIALLY_UPHELD" && !items?.length) return { ok: false, message: "A partially upheld decision must itemise the accepted issues." };
    if (outcome !== "PARTIALLY_UPHELD" && items?.length) return { ok: false, message: "Accepted issues are only for a partially upheld decision." };
    if (outcome && outcome !== "REJECTED" && outcome !== "WITHDRAWN" && !(body.remedy_command_refs as unknown[] | undefined)?.length) {
      return { ok: false, message: "A remedy command reference is required unless the outcome is rejected." };
    }
  }
  if (cmd.key === "quarantine.propose") {
    const withdrawn = body.target_state === "WITHDRAWN";
    if (withdrawn !== (body.outcome_code === "WITHDRAWN")) return { ok: false, message: "Target state withdrawn goes with outcome withdrawn, and resolved with one of the four merits outcomes." };
    if (withdrawn && body.remedy_command_refs) return { ok: false, message: "A withdrawal carries no remedy references." };
  }
  if (cmd.session?.includes("legal_entity_id")) {
    if (!ctx.legalEntityId) return { ok: false, message: "Your session names no legal entity." };
    body.legal_entity_id = ctx.legalEntityId;
  }
  if (cmd.versioned) {
    if (!Number.isInteger(ctx.version) || (ctx.version as number) < 1) return { ok: false, message: "The version of this record is unknown. Reload the page." };
    body.expected_version = ctx.version;
  }
  return { ok: true, body };
}

/** The ids a path may carry: nothing that could change the route. */
export const PATH_ID_RE = /^[A-Za-z0-9._:~-]{1,200}$/;

export function resolvePath(cmd: Round2Command, target: { id?: string; sub?: string }): string | null {
  let path = cmd.path;
  for (const [token, value] of [["{id}", target.id], ["{sub}", target.sub]] as const) {
    if (!path.includes(token)) continue;
    if (!value || !PATH_ID_RE.test(value)) return null;
    path = path.replace(token, encodeURIComponent(value));
  }
  return path;
}
