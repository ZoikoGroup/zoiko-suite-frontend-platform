// A board or shareholder resolution in detail (LEG-04, board-resolutions-svc): its lifecycle state, the derived
// effective state, the frozen text digest, and the evidence package from GET /v1/resolutions/{id}/evidence.
//
// The service states what it did and did not verify (voter population UNVERIFIED, conflict rules NOT_EVALUATED, the
// minutes and execution documents NOT_CHECKED against the vault). Those markers are shown as the service sent them,
// never softened, and a value the service did not send is shown as not recorded, never filled in.

import { apiGet, type ApiResult, type Identity } from "./client";
import { versionOf } from "@/lib/versioned-commands";
import { explainRegisterError } from "./legal-registers";
import type { OpsDetail, OpsItem, OpsSection } from "./legal-ops";

type Rec = Record<string, unknown>;
const s = (v: unknown): string => (typeof v === "string" ? v : v == null ? "" : String(v));
// A false or empty part is left out, so `condition && "text"` never prints the word false.
const join = (...p: unknown[]): string[] => p.filter((x) => x !== false && x !== true).map(s).filter(Boolean);
const day = (v: unknown): string => s(v).slice(0, 10);
const arr = (v: unknown): Rec[] => (Array.isArray(v) ? (v as Rec[]) : []);
const rec = (v: unknown): Rec => (v && typeof v === "object" ? (v as Rec) : {});

/** The derived effective state, in words. It is read from the clock by the service, not stored. */
export function effectiveText(state: unknown): string {
  switch (s(state)) {
    case "EFFECTIVE": return "In force";
    case "PENDING_EFFECTIVE_DATE": return "Executed, not yet in force (effective date not reached)";
    case "EXPIRED": return "Executed, no longer in force (effective period ended)";
    case "NOT_EXECUTED": return "Not executed";
    case "": return "Not stated";
    default: return s(state);
  }
}

/** The text digest check as the service computed it. MISMATCH is stated as a warning; nothing is inferred when it is absent. */
export function digestText(check: unknown, digest: unknown): string {
  const d = s(digest) ? `${s(digest).slice(0, 16)}…` : "none recorded";
  switch (s(check)) {
    case "MATCHES": return `Matches the frozen digest (${d})`;
    case "MISMATCH": return `MISMATCH: the stored text no longer matches its frozen digest (${d}). Closing and execution are refused.`;
    case "": return `Not stated (${d})`;
    default: return `${s(check)} (${d})`;
  }
}

/** One marker, verbatim, with the field it qualifies. */
export const markerLine = (label: string, marker: unknown): string => `${label}: ${s(marker) || "NOT_STATED"}`;



const textVersionItem = (t: Rec): OpsItem => ({
  id: `v${s(t.version)}`,
  title: `Version ${s(t.version)}`,
  lines: join(`digest ${s(t.content_digest).slice(0, 16)}…`, `${day(t.changed_at)} by ${s(t.changed_by)}`, t.reason && `reason: ${s(t.reason)}`, Number(t.votes_invalidated) > 0 && `${s(t.votes_invalidated)} vote(s) voided`),
});

const conflictItem = (c: Rec): OpsItem => ({
  id: s(c.conflict_id),
  title: s(c.voter_principal_id),
  lines: join(s(c.nature) || "No nature stated", `declared ${day(c.declared_at)} by ${s(c.declared_by)}`),
});

const invalidationItem = (v: Rec, i: number): OpsItem => ({
  id: `${s(v.voter_principal_id)}-${i}`,
  title: s(v.voter_principal_id),
  status: s(v.vote),
  lines: join(`cast ${day(v.cast_at)} on text version ${s(v.text_version)}`, `voided ${day(v.invalidated_at)} by ${s(v.invalidated_by)}`, v.reason && `reason: ${s(v.reason)}`),
});

/** Facts from the lifecycle block. A date or reference the service did not send is shown as a dash, not guessed. */
export function lifecycleFacts(r: Rec, verification: Rec): [string, string][] {
  const l = rec(r.lifecycle);
  return [
    ["Method", l.mode === "WRITTEN_CONSENT" ? "Written consent" : l.mode === "MEETING" ? "Meeting vote" : s(l.mode) || "Not stated"],
    ["In force", effectiveText(l.effective_state)],
    ["Effective", `${day(r.effective_from)}${r.effective_to ? ` to ${day(r.effective_to)}` : ""}`],
    ["Text version", s(l.text_version) || "—"],
    ["Text digest", digestText(verification.text_digest, l.content_digest)],
    ["Roster as of", `${day(l.roster_as_of) || "—"}${l.roster_verification ? ` (${s(l.roster_verification)})` : ""}`],
    ["Quorum met", l.quorum_met_at ? day(l.quorum_met_at) : "Not recorded"],
    ["Minutes", l.minutes_approved_at ? `approved ${day(l.minutes_approved_at)} by ${s(l.minutes_approved_by)}, document ${s(l.minutes_vault_id)}` : "Not approved"],
    ["Executed", l.executed_at ? `${day(l.executed_at)} by ${s(l.executed_by)}, document ${s(l.execution_vault_id)}${l.execution_reference ? `, ref ${s(l.execution_reference)}` : ""}` : "Not executed"],
    ["Archived", l.archived_at ? `${day(l.archived_at)} by ${s(l.archived_by)}${l.archive_reason ? `: ${s(l.archive_reason)}` : ""}` : "—"],
    ["Superseded by", s(r.superseded_by) || "—"],
  ];
}

/** The verification block, line by line, as the service stated it. */
export function verificationItems(verification: Rec): OpsItem[] {
  return [
    ["Voter population", verification.voter_population, "Asserted by the caller when voting was opened; not read from the share or officer register."],
    ["Conflict rules", verification.conflict_rules, "Recusal rules are not held by this service; declarations are recorded, not judged."],
    ["Minutes document", verification.minutes_document, "The document-vault id is carried as given."],
    ["Execution document", verification.execution_document, "The document-vault id is carried as given."],
    ["Text digest", verification.text_digest, "Computed from the stored text."],
  ].map(([label, marker, note]) => ({ id: s(label), title: markerLine(s(label), marker), lines: [s(note)] }));
}

/** Build the drawer for one resolution from the head record and the evidence package. */
export function buildResolutionDetail(id: string, r: Rec, evidence: ApiResult<Rec>): OpsDetail {
  const ev = evidence.ok ? evidence.data : null;
  const verification = rec(ev?.verification);
  const unread = (label: string): OpsSection => ({ label, items: [], error: evidence.ok ? undefined : explainRegisterError(evidence.error.message) });
  const q = ev ? rec(ev.quorum) : null;
  const facts = lifecycleFacts(r, verification);
  facts.unshift(["Category", s(r.category)], ["Meeting", s(r.meeting_id) || "—"],
    ["Votes for / against / abstain", `${s(r.votes_for)} / ${s(r.votes_against)} / ${s(r.abstentions)}`]);
  if (q && s(q.roster_size) !== "") facts.push(["Quorum", `${s(q.votes_cast)} of ${s(q.quorum_threshold)} needed, roster of ${s(q.roster_size)}, ${q.quorum_met ? "met" : "not met"}${q.roster_basis ? ` (roster basis: ${s(q.roster_basis)})` : ""}`]);
  const sections: OpsSection[] = [{ label: "Text", items: [{ id: "content", title: s(r.content) || "No text recorded", lines: [] }] }];
  if (!ev) {
    sections.push(unread("Evidence package"));
  } else {
    sections.push(
      { label: "Verification (what the service did and did not check)", items: verificationItems(verification) },
      { label: "Text history", items: arr(ev.text_versions).map(textVersionItem) },
      { label: "Voter population (frozen)", items: arr(ev.voter_population).map((v) => ({ id: s(v.voter_principal_id), title: s(v.voter_principal_id), lines: join(`frozen ${day(v.frozen_at)}`) })) },
      { label: "Votes and consents", items: arr(ev.votes).map((v) => ({ id: s(v.voter_principal_id), title: s(v.voter_principal_id), status: s(v.vote), lines: join(`cast ${day(v.cast_at)} by ${s(v.cast_by)}`, v.conflict_declared === true && "conflict declared") })) },
      { label: "Conflicts declared", items: arr(ev.conflicts).map(conflictItem) },
      { label: "Votes voided by a text change", items: arr(ev.vote_invalidations).map(invalidationItem) },
    );
    if (ev.authorization_evidence_only === true) {
      sections.push({ label: "What this resolution authorizes", items: [{ id: "auth", title: "Authorization evidence only", lines: ["A passed or executed resolution authorizes a target action. It does not perform it: the owning domain does."] }] });
    }
  }
  return { kind: "resolution", rowVersion: versionOf(r), id, title: `${s(r.resolution_number)} ${s(r.title)}`.trim(), status: s(r.status), facts, sections };
}

export async function resolutionDetail(identity: Identity, id: string): Promise<ApiResult<OpsDetail>> {
  const e = encodeURIComponent(id);
  const head = await apiGet<Rec>("boardResolutions", `/v1/resolutions/${e}`, { identity });
  if (!head.ok) return head;
  const evidence = await apiGet<Rec>("boardResolutions", `/v1/resolutions/${e}/evidence`, { identity });
  return { ok: true, data: buildResolutionDetail(id, head.data, evidence) };
}

