// Reads for the LEG-05 / LEG-06 / LEG-07 completion routes: a contract's approval trail, reviews, parties, novations,
// clause links, version changes and executed artifact; a clause's evidence, as-of standing and version comparison;
// the approved-clause lookup and the playbook; an obligation's evidence, the due schedule, the overdue critical list
// and the contract-to-obligation map; and the contract review policies.
//
// The same rules as lib/api/legal-ops.ts: a read that failed is an error the page shows and never an empty list, a
// section of a drawer that could not be read says so, and values a service marks UNVERIFIED or NOT_CHECKED are carried
// into the text. A refusal that is an answer (no clause in force, more than one in force) is shown as the service gave it.

import { apiGet, type ApiResult, type Identity } from "./client";
import type { ServiceName } from "./config";
import { explainRegisterError } from "./legal-registers";
import { getOpsDetail, type OpsDetail, type OpsItem, type OpsKind, type OpsList, type OpsSection } from "./legal-ops";
import { getPolicyDetail, isPolicyKind, type PolicyKind } from "./legal-policies";
import { FILING_KEYS, filingActions } from "@/lib/legal-share-filing-commands";
import { EVIDENCE_LINK_KEYS, evidenceLinkActions } from "@/lib/legal-evidence-link-commands";
import { clauseCheckText, dateParam, reviewStanding, versionParam, windowParam, type GovParams } from "@/lib/legal-governance-commands";

type Rec = Record<string, unknown>;
const s = (v: unknown): string => (typeof v === "string" ? v : v == null ? "" : String(v));
// A false or empty part is left out, so `condition && "text"` never prints the word false.
const join = (...p: unknown[]): string[] => p.filter((x) => x !== false && x !== true).map(s).filter(Boolean);
const day = (v: unknown): string => s(v).slice(0, 10);
const words = (v: string): string => v.toLowerCase().replace(/_/g, " ").replace(/^./, (c) => c.toUpperCase());
const enc = encodeURIComponent;
const list = (v: unknown): Rec[] => (Array.isArray(v) ? (v as Rec[]) : []);
const strings = (v: unknown): string[] => (Array.isArray(v) ? (v as unknown[]).map(s).filter(Boolean) : []);

/** The kinds of record this module opens in the drawer, on top of the ones legal-ops.ts opens. */
export type GovKind = OpsKind | "review_policy" | PolicyKind;

type Read = { ok: true; data: Rec } | { ok: false; error: string };

async function read(service: ServiceName, path: string, identity: Identity, query?: Record<string, string | number | undefined>): Promise<Read> {
  const r = await apiGet<Rec>(service, path, { identity, query });
  return r.ok ? { ok: true, data: r.data ?? {} } : { ok: false, error: explainRegisterError(r.error.message) };
}

/** A section built from one read: the service's failure becomes the section's error. */
function sectionOf(label: string, got: Read, items: (d: Rec) => OpsItem[], subCommand?: string[]): OpsSection {
  return got.ok ? { label, items: items(got.data), subCommand } : { label, items: [], error: got.error };
}

// ── item shapes (pure) ──────────────────────────────────────────────────────

export const trailItem = (t: Rec): OpsItem => ({
  id: s(t.trail_id),
  title: words(s(t.event)),
  lines: join(
    `${day(t.created_at)} by ${s(t.actor_id)}`,
    t.contract_version != null && `version ${s(t.contract_version)}`,
    t.governance_decision_id && `governance decision ${s(t.governance_decision_id)}`,
    t.document_hash && `document ${s(t.document_hash)}`,
    t.reason && `reason: ${s(t.reason)}`,
  ),
});

export const reviewItem = (r: Rec): OpsItem => ({
  id: s(r.review_id),
  title: `${words(s(r.review_kind))} review of version ${s(r.contract_version)}`,
  status: s(r.status),
  actionFor: s(r.status) === "REQUESTED" ? ["contract_review_decide"] : undefined,
  lines: join(`requested ${day(r.requested_at)} by ${s(r.requested_by)}`, r.decided_by && `decided ${day(r.decided_at)} by ${s(r.decided_by)}`, r.decision_note && `note: ${s(r.decision_note)}`),
});

export const partyItem = (p: Rec): OpsItem => ({
  id: s(p.party_id),
  title: `${s(p.name)} (${words(s(p.role))})`,
  status: p.ended_on ? "ENDED" : "ACTIVE",
  actionFor: p.ended_on ? undefined : ["contract_party_end"],
  lines: join(
    `identity: ${s(p.identity_check) || "NOT_CHECKED"}`,
    s(p.source) === "PARTY_REGISTER" ? `party register ${s(p.party_ref)}` : "named on the contract only",
    p.notes && s(p.notes),
    p.ended_on && `ended ${day(p.ended_on)}: ${s(p.ended_reason)}`,
  ),
});

export const novationItem = (n: Rec): OpsItem => ({
  id: s(n.novation_id),
  title: `${words(s(n.kind))}: ${s(n.from_counterparty_name)} → ${s(n.to_counterparty_name)}`,
  lines: join(`effective ${day(n.effective_on)}, recorded ${day(n.recorded_at)} by ${s(n.recorded_by)}`, `reason: ${s(n.reason)}`, `consent evidence: ${s(n.consent_evidence_ref)}`, n.document_vault_id && `agreement ${s(n.document_vault_id)}`),
});

export const clauseLinkItem = (l: Rec): OpsItem => ({
  id: s(l.link_id),
  title: s(l.clause_id),
  status: l.removed_at ? "REMOVED" : "LINKED",
  actionFor: l.removed_at ? undefined : ["contract_clause_remove"],
  lines: join(
    clauseCheckText(s(l.clause_check)),
    l.clause_version != null && `version ${s(l.clause_version)}`,
    l.clause_status && `status ${s(l.clause_status)} when linked`,
    l.clause_text_hash && `text ${s(l.clause_text_hash)}`,
    `position ${s(l.position)}`,
    l.removed_at && `removed ${day(l.removed_at)} by ${s(l.removed_by)}: ${s(l.removal_reason)}`,
  ),
});

export const evidenceItem = (e: Rec): OpsItem => ({
  id: s(e.evidence_id),
  title: `${words(s(e.kind))}: ${s(e.reference)}`,
  lines: join(e.description && s(e.description), `${day(e.recorded_at)} by ${s(e.recorded_by)}`),
});

const changeItem = (c: Rec, i: number): OpsItem => ({ id: `${s(c.field)}-${i}`, title: words(s(c.field)), lines: [`from ${show(c.from)}`, `to ${show(c.to)}`] });
const show = (v: unknown): string => (v == null || v === "" ? "—" : typeof v === "object" ? JSON.stringify(v) : s(v));

const clauseSummaryLines = (c: Rec): string[] =>
  join(
    `version ${s(c.version)}, ${s(c.status)}`,
    `effective ${day(c.effective_from)}${c.effective_to ? ` to ${day(c.effective_to)}` : ""}`,
    c.body_hash && `text hash ${s(c.body_hash)}`,
    c.risk_classification && `risk ${s(c.risk_classification)}`,
    c.language && `language ${s(c.language)}`,
    strings(c.policy_tags).length > 0 && `policy tags: ${strings(c.policy_tags).join(", ")}`,
    strings(c.contract_types).length > 0 && `contract types: ${strings(c.contract_types).join(", ")}`,
    c.approval_owner && `approval owner ${s(c.approval_owner)}`,
    c.authored_by_ai && (c.human_review_confirmed_by ? `AI-authored; a person confirmed review: ${s(c.human_review_confirmed_by)}` : "AI-authored; no human review confirmed"),
  );

// ── contract drawer ─────────────────────────────────────────────────────────

const EXECUTED = ["EXECUTED", "EFFECTIVE", "TERMINATED", "EXPIRED", "ARCHIVED"];

async function contractSections(identity: Identity, id: string, detail: OpsDetail, gp: GovParams): Promise<OpsSection[]> {
  const e = enc(id);
  const version = Number(detail.facts.find(([k]) => k === "Version")?.[1] ?? 0);
  const asked = versionParam(gp.g_from) && versionParam(gp.g_to) ? { from: versionParam(gp.g_from)!, to: versionParam(gp.g_to)! } : null;
  const pair = asked ?? (version > 1 ? { from: version - 1, to: version } : null);
  const [trail, reviews, parties, novations, clauses, compare, artifact, gate, submissions] = await Promise.all([
    read("contracts", `/v1/contracts/${e}/approval-trail`, identity),
    read("contracts", `/v1/contracts/${e}/reviews`, identity),
    read("contracts", `/v1/contracts/${e}/parties`, identity),
    read("contracts", `/v1/contracts/${e}/novations`, identity),
    read("contracts", `/v1/contracts/${e}/clauses`, identity, { include_removed: "true" }),
    pair ? read("contracts", `/v1/contracts/${e}/versions/compare`, identity, { from: pair.from, to: pair.to }) : Promise.resolve(null),
    EXECUTED.includes(detail.status) ? read("contracts", `/v1/contracts/${e}/executed-artifact`, identity) : Promise.resolve(null),
    read("contracts", `/v1/contracts/${e}/execution-gate`, identity),
    read("contracts", `/v1/contracts/${e}/execution-evidence`, identity),
  ]);
  const out: OpsSection[] = [
    sectionOf("Approval trail", trail, (d) => list(d.trail).map(trailItem)),
    sectionOf("Reviews", reviews, (d) => [
      { id: "standing", title: reviewStanding({ required: strings(d.required), satisfied: strings(d.satisfied), outstanding: strings(d.outstanding) }), lines: join(`version ${s(d.contract_version)}`, list(d.policies).length > 0 && `${list(d.policies).length} active polic${list(d.policies).length === 1 ? "y" : "ies"} apply across contracts`) },
      ...list(d.reviews).map(reviewItem),
    ], ["contract_review_decide"]),
    sectionOf("Parties", parties, (d) => list(d.parties).map(partyItem), ["contract_party_end"]),
    sectionOf("Assignments and novations", novations, (d) => list(d.novations).map(novationItem)),
    sectionOf("Clauses used", clauses, (d) => list(d.clauses).map(clauseLinkItem), ["contract_clause_remove"]),
  ];
  out.push(
    sectionOf("Execution gate (the execution policy decides how this contract can be executed)", gate, (d) => [
      { id: "state", title: `Execution: ${words(s(d.execution_state) || "NOT_EXECUTED")}`, lines: join(`contract ${words(s(d.contract_status))}`, d.governing_law_jurisdiction ? `governing law ${s(d.governing_law_jurisdiction)}` : "no governing-law jurisdiction stated", s(d.note)) },
      ...list(d.requirements).map((r) => ({ id: s(r.code), title: `${words(s(r.code))}: ${s(r.status)}`, lines: join(r.detail, ...strings(r.reasons)) })),
      ...list(d.permitted_forms).map((f) => ({ id: `${s(f.policy_id)}`, title: `Permitted form: ${words(s(f.execution_form))}`, lines: join(`policy ${s(f.policy_key)} v${s(f.policy_version)}`, f.usable === true ? "usable now" : "not usable now", strings(f.blockers).length > 0 && `blocked by ${strings(f.blockers).join(", ")}`, `authority: ${words(s(f.authority_requirement))}`) })),
    ]),
    sectionOf("Execution evidence submitted", submissions, (d) => list(d.submissions).map((x) => ({ id: s(x.submission_id), title: `${words(s(x.execution_form))}, stated executed ${s(x.execution_date_stated)}`, status: s(x.status).replace("EXECUTION_EVIDENCE_", ""), lines: join(`submitted by ${s(x.submitted_by)} on ${day(x.submitted_at)}`, `policy ${s(x.policy_key)} v${s(x.policy_version)}`, `against contract version ${s(x.contract_version)}`, x.review && `reviewed by ${s((x.review as Rec).reviewed_by)}: ${s((x.review as Rec).decision)}`, x.note), actionFor: s(x.status) === "EXECUTION_EVIDENCE_SUBMITTED" ? ["contract_execution_review"] : [] })), ["contract_execution_review"]),
  );
  if (compare && pair) {
    out.push(sectionOf(`Changes from version ${pair.from} to ${pair.to}`, compare, (d) => (d.identical ? [{ id: "same", title: "The two versions are identical.", lines: [] }] : list(d.changes).map(changeItem))));
  }
  if (artifact) {
    out.push(sectionOf("Executed artifact", artifact, (d) => [{
      id: "artifact",
      title: `Executed ${day(d.executed_at)} as version ${s(d.contract_version)}`,
      lines: join(
        d.signed_by && `signed by ${s(d.signed_by)}`,
        d.execution_recorded_by && `recorded by ${s(d.execution_recorded_by)}`,
        d.document_vault_id && `document ${s(d.document_vault_id)}`,
        d.document_hash && `executed hash ${s(d.document_hash)}`,
        d.approved_document_hash && `approved hash ${s(d.approved_document_hash)}`,
        d.digest_match != null && (d.digest_match ? "executed and approved digests match" : "executed and approved digests DIFFER"),
        `integrity: ${s(d.integrity) || "UNVERIFIED"}`,
        `signature evidence: ${s(d.signature_evidence_status) || "NOT_CHECKED"}`,
      ),
    }]));
  }
  return out;
}

// ── clause drawer ───────────────────────────────────────────────────────────

async function clauseSections(identity: Identity, id: string, gp: GovParams): Promise<OpsSection[]> {
  const e = enc(id);
  const asOf = dateParam(gp.g_as_of);
  const from = versionParam(gp.g_from);
  const to = versionParam(gp.g_to);
  const [evidence, asOfRead, compare] = await Promise.all([
    read("clauseTemplate", `/v1/clauses/${e}/evidence`, identity),
    asOf ? read("clauseTemplate", `/v1/clauses/${e}/as-of`, identity, { date: asOf }) : Promise.resolve(null),
    from && to ? read("clauseTemplate", `/v1/clauses/${e}/versions/compare`, identity, { from, to }) : Promise.resolve(null),
  ]);
  const out: OpsSection[] = [
    sectionOf("Evidence", evidence, (d) => {
      const c = (d.clause ?? {}) as Rec;
      return [
        { id: "applicability", title: "Applicability and text hash", lines: clauseSummaryLines(c) },
        ...strings(d.approval_trail).map((t, i) => ({ id: `trail-${i}`, title: t, lines: [] as string[] })),
        ...list(d.history).map((h, i) => ({ id: `h-${i}`, title: `Version ${s(h.version_number)}: ${words(s(h.status))}`, lines: join(s(h.change_summary), h.body_hash && `text ${s(h.body_hash)}`, `${day(h.created_at)}${h.actor_id ? ` by ${s(h.actor_id)}` : ""}`) })),
      ];
    }),
  ];
  if (asOfRead && asOf) {
    out.push(sectionOf(`Standing on ${asOf}`, asOfRead, (d) => [
      { id: "standing", title: words(s(d.standing)), lines: clauseSummaryLines((d.clause ?? {}) as Rec) },
      ...(d.in_force ? [{ id: "in-force", title: "The version in force on that date", lines: clauseSummaryLines(d.in_force as Rec) }] : []),
    ]));
  }
  if (compare && from && to) {
    out.push(sectionOf(`Version ${from} compared with version ${to}`, compare, (d) => (d.identical
      ? [{ id: "same", title: "The two versions are identical.", lines: join(d.from_body_hash && `text ${s(d.from_body_hash)}`) }]
      : [
        ...list(d.changes).map(changeItem),
        ...strings(d.lines_removed).map((l, i) => ({ id: `rm-${i}`, title: `− ${l}`, lines: [] as string[] })),
        ...strings(d.lines_added).map((l, i) => ({ id: `add-${i}`, title: `+ ${l}`, lines: [] as string[] })),
      ])));
  }
  return out;
}

// ── obligation drawer ───────────────────────────────────────────────────────

/** The case commands a dispute can take next, by its status. The service still decides: this only keeps the list to what can apply. */
export function disputeActions(status: string, reconciliation: string): string[] {
  const open = ["RAISED", "UNDER_REVIEW", "ESCALATED"].includes(status);
  if (!open) return [];
  return [
    ...(status === "RAISED" ? ["obligation_dispute_start_review"] : []),
    ...(status === "RAISED" || status === "UNDER_REVIEW" ? ["obligation_dispute_escalate"] : []),
    ...(status === "UNDER_REVIEW" || status === "ESCALATED" ? ["obligation_dispute_resolve"] : []),
    "obligation_dispute_withdraw", "obligation_dispute_deadline_override",
    ...(reconciliation === "NEEDS_RECONCILIATION" ? ["obligation_dispute_reconcile"] : []),
  ];
}

const DISPUTE_KEYS = ["obligation_dispute_start_review", "obligation_dispute_escalate", "obligation_dispute_resolve", "obligation_dispute_withdraw", "obligation_dispute_deadline_override", "obligation_dispute_reconcile"];

function disputeItem(d: Rec): OpsItem {
  const o = (d.deadline_override ?? null) as Rec | null;
  return {
    id: s(d.dispute_id), title: `${words(s(d.disputed_scope) || "OBLIGATION")} dispute: ${s(d.reason)}`, status: s(d.case_state) || s(d.status),
    lines: join(
      `raised by ${s(d.raised_by)}${d.raised_at ? ` on ${day(d.raised_at)}` : ""}`,
      d.obligation_revision != null && `against revision ${s(d.obligation_revision)}`,
      s(d.status) !== s(d.case_state) && `stored as ${words(s(d.status))}`,
      d.reviewer_subject && `reviewer ${s(d.reviewer_subject)}`,
      d.counterparty_position && `counterparty: ${s(d.counterparty_position)}`,
      strings(d.evidence_refs).length > 0 && `evidence: ${strings(d.evidence_refs).join(", ")}`,
      d.outcome_code && `outcome ${words(s(d.outcome_code))} under policy ${s(d.policy_version)}: ${s(d.resolution)}`,
      d.withdrawal_reason && `withdrawn: ${s(d.withdrawal_reason)}`,
      o && `deadline exception to ${s(o.revised_due_date)} (original ${s(o.original_due_date)}) on ${s(o.authority)}`,
      s(d.reconciliation_status) === "NEEDS_RECONCILIATION" && "legacy case: needs reconciliation by a reviewer",
      d.legacy_origin === true && "raised before disputes were their own record",
    ),
    actionFor: disputeActions(s(d.status), s(d.reconciliation_status)),
  };
}

async function obligationSections(identity: Identity, id: string): Promise<OpsSection[]> {
  const ev = await read("obligationTracking", `/v1/obligations/${enc(id)}/evidence`, identity);
  const disputes = await read("obligationTracking", `/v1/obligations/${enc(id)}/disputes`, identity);
  return [
    sectionOf("Disputes (the obligation keeps its own status; DISPUTED is an overlay)", disputes, (d) => list(d.disputes).map(disputeItem), DISPUTE_KEYS),
    sectionOf("Evidence", ev, (d) => {
      const byKind = (d.by_kind ?? {}) as Record<string, number>;
      return [
        { id: "summary", title: `Completion evidence: ${s(d.completion_evidence) || "NOT_CHECKED"}`, lines: join(Object.keys(byKind).length > 0 ? Object.entries(byKind).map(([k, n]) => `${words(k)} ${n}`).join(", ") : "No evidence recorded yet") },
        ...list(d.evidence).map(evidenceItem),
      ];
    }),
  ];
}

export function filingItem(f: Rec): OpsItem {
  return {
    id: s(f.filing_id), title: `${words(s(f.kind))}: ${words(s(f.outcome))}`, status: s(f.stage) || s(f.kind),
    lines: join(
      `${day(f.occurred_on)} recorded by ${s(f.recorded_by)}`,
      f.registry_ref && `registry reference ${s(f.registry_ref)} (not verified)`,
      f.answers_filing_id && `answers submission ${s(f.answers_filing_id)}`,
      f.reason && `reason: ${s(f.reason)}`,
      f.prepared_by && `prepared by ${s(f.prepared_by)}`,
      f.form_code && `form ${s(f.form_code)}${f.due_date ? `, due ${day(f.due_date)}` : ""} (rule check ${s(f.rule_check) || "NOT_CHECKED"})`,
      f.review_id && `review ${s(f.review_id)} by ${s(f.reviewed_by)}, authority reference ${s(f.authority_reference)}`,
      f.source_artifact_ref && `source artifact ${s(f.source_artifact_ref)} (hash ${s(f.document_hash)})`,
    ),
    actionFor: filingActions(s(f.kind), s(f.stage)),
  };
}

export const evidenceLinkItem = (e: Rec): OpsItem => ({
  id: s(e.evidence_id), title: `${words(s(e.evidence_type))}: ${s(e.document_ref)}`, status: s(e.link_status) || s(e.document_check) || "NOT_CHECKED",
  actionFor: evidenceLinkActions(s(e.link_status)), version: typeof e.link_version === "number" ? e.link_version : undefined,
  lines: join(s(e.document_check) && `document check ${s(e.document_check)}`, e.superseded_by_evidence_id && `superseded by ${s(e.superseded_by_evidence_id)}`, e.link_status && e.link_status !== "ACTIVE" && "no longer actively relied upon", `recorded by ${s(e.recorded_by)}${e.recorded_at ? ` on ${day(e.recorded_at)}` : ""}`, e.description && s(e.description), e.document_check_reason && `check: ${s(e.document_check_reason)}`, e.digest_sha256 && `digest ${s(e.digest_sha256)}`),
});

export function rosterSnapshotItem(r: Rec): OpsItem {
  const voters = new Set(list(r.entries).map((e) => s(e.voter_id)).filter(Boolean)).size;
  const failed = s(r.status) === "NOT_CHECKED";
  return {
    id: s(r.snapshot_id), title: failed ? `Register read failed (as of ${day(r.as_of)})` : `${voters} voters as of ${day(r.as_of)}`, status: s(r.status),
    lines: join(
      `${strings(r.include).map(words).join(" and ") || "Directors"} read by ${s(r.fetched_by)}${r.fetched_at ? ` on ${day(r.fetched_at)}` : ""}`,
      failed && `reason: ${s(r.failure_reason) || "register could not be read"}`,
      failed && "recorded as an attempt; it cannot be used to open voting",
      r.roster_hash && `roster hash ${s(r.roster_hash)}`,
      r.source_hash && `source hash ${s(r.source_hash)}`,
      r.source_version && `register version ${s(r.source_version)}`,
      `identity mapping ${s(r.identity_mapping) || "UNVERIFIED"}`,
    ),
  };
}

/** A correction proposal as recorded. The id is what the approver must enter. Waiting means nothing about the link has changed yet. */
export function supersessionItem(r: Rec): OpsItem {
  const waiting = s(r.status) === "PROPOSED";
  const succ = (r.successor ?? null) as Rec | null;
  return {
    id: s(r.supersession_id), title: `${words(s(r.disposition))}: ${s(r.prior_document_ref)}`, status: waiting ? "WAITING_FOR_APPROVAL" : s(r.status),
    lines: join(`proposal id ${s(r.supersession_id)} for evidence ${s(r.evidence_id)}`, `proposed by ${s(r.proposed_by)}${r.recorded_at ? ` on ${day(r.recorded_at)}` : ""}`, `reason: ${s(r.reason)}, source: ${s(r.source)}, effective ${s(r.effective_date)}`, succ && `successor ${s(succ.document_ref)} (document check ${s(r.successor_document_check) || "NOT_CHECKED"})`, waiting ? "the link has not changed until a different person approves" : `approved by ${s(r.approved_by)}${r.approved_at ? ` on ${day(r.approved_at)}` : ""}`),
  };
}

/** A second-person review as recorded. The id is what the acknowledgement must cite. Nothing here says the registry accepted anything. */
export function filingReviewItem(r: Rec): OpsItem {
  return {
    id: s(r.review_id), title: `Review of submission ${s(r.submission_id)}`, status: s(r.document_check) || "NOT_CHECKED",
    lines: join(`review id ${s(r.review_id)}`, `reviewed by ${s(r.reviewed_by)}${r.recorded_at ? ` on ${day(r.recorded_at)}` : ""}`, `authority reference ${s(r.authority_reference)}, scope ${s(r.scope)}`, r.received_at && `answer received ${s(r.received_at)}`, `source ${s(r.source_artifact_ref)}, document check ${s(r.document_check) || "NOT_CHECKED"}`, r.document_hash && `digest ${s(r.document_hash)}`),
  };
}

async function shareTxnSections(identity: Identity, id: string): Promise<OpsSection[]> {
  const filings = await read("corporateActions", `/v1/share-transactions/${enc(id)}/filings`, identity);
  const evidence = await read("corporateActions", `/v1/share-transactions/${enc(id)}/evidence-attachments`, identity);
  const reviews = await read("corporateActions", `/v1/share-transactions/${enc(id)}/acknowledgement-reviews`, identity);
  const corrections = await read("corporateActions", `/v1/share-transactions/${enc(id)}/evidence-supersessions`, identity);
  return [
    sectionOf("Registry filings (recorded receipts; no registry is connected)", filings, (d) => [
      { id: "standing", title: `Legal effectiveness: ${s(d.legal_effectiveness) || "UNVERIFIED"}`, lines: join(`registry adapter: ${s(d.registry_adapter) || "NOT_CONNECTED"}`, "A registry reference is carried as given and not verified.") },
      ...list(d.filings).map(filingItem),
    ], FILING_KEYS),
    sectionOf("Reviews of the registry\u0027s answer (a review is not an acknowledgement)", reviews, (d) => list(d.reviews).map(filingReviewItem)),
    sectionOf("Corrections proposed to attached evidence (a second person must approve)", corrections, (d) => list(d.supersessions).map(supersessionItem)),
    sectionOf("Evidence attached", evidence, (d) => list(d.evidence).map(evidenceLinkItem), EVIDENCE_LINK_KEYS),
  ];
}

// ── review policy drawer ────────────────────────────────────────────────────

const policyTitle = (p: Rec): string => `${words(s(p.review_kind))} review for ${p.contract_type ? `${s(p.contract_type)} contracts` : "every contract type"}${p.min_value != null ? ` of ${Number(p.min_value).toLocaleString("en-GB")} or more` : ""}`;

async function policyDetail(identity: Identity, id: string): Promise<ApiResult<OpsDetail>> {
  const r = await apiGet<Rec>("contracts", "/v1/contract-review-policies", { identity, query: { include_retired: "true" } });
  if (!r.ok) return r;
  const p = list(r.data.policies).find((x) => s(x.policy_id) === id);
  if (!p) return { ok: false, error: { kind: "http", status: 404, message: "That review policy is not on the register." } };
  return {
    ok: true,
    data: {
      kind: "review_policy", id, title: policyTitle(p), status: p.retired_at ? "RETIRED" : "ACTIVE",
      facts: [["Review", words(s(p.review_kind))], ["Contract type", s(p.contract_type) || "Any"], ["Minimum value", p.min_value != null ? Number(p.min_value).toLocaleString("en-GB") : "None"], ["Created", `${day(p.created_at)} by ${s(p.created_by)}`], ["Retired", p.retired_at ? `${day(p.retired_at)} by ${s(p.retired_by)}` : "—"]],
      sections: [],
    },
  };
}

/**
 * The drawer of a record, with the LEG-05 / LEG-06 / LEG-07 sections added to the ones legal-ops.ts reads. A section
 * that could not be read says so; the rest of the record still shows.
 */
export async function getGovernedDetail(identity: Identity, kind: GovKind, id: string, gp: GovParams = {}, entity = ""): Promise<ApiResult<OpsDetail>> {
  if (isPolicyKind(kind)) return getPolicyDetail(identity, kind, id, entity);
  if (kind === "review_policy") return policyDetail(identity, id);
  const base = await getOpsDetail(identity, kind, id);
  if (!base.ok) return base;
  const d = base.data;
  if (kind === "contract") return { ok: true, data: { ...d, sections: [...d.sections, ...(await contractSections(identity, id, d, gp))] } };
  if (kind === "clause") return { ok: true, data: { ...d, sections: [...d.sections, ...(await clauseSections(identity, id, gp))] } };
  if (kind === "resolution") {
    const proxies = await read("boardResolutions", `/v1/resolutions/${enc(id)}/proxy-delegations`, identity);
    const sec = sectionOf("Proxy delegations", proxies, (p) => list(p.proxy_delegations).map((x) => ({ id: s(x.delegation_id), title: `${s(x.proxy_party_id)} for entitlement ${s(x.entitlement_id)}`, status: s(x.verification_status), lines: join(`recorded by ${s(x.recorded_by)}`, `valid from ${day(x.valid_from)}${x.valid_to ? ` to ${day(x.valid_to)}` : ""}`, `instrument ${s(x.instrument_evidence_ref)} (not checked against a document store)`, x.verified_by && `verified by ${s(x.verified_by)}`, x.instruction), actionFor: s(x.verification_status) === "UNVERIFIED" ? ["resolution_proxy_verify"] : [] })), ["resolution_proxy_verify"]);
    const roster = await read("boardResolutions", `/v1/resolutions/${enc(id)}/roster-snapshots`, identity);
    const rsec = sectionOf("Roster snapshots read from the registers", roster, (r) => [{ id: "register", title: `Register: ${s(r.register) || "NOT_CONFIGURED"}`, lines: join(s(r.register) === "CONFIGURED" ? "A register is connected." : "No register is connected, so a roster given when voting opens stays UNVERIFIED.") }, ...list(r.snapshots).map(rosterSnapshotItem)]);
    return { ok: true, data: { ...d, sections: [...d.sections, sec, rsec] } };
  }
  if (kind === "share_txn") return { ok: true, data: { ...d, sections: [...d.sections, ...(await shareTxnSections(identity, id))] } };
  if (kind === "obligation") {
    const extra = await obligationSections(identity, id);
    const open = extra.some((sec) => sec.items.some((i) => (i.actionFor?.length ?? 0) > 0 && sec.subCommand === DISPUTE_KEYS));
    const facts: [string, string][] = open ? [...d.facts, ["Effective status", `Disputed (overlay on ${words(d.status)})`]] : d.facts;
    return { ok: true, data: { ...d, facts, sections: [...d.sections, ...extra] } };
  }
  return base;
}

// ── tab-level reads ─────────────────────────────────────────────────────────

/** The contract review policies, for the contracts tab. Each opens in the drawer to be retired. */
export async function listReviewPolicies(identity: Identity): Promise<ApiResult<OpsList>> {
  const r = await apiGet<Rec>("contracts", "/v1/contract-review-policies", { identity, query: { include_retired: "true" } });
  if (!r.ok) return r;
  return {
    ok: true,
    data: {
      columns: ["Policy", "Contract type", "Minimum value", "Created", "Status"],
      rows: list(r.data.policies).map((p) => ({ id: s(p.policy_id), status: p.retired_at ? "RETIRED" : "ACTIVE", cells: [policyTitle(p), s(p.contract_type) || "Any", p.min_value != null ? Number(p.min_value).toLocaleString("en-GB") : "None", day(p.created_at), p.retired_at ? `Retired ${day(p.retired_at)}` : "Active"] })),
    },
  };
}

export type ApprovedClauseAnswer =
  | { result: "FOUND"; asOf: string; clause: Rec }
  | { result: "NONE"; code: string; message: string }
  | { result: "CONFLICT"; code: string; message: string; asOf: string; candidates: Rec[] }
  | { result: "ERROR"; message: string };

/**
 * FindApprovedClause. "No clause" (404) and "more than one clause" (409) are answers, not failures: each is returned
 * with the service's code and words, and none is picked for the reader.
 */
export async function findApprovedClause(identity: Identity, q: { category: string; jurisdiction: string; contractType?: string; asOf?: string; entityId?: string }): Promise<ApprovedClauseAnswer> {
  const r = await apiGet<Rec>("clauseTemplate", "/v1/clauses/approved", {
    identity,
    query: { category: q.category, jurisdiction_id: q.jurisdiction, contract_type: q.contractType, as_of: q.asOf, legal_entity_id: q.entityId },
  });
  if (r.ok) return { result: "FOUND", asOf: s(r.data.as_of), clause: (r.data.clause ?? {}) as Rec };
  const body = (r.error.body ?? {}) as Rec;
  if (r.error.status === 404 && s(body.code) === "no_applicable_clause") return { result: "NONE", code: s(body.code), message: s(body.error) || r.error.message };
  if (r.error.status === 409 && s(body.code) === "conflicting_clauses") return { result: "CONFLICT", code: s(body.code), message: s(body.error) || r.error.message, asOf: s(body.as_of), candidates: list(body.candidates) };
  return { result: "ERROR", message: explainRegisterError(r.error.message) };
}

export type PlaybookView = { asOf: string; jurisdiction: string; entries: { clause: Rec; rules: Rec[] }[]; general: Rec[]; conflicts: string[]; note: string };

export async function getPlaybook(identity: Identity, jurisdiction: string, asOf?: string, entityId?: string): Promise<ApiResult<PlaybookView>> {
  const r = await apiGet<Rec>("clauseTemplate", "/v1/playbooks", { identity, query: { jurisdiction_id: jurisdiction, as_of: asOf, legal_entity_id: entityId } });
  if (!r.ok) return r;
  const d = r.data;
  return { ok: true, data: { asOf: s(d.as_of), jurisdiction: s(d.jurisdiction_id), entries: list(d.entries).map((x) => ({ clause: (x.clause ?? {}) as Rec, rules: list(x.deviation_rules) })), general: list(d.general_deviation_rules), conflicts: strings(d.conflicts), note: s(d.note) } };
}

export const clauseLine = (c: Rec): string => `${s(c.title)} (version ${s(c.version)}, ${s(c.status)}, ${s(c.category)}, ${s(c.jurisdiction_id)})`;
export const ruleLine = (r: Rec): string => join(`${s(r.risk_classification)}: ${s(r.description)}`, r.fallback_text && `fallback: ${s(r.fallback_text)}`, r.approval_requirement && `needs: ${s(r.approval_requirement)}`).join(" · ");

export type DueView = { asOf: string; windowDays: number; overdue: OpsList; dueSoon: OpsList; later: number };

const obligationRows = (rows: Rec[]): OpsList => ({
  columns: ["Obligation", "Risk", "Due", "Status", "Assigned to"],
  rows: rows.map((o) => ({ id: s(o.obligation_id), status: s(o.status), cells: [s(o.title), s(o.risk_level), day(o.due_date), words(s(o.status)), s(o.assigned_to) || "—"] })),
});

export async function getDueSchedule(identity: Identity, entityId: string, windowDays?: string): Promise<ApiResult<DueView>> {
  const w = windowParam(windowDays);
  const r = await apiGet<Rec>("obligationTracking", "/v1/obligations/due-schedule", { identity, query: { legal_entity_id: entityId, window_days: w ?? undefined } });
  if (!r.ok) return r;
  const d = r.data;
  return { ok: true, data: { asOf: s(d.as_of), windowDays: Number(d.window_days ?? 0), overdue: obligationRows(list(d.overdue)), dueSoon: obligationRows(list(d.due_soon)), later: Number(d.later ?? 0) } };
}

export async function getOverdueCritical(identity: Identity, entityId: string): Promise<ApiResult<OpsList>> {
  const r = await apiGet<Rec>("obligationTracking", "/v1/obligations/overdue-critical", { identity, query: { legal_entity_id: entityId } });
  if (!r.ok) return r;
  return { ok: true, data: obligationRows(list(r.data.obligations)) };
}

export type ContractMap = { contractId: string; total: number; byStatus: [string, number][]; list: OpsList };

export async function getContractObligationMap(identity: Identity, contractId: string): Promise<ApiResult<ContractMap>> {
  const r = await apiGet<Rec>("obligationTracking", `/v1/obligations/by-contract/${enc(contractId)}`, { identity });
  if (!r.ok) return r;
  const d = r.data;
  const rows = list(d.obligations);
  return {
    ok: true,
    data: {
      contractId: s(d.contract_id), total: Number(d.total ?? rows.length),
      byStatus: Object.entries((d.by_status ?? {}) as Record<string, number>).map(([k, n]): [string, number] => [k, Number(n)]),
      list: { columns: ["Obligation", "Risk", "Due", "Status", "Evidence"], rows: rows.map((o) => ({ id: s(o.obligation_id), status: s(o.status), cells: [s(o.title), s(o.risk_level), day(o.due_date), words(s(o.status)), `${s(o.evidence_count)} recorded`] })) },
    },
  };
}
