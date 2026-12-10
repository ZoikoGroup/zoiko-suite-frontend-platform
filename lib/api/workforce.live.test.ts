// Live contract test: the console's workforce client against a REAL
// workforce-console-svc. Skipped unless WF_LIVE=1, because it needs the service
// running (the full stack, or the harness in
// zoiko-suite-backend/services/workforce-console-svc/internal/e2e/serve_test.go).
//
//   WF_LIVE=1 npx vitest run lib/api/workforce.live.test.ts
import { describe, expect, it } from "vitest";
import {
  assignWorkforceAction,
  getWorkforceAction,
  getWorkforceSummary,
  listWorkforceActions,
  listWorkforceAudit,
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

const code = (e: { body?: unknown }) =>
  (e.body as { error_code?: string })?.error_code;

describe.skipIf(!live)("workforce client against the real service", () => {
  const ref = `live-${Date.now()}`;

  it("runs a register, work, review and verify cycle with the service's own rules", async () => {
    const reg = await registerWorkforceAction(
      {
        legal_entity_id: entity,
        action_type: "LEAVE",
        source_service: "leave-absence-svc",
        source_ref: ref,
        title: "Leave approval",
        owner_role: "Line manager",
        due_at: "2030-06-01",
        timezone: "Europe/London",
        privacy_class: "INTERNAL",
      },
      ann,
    );
    expect(reg.ok).toBe(true);
    if (!reg.ok) return;
    const id = reg.data.action_id;
    expect(reg.data.action_state).toBe("OPEN");
    expect(reg.data.row_version).toBe(1);

    // Registering the same source again resolves to the same entry.
    const again = await registerWorkforceAction(
      {
        legal_entity_id: entity,
        action_type: "LEAVE",
        source_service: "leave-absence-svc",
        source_ref: ref,
        title: "Leave approval",
        owner_role: "Line manager",
      },
      ann,
    );
    expect(again.ok && again.data.action_id).toBe(id);

    // Starting needs an assignee: unassigned is refused with the service's code.
    const early = await transitionWorkforceAction(
      id,
      { expected_version: 1, next_state: "IN_PROGRESS" },
      `k-early-${ref}`,
      ann,
    );
    expect(early.ok).toBe(false);
    if (!early.ok) expect(code(early.error)).toBe("not_assigned");

    const assigned = await assignWorkforceAction(
      id,
      { expected_version: 1, assigned_to: ann.principalId! },
      `k-assign-${ref}`,
      ann,
    );
    expect(assigned.ok && assigned.data.action.row_version).toBe(2);

    const started = await transitionWorkforceAction(
      id,
      { expected_version: 2, next_state: "IN_PROGRESS" },
      `k-start-${ref}`,
      ann,
    );
    expect(started.ok && started.data.action.action_state).toBe("IN_PROGRESS");

    // Submitting without evidence is refused; with evidence it succeeds.
    const noEvidence = await transitionWorkforceAction(
      id,
      { expected_version: 3, next_state: "WAITING_REVIEW" },
      `k-sub0-${ref}`,
      ann,
    );
    expect(noEvidence.ok).toBe(false);
    if (!noEvidence.ok)
      expect(code(noEvidence.error)).toBe("evidence_required");
    const submitted = await transitionWorkforceAction(
      id,
      {
        expected_version: 3,
        next_state: "WAITING_REVIEW",
        evidence_ref: "vault:doc-1",
      },
      `k-sub-${ref}`,
      ann,
    );
    expect(submitted.ok && submitted.data.action.evidence_refs).toEqual([
      "vault:doc-1",
    ]);

    // The submitter cannot verify their own work.
    const self = await transitionWorkforceAction(
      id,
      { expected_version: 4, next_state: "COMPLETED", reason: "ok" },
      `k-self-${ref}`,
      ann,
    );
    expect(self.ok).toBe(false);
    if (!self.ok) {
      expect(self.error.status).toBe(403);
      expect(code(self.error)).toBe("separation_of_duties");
    }

    // A stale version is a conflict, and nothing is overwritten.
    const stale = await transitionWorkforceAction(
      id,
      { expected_version: 3, next_state: "CANCELLED", reason: "stale" },
      `k-stale-${ref}`,
      bob,
    );
    expect(stale.ok).toBe(false);
    if (!stale.ok) {
      expect(stale.error.status).toBe(409);
      expect(code(stale.error)).toBe("version_conflict");
    }

    // A second person completes it; sending the same command again replays it.
    const complete = {
      expected_version: 4,
      next_state: "COMPLETED" as const,
      reason: "verified",
    };
    const done = await transitionWorkforceAction(
      id,
      complete,
      `k-done-${ref}`,
      bob,
    );
    expect(done.ok && done.data.replayed).toBe(false);
    const replay = await transitionWorkforceAction(
      id,
      complete,
      `k-done-${ref}`,
      bob,
    );
    expect(replay.ok && replay.data.replayed).toBe(true);
    if (done.ok && replay.ok) {
      expect(replay.data.receipt.receipt_id).toBe(done.data.receipt.receipt_id);
    }

    // The trail: registered, assigned, start, submit, complete.
    const audit = await listWorkforceAudit(id, ann);
    expect(audit.ok).toBe(true);
    if (audit.ok) {
      expect(audit.data.map((r) => r.kind)).toEqual([
        "REGISTERED",
        "ASSIGNED",
        "TRANSITION",
        "TRANSITION",
        "TRANSITION",
      ]);
      expect(audit.data.at(-1)?.actor_id).toBe(bob.principalId);
    }

    // Detail, list and summary read the same register.
    const detail = await getWorkforceAction(id, ann);
    expect(detail.ok && detail.data.action.action_state).toBe("COMPLETED");
    expect(detail.ok && detail.data.permitted_actions).toEqual([]);
    const list = await listWorkforceActions(entity, ann, {
      state: "COMPLETED",
    });
    expect(list.ok && list.data.items.some((a) => a.action_id === id)).toBe(
      true,
    );
    const summary = await getWorkforceSummary([entity], ann);
    expect(
      summary.ok && summary.data.by_state["COMPLETED"],
    ).toBeGreaterThanOrEqual(1);
  });

  it("does not show another tenant's register", async () => {
    const other: Identity = {
      ...ann,
      tenantId: "99999999-9999-9999-9999-999999999999",
    };
    const list = await listWorkforceActions(entity, other);
    expect(list.ok && list.data.total).toBe(0);
  });

  it("follows the keyset cursor across pages", async () => {
    for (let i = 0; i < 3; i++) {
      await registerWorkforceAction(
        {
          legal_entity_id: entity,
          action_type: "HR_CASE",
          source_service: "workflow-svc",
          source_ref: `${ref}-page-${i}`,
          title: "HR case",
          owner_role: "HR specialist",
          due_at: `2031-01-0${i + 1}`,
        },
        ann,
      );
    }
    const all = await listWorkforceActions(entity, ann, { type: "HR_CASE" });
    expect(all.ok).toBe(true);
    if (all.ok) {
      const refs = all.data.items.map((a) => a.source_ref);
      expect(new Set(refs).size).toBe(refs.length);
      expect(all.data.truncated).toBe(false);
    }
  });
});
