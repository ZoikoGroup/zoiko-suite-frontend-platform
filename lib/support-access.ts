// Self-service support access (11 Dec 2026), the console's pure rules.
//
// A person asks for help for themselves (identity-context-svc
// POST /v1/me/support-requests), picks a support agent as the helper, any
// administrator other than the two of them approves, and either of them can end
// it. While it is live the helper may READ that person's identity records under
// their own name (authorization-svc support session), and refresh the context
// cache; nothing else.

export type SupportView = {
  support_context_id: string;
  support_principal_id: string;
  subject_principal_id?: string | null;
  requested_by_principal_id?: string;
  /** Empty while a self-service request waits for any eligible approver. */
  approver_principal_id: string;
  approval_status?: string;
  expires_at: string;
  revoked_at?: string | null;
  revocation_reason?: string | null;
};

export type SupportStatus = {
  key: "PENDING_APPROVAL" | "ACTIVE" | "EXPIRED" | "ENDED";
  label: string;
  tone: "warning" | "success" | "neutral";
};

export function supportStatus(s: SupportView, now: number): SupportStatus {
  if (s.revoked_at) return { key: "ENDED", label: "Ended", tone: "neutral" };
  if (s.approval_status === "PENDING_APPROVAL") return { key: "PENDING_APPROVAL", label: "Awaiting approval", tone: "warning" };
  return Date.parse(s.expires_at) > now ? { key: "ACTIVE", label: "Active", tone: "success" } : { key: "EXPIRED", label: "Expired", tone: "neutral" };
}

/** Who ended it, said from the viewer's side; "" while it has not ended. */
export function endedBy(s: SupportView, me: string): string {
  const reason = s.revocation_reason ?? "";
  if (!reason) return "";
  if (reason === "ENDED_BY_SUBJECT") return s.subject_principal_id === me ? "Ended by you" : "Ended by the person you were helping";
  if (reason === "ENDED_BY_HELPER") return s.support_principal_id === me ? "Ended by you" : "Ended by your helper";
  return "Ended by an administrator";
}

/**
 * Whether `me` is offered Approve. The service decides (it also checks the
 * approve permission); the console only keeps the button from people it would
 * refuse: the person who asked, the helper, and anyone but the named approver.
 */
export function canApproveSupport(s: SupportView, me: string): boolean {
  if (s.revoked_at || s.approval_status !== "PENDING_APPROVAL") return false;
  if (me === s.requested_by_principal_id || me === s.support_principal_id) return false;
  return !s.approver_principal_id || s.approver_principal_id === me;
}

/** How long the helper may look, once approved. The service's maximum is 4 hours. */
export const SUPPORT_DURATIONS = [
  ["1800", "30 minutes"],
  ["3600", "1 hour"],
  ["7200", "2 hours"],
  ["14400", "4 hours"],
] as const;

/** The reasons a person asking for help has (identity-context-svc reason codes). */
export const SUPPORT_REASONS = [
  ["CUSTOMER_TICKET", "I need help with my account"],
  ["DATA_CORRECTION", "Something about me is wrong"],
] as const;
