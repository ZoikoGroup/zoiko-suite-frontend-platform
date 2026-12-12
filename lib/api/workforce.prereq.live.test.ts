// Live test: the mandatory "identity and eligibility" onboarding prerequisite
// (spec AT-10, owner decision D04) against the REAL stack: workforce-console-svc,
// the real workforce-compliance-svc and a real employee. Skipped unless
// WF_LIVE=1. It plants and resolves a compliance alert directly in the local
// workforce_compliance database through `docker exec`, so it needs Docker and the
// compose stack; it is for a developer machine, not CI.
//
//   WF_LIVE=1 npx vitest run lib/api/workforce.prereq.live.test.ts
import { execFileSync } from "node:child_process";
import { describe, expect, it } from "vitest";
import {
  assignWorkforceAction,
  registerWorkforceAction,
  transitionWorkforceAction,
} from "@/lib/api/workforce";
import type { Identity } from "@/lib/api/envelope";

const live = process.env.WF_LIVE === "1";
const tenantId = "11111111-1111-1111-1111-111111111111";
const entity = "22222222-2222-2222-2222-222222222222";
const ann: Identity = {
  principalId: "33333333-3333-3333-3333-333333333333",
  tenantId,
  legalEntityId: entity,
};
const bob: Identity = {
  ...ann,
  principalId: "66666666-6666-6666-6666-666666666666",
};
// A real employee in the demo entity (employee-master-svc).
const employee = "f624bf27-d615-4540-9c73-8e47bb9b80d1";

const code = (e: { body?: unknown }) =>
  (e.body as { error_code?: string })?.error_code;

function sql(query: string) {
  execFileSync(
    "docker",
    [
      "exec",
      "zoiko-postgres",
      "psql",
      "-U",
      "postgres",
      "-d",
      "workforce_compliance",
      "-v",
      "ON_ERROR_STOP=1",
      "-c",
      query,
    ],
    { stdio: "pipe" },
  );
}

describe.skipIf(!live)(
  "onboarding prerequisite: identity and eligibility",
  () => {
    const ref = `prereq-${Date.now()}`;
    const alertId = `prereq-alert-${Date.now()}`;

    it("refuses submit and complete while the worker has an open eligibility alert", async () => {
      sql(
        `insert into compliance_alerts (alert_id, tenant_id, legal_entity_id, employee_id, category, severity, message)
       values ('${alertId}', '${tenantId}', '${entity}', '${employee}', 'I9_VERIFICATION_REQUIRED', 'WARNING', '[PREREQ-TEST]')`,
      );
      try {
        const reg = await registerWorkforceAction(
          {
            legal_entity_id: entity,
            action_type: "ONBOARDING",
            source_service: "employee-master-svc",
            source_ref: ref,
            employee_id: employee,
            title: "Onboarding",
            owner_role: "HR specialist",
            due_at: "2030-06-01",
            timezone: "UTC",
            privacy_class: "INTERNAL",
          },
          ann,
        );
        expect(reg.ok).toBe(true);
        if (!reg.ok) return;
        const id = reg.data.action_id;
        const assigned = await assignWorkforceAction(
          id,
          { expected_version: 1, assigned_to: ann.principalId! },
          `k-assign-${ref}`,
          ann,
        );
        expect(assigned.ok).toBe(true);
        const started = await transitionWorkforceAction(
          id,
          { expected_version: 2, next_state: "IN_PROGRESS" },
          `k-start-${ref}`,
          ann,
        );
        expect(started.ok).toBe(true);

        // Open alert: submitting for review is refused, and nothing is recorded.
        const blocked = await transitionWorkforceAction(
          id,
          {
            expected_version: 3,
            next_state: "WAITING_REVIEW",
            evidence_ref: "vault://doc/1",
          },
          `k-submit-blocked-${ref}`,
          ann,
        );
        expect(blocked.ok).toBe(false);
        if (!blocked.ok) {
          expect(blocked.error.status).toBe(422);
          expect(code(blocked.error)).toBe("prerequisites_unmet");
          // The refusal names no alert, category or worker.
          expect(JSON.stringify(blocked.error.body)).not.toMatch(
            /I9|VISA|PREREQ|f624bf27/,
          );
        }

        // Resolved: the same submission now goes through.
        sql(
          `update compliance_alerts set is_resolved = true where alert_id = '${alertId}'`,
        );
        const submitted = await transitionWorkforceAction(
          id,
          {
            expected_version: 3,
            next_state: "WAITING_REVIEW",
            evidence_ref: "vault://doc/1",
          },
          `k-submit-ok-${ref}`,
          ann,
        );
        expect(submitted.ok).toBe(true);
        if (!submitted.ok) return;

        // A new alert raised before verification blocks completion too.
        sql(
          `update compliance_alerts set is_resolved = false where alert_id = '${alertId}'`,
        );
        const refused = await transitionWorkforceAction(
          id,
          { expected_version: 4, next_state: "COMPLETED", reason: "verified" },
          `k-complete-blocked-${ref}`,
          bob,
        );
        expect(refused.ok).toBe(false);
        if (!refused.ok)
          expect(code(refused.error)).toBe("prerequisites_unmet");

        // Resolved again: the independent verifier can now complete it.
        sql(
          `update compliance_alerts set is_resolved = true where alert_id = '${alertId}'`,
        );
        const done = await transitionWorkforceAction(
          id,
          { expected_version: 4, next_state: "COMPLETED", reason: "verified" },
          `k-complete-ok-${ref}`,
          bob,
        );
        expect(done.ok).toBe(true);
      } finally {
        sql(
          `update compliance_alerts set is_resolved = true where alert_id = '${alertId}'`,
        );
      }
    }, 60_000);
  },
);
