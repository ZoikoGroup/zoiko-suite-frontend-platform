// Live handoff test: the whole HR to Payroll journey (spec J06, AT-14) through
// the REAL stack. HR completes an action and hands it off; payroll-run-svc
// consumes the event from Kafka, runs its worker-context check against
// employee-master-svc, and answers over HTTP as its own service identity.
// Skipped unless WF_LIVE=1, and it needs the stack: workforce-console-svc,
// payroll-run-svc, employee-master-svc, authorization-svc and Kafka.
//
//   WF_LIVE=1 npx vitest run lib/api/workforce.handoff.live.test.ts
import { describe, expect, it } from "vitest";
import {
  assignWorkforceAction,
  createWorkforceHandoff,
  getWorkforceAction,
  listWorkforceAudit,
  listWorkforceHandoffAudit,
  listWorkforceHandoffs,
  registerWorkforceAction,
  retryWorkforceHandoff,
  transitionWorkforceAction,
  type WorkforceHandoff,
} from "@/lib/api/workforce";
import { apiPost } from "@/lib/api/client";
import type { Identity } from "@/lib/api/envelope";

const live = process.env.WF_LIVE === "1";
const entity = "22222222-2222-2222-2222-222222222222";
const ann: Identity = {
  principalId: "33333333-3333-3333-3333-333333333333",
  tenantId: "11111111-1111-1111-1111-111111111111",
  legalEntityId: entity,
};
const bob: Identity = {
  ...ann,
  principalId: "66666666-6666-6666-6666-666666666666",
};
// A real payroll worker in the demo tenant, and one Payroll has never heard of.
const knownWorker = "f624bf27-d615-4540-9c73-8e47bb9b80d1";
const unknownWorker = "99999999-aaaa-4aaa-8aaa-999999999999";

const code = (e: { body?: unknown }) =>
  (e.body as { error_code?: string })?.error_code;

/** Register an onboarding action for a worker and take it to COMPLETED. */
async function completedAction(ref: string, employeeId: string) {
  const reg = await registerWorkforceAction(
    {
      legal_entity_id: entity,
      action_type: "ONBOARDING",
      source_service: "employee-master-svc",
      source_ref: ref,
      employee_id: employeeId,
      title: "New hire onboarding",
      owner_role: "HR specialist",
    },
    ann,
  );
  if (!reg.ok) throw new Error(`register: ${JSON.stringify(reg.error)}`);
  const id = reg.data.action_id;
  const run = async (
    p: Promise<{ ok: boolean; error?: unknown }>,
    what: string,
  ) => {
    const r = await p;
    if (!r.ok) throw new Error(`${what}: ${JSON.stringify(r.error)}`);
  };
  await run(
    assignWorkforceAction(
      id,
      { expected_version: 1, assigned_to: ann.principalId! },
      `a-${ref}`,
      ann,
    ),
    "assign",
  );
  await run(
    transitionWorkforceAction(
      id,
      { expected_version: 2, next_state: "IN_PROGRESS" },
      `s-${ref}`,
      ann,
    ),
    "start",
  );
  await run(
    transitionWorkforceAction(
      id,
      {
        expected_version: 3,
        next_state: "WAITING_REVIEW",
        evidence_ref: "vault:doc-1",
      },
      `r-${ref}`,
      ann,
    ),
    "submit",
  );
  await run(
    transitionWorkforceAction(
      id,
      { expected_version: 4, next_state: "COMPLETED", reason: "verified" },
      `c-${ref}`,
      bob,
    ),
    "complete",
  );
  const d = await getWorkforceAction(id, ann);
  if (!d.ok) throw new Error("read back");
  return { id, version: d.data.action.row_version };
}

/** Wait until Payroll has answered (the handoff leaves PENDING). */
async function untilAnswered(actionId: string): Promise<WorkforceHandoff> {
  const deadline = Date.now() + 90_000;
  for (;;) {
    const l = await listWorkforceHandoffs(entity, ann, { actionId });
    if (l.ok && l.data[0] && l.data[0].handoff_state !== "PENDING")
      return l.data[0];
    if (Date.now() > deadline)
      throw new Error(
        `Payroll did not answer within 90s: ${JSON.stringify(l.ok ? l.data : l.error)}`,
      );
    await new Promise((r) => setTimeout(r, 1000));
  }
}

describe.skipIf(!live)("HR to Payroll handoff through the real stack", () => {
  const ref = `ho-${Date.now()}`;

  it("Payroll acknowledges a worker it can pay, as its own service identity", async () => {
    const { id, version } = await completedAction(`${ref}-ok`, knownWorker);

    const created = await createWorkforceHandoff(
      { action_id: id, destination: "PAYROLL", version },
      `ho-${ref}-ok`,
      ann,
    );
    expect(created.ok).toBe(true);
    if (!created.ok) return;
    expect(created.data.handoff.handoff_state).toBe("PENDING");
    const hid = created.data.handoff.handoff_id;

    // HR staff cannot answer their own handoff: the grant is Payroll's alone.
    const forged = await apiPost(
      "workforceConsole",
      `/v1/workforce/handoffs/${hid}/acknowledge`,
      { expected_version: 1, outcome: "ACCEPTED" },
      {
        identity: ann,
        idempotencyKey: `forge-${ref}`,
        purposeContext: "workforce.handoff.test",
      },
    );
    expect(forged.ok).toBe(false);
    if (!forged.ok) expect(forged.error.status).toBe(403);

    // Payroll answers from the event stream.
    const answered = await untilAnswered(id);
    expect(answered.handoff_state).toBe("ACKNOWLEDGED");
    expect(answered.acknowledged_by).toBe("payroll-run-svc");
    expect(answered.ack_ref).toBe("payroll-worker-context-valid");
    expect(answered.reason_code).toBeUndefined();

    // HR completion is a separate fact: the action did not change.
    const after = await getWorkforceAction(id, ann);
    expect(after.ok && after.data.action.action_state).toBe("COMPLETED");
    expect(after.ok && after.data.action.row_version).toBe(version);
    const hrTrail = await listWorkforceAudit(id, ann);
    expect(hrTrail.ok && hrTrail.data.length).toBe(5);

    // The handoff's own trail, and a repeat request resolves to the same one.
    const trail = await listWorkforceHandoffAudit(hid, ann);
    expect(trail.ok && trail.data.map((r) => r.kind)).toEqual([
      "REQUESTED",
      "ACKNOWLEDGED",
    ]);
    if (trail.ok) expect(trail.data[1].actor_id).toBe("payroll-run-svc");
    const again = await createWorkforceHandoff(
      { action_id: id, destination: "PAYROLL", version },
      `ho-${ref}-ok`,
      ann,
    );
    expect(again.ok && again.data.replayed).toBe(true);
    const dupe = await createWorkforceHandoff(
      { action_id: id, destination: "PAYROLL", version },
      `ho-${ref}-ok-2`,
      ann,
    );
    expect(dupe.ok).toBe(false);
    if (!dupe.ok) expect(code(dupe.error)).toBe("handoff_exists");
  }, 120_000);

  it("Payroll rejects a worker it cannot pay, with a fixed reason, and a retry is a new attempt", async () => {
    const { id, version } = await completedAction(`${ref}-bad`, unknownWorker);
    const created = await createWorkforceHandoff(
      { action_id: id, destination: "PAYROLL", version },
      `ho-${ref}-bad`,
      ann,
    );
    expect(created.ok).toBe(true);
    if (!created.ok) return;
    const hid = created.data.handoff.handoff_id;

    const rejected = await untilAnswered(id);
    expect(rejected.handoff_state).toBe("REJECTED");
    expect(rejected.reason_code).toBe("WORKER_NOT_FOUND");
    expect(rejected.acknowledged_by).toBe("payroll-run-svc");
    // The rejection is shown on the handoff; HR completion stands (AT-14).
    const act = await getWorkforceAction(id, ann);
    expect(act.ok && act.data.action.action_state).toBe("COMPLETED");

    // Retry: a new attempt, which Payroll answers again (the cause is unfixed).
    const retried = await retryWorkforceHandoff(
      hid,
      { expected_version: rejected.row_version },
      `retry-${ref}`,
      ann,
    );
    expect(retried.ok).toBe(true);
    if (!retried.ok) return;
    expect(retried.data.handoff.attempts).toBe(2);
    expect(retried.data.handoff.handoff_state).toBe("PENDING");
    const second = await untilAnswered(id);
    expect(second.attempts).toBe(2);
    expect(second.handoff_state).toBe("REJECTED");

    const trail = await listWorkforceHandoffAudit(hid, ann);
    expect(trail.ok && trail.data.map((r) => r.kind)).toEqual([
      "REQUESTED",
      "REJECTED",
      "RETRIED",
      "REJECTED",
    ]);
  }, 180_000);
});
