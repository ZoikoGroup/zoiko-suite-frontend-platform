/**
 * One result shape for every action in the Authorization area.
 *
 *   done     — the change was made, or the check answered
 *   pending  — accepted but not yet in force (maker-checker: awaiting a second person)
 *   refused  — the service decided no (a permission, an SoD rule, a checker
 *              rule) — the control working, shown amber, not as a fault
 *   error    — nothing was decided (unreachable, store down, malformed)
 *   step_up  — needs a fresh second-factor check; the dialog asks for a code
 *              and retries the same request
 *   signin   — the verified session ended; sign in again
 *
 * Results are key/value `details` and, for lists, a small `table` — never raw
 * JSON (docs/UI_DESIGN_STANDARDS.md §7).
 */
export type AuthzResult = {
  status: "idle" | "done" | "pending" | "refused" | "error" | "step_up" | "signin";
  message: string;
  details?: { label: string; value: string }[];
  table?: { headers: string[]; rows: string[][] };
};

export const IDLE: AuthzResult = { status: "idle", message: "" };

/**
 * Reason codes offered on every privileged or destructive command. The
 * service requires one (AUTHZ_COMMAND_CONTRACT=enforce) and records it with
 * the change; which list a button offers depends on what it does.
 */
export const REASONS = {
  end: [
    ["ACCESS_NO_LONGER_REQUIRED", "Access no longer needed"],
    ["ROLE_CHANGE", "Change of role"],
    ["LEAVER", "Person is leaving"],
    ["SECURITY_CONCERN", "Security concern"],
    ["REVIEW_OUTCOME", "Access review outcome"],
    ["ERROR_CORRECTION", "Correcting a mistake"],
    ["OTHER", "Other (explain in the note)"],
  ],
  suspend: [
    ["SECURITY_CONCERN", "Security concern"],
    ["INVESTIGATION", "Under investigation"],
    ["LEAVE_OF_ABSENCE", "Leave of absence"],
    ["REVIEW_OUTCOME", "Access review outcome"],
    ["OTHER", "Other (explain in the note)"],
  ],
  restore: [
    ["ACCESS_REINSTATED", "Access reinstated"],
    ["ERROR_CORRECTION", "Correcting a mistake"],
    ["POLICY_CHANGE", "Policy change"],
    ["OTHER", "Other (explain in the note)"],
  ],
  approve: [
    ["MEETS_POLICY", "Meets policy"],
    ["BUSINESS_NEED_CONFIRMED", "Business need confirmed"],
    ["INCIDENT_CONFIRMED", "Incident confirmed"],
    ["OTHER", "Other (explain in the note)"],
  ],
  reject: [
    ["NOT_JUSTIFIED", "Not justified"],
    ["EXCESSIVE_ACCESS", "More access than needed"],
    ["SOD_RISK", "Separation-of-duties risk"],
    ["OTHER", "Other (explain in the note)"],
  ],
  change: [
    ["POLICY_CHANGE", "Policy change"],
    ["NEW_CONTROL", "New control required"],
    ["INCIDENT_RESPONSE", "Incident response"],
    ["ERROR_CORRECTION", "Correcting a mistake"],
    ["OTHER", "Other (explain in the note)"],
  ],
  // Ending one identity session. identity-context-svc records only these
  // codes (session_contexts.invalidation_reason) and keeps no note, so the
  // dialog offers no note either. LOGOUT is the person's own sign-out and
  // DELEGATION_REVOKED is raised by the service, so neither is offered here.
  session_end: [
    ["ADMIN_REVOKE", "Ended by an administrator"],
    ["RISK_ESCALATION", "Risk or security concern"],
  ],
  // Lifting a password lock (11 Dec 2026). Confirm it is really them first:
  // whoever typed the wrong passwords may not be the account's owner.
  unlock: [
    ["IDENTITY_CONFIRMED", "Confirmed it is them (helpdesk check)"],
    ["MISTYPED_PASSWORD", "They mistyped their password"],
    ["ERROR_CORRECTION", "Correcting a mistake"],
    ["OTHER", "Other (explain in the note)"],
  ],
} as const;

export type ReasonSet = keyof typeof REASONS;
