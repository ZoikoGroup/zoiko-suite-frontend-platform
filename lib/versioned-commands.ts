// Optimistic concurrency for the register console. A drawer remembers the row_version of the record it showed and
// sends it back as expected_version, so a change made by someone else in between is refused (409 version_conflict)
// instead of silently acted on.
//
// Only commands listed here send it: those whose service route, per its openapi.yaml, checks the version of the
// very record the drawer shows. A command on a child item ({sub}) is never listed, so a child is never checked
// against its parent's version. The exceptions are contract_execution_review (the service checks the CONTRACT's
// version there: the evidence is stale if the contract changed) and the share-transaction filing review, acknowledgement and
// resolution (the service checks the TRANSACTION's version, not the filing's), so the drawer's own version is the right one. The evidence-link commands check the LINK's link_version, which the form takes from the
// picked evidence item (subVersioned), not from the drawer.

export const VERSIONED_COMMANDS: ReadonlySet<string> = new Set([
  "bo_cease", "bo_confirm", "caction_update",
  "clause_activate", "clause_approve", "clause_metadata", "clause_new_version", "clause_retire", "clause_submit_review", "clause_update",
  "contract_approve", "contract_execution_evidence_submit", "contract_execution_review", "contract_archive", "contract_invalidate_approval", "contract_novate",
  "crecord_ack", "crecord_approve", "crecord_archive", "crecord_effective", "crecord_file", "crecord_supersede", "crecord_withdraw",
  "deviation_approve", "deviation_reject", "deviation_retire",
  "envelope_integrity_check", "envelope_refresh", "envelope_resolve_unknown", "envelope_send", "envelope_void", "participant_add",
  "ip_abandon", "ip_assign", "ip_cancel", "ip_priority_set", "ip_record_expiry", "ip_register", "ip_review_record",
  "matter_accept_intake", "matter_archive", "matter_close", "matter_decline_intake", "matter_pause", "matter_privilege", "matter_reopen", "matter_resume", "matter_settlement", "matter_unarchive",
  "meeting_adjourn", "meeting_cancel", "meeting_complete", "meeting_resume", "meeting_start",
  "obligation_dispute_raise", "obligation_evidence", "obligation_schedule", "obligation_update",
  "opportunity_close", "opportunity_stage",
  "relationship_activate", "relationship_close", "relationship_confirm_link", "relationship_dormant", "relationship_merge",
  "officer_appoint", "officer_approve", "officer_remove", "officer_resign",
  "permit_issue", "permit_record_expiry", "permit_reinstate", "permit_renew", "permit_renewal_app", "permit_revoke", "permit_submit", "permit_surrender", "permit_suspend", "permit_withdraw",
  "resolution_amend_text", "resolution_approve_minutes", "resolution_archive", "resolution_close_voting", "resolution_execute", "resolution_open_voting", "resolution_propose", "resolution_restart_voting", "resolution_external_adoption_record", "resolution_external_adoption_verify", "resolution_supersede",
  "voting_policy_approve", "voting_policy_retire", "identity_binding_verify", "identity_binding_revoke",
  "execution_policy_approve", "execution_policy_retire", "ip_review_policy_approve", "ip_review_policy_retire",
  "share_txn_approve", "share_txn_effect", "share_txn_register", "share_txn_reverse",
  "evidence_link_restrict", "permit_deadline_evaluate", "evidence_link_supersede", "evidence_link_supersession_approve", "share_txn_evidence_attach", "share_txn_filing_ack", "share_txn_filing_resolve", "share_txn_filing_review", "share_txn_filing_submit",
  "template_approve", "template_archive", "template_update",
]);

/** The row_version of a record as a service returned it, or undefined when it states none. */
export function versionOf(record: unknown): number | undefined {
  const r = (record ?? {}) as { row_version?: unknown; record?: { row_version?: unknown } };
  const v = r.row_version ?? r.record?.row_version;
  return typeof v === "number" && Number.isInteger(v) && v >= 1 ? v : undefined;
}

/** Adds expected_version to a command body when the command supports it and the form carried a usable version. */
export function withExpectedVersion(key: string, body: Record<string, unknown>, raw: string): Record<string, unknown> {
  const v = Number(raw);
  return VERSIONED_COMMANDS.has(key) && Number.isInteger(v) && v >= 1 ? { ...body, expected_version: v } : body;
}

export const VERSION_CONFLICT_MESSAGE = "This record was changed after you opened it, so nothing was done. Reload the record, check what changed, and try again.";

export const isVersionConflict = (status: number, message: string): boolean => status === 409 && /\bversion_conflict\b/.test(message);
