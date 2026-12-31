import { beforeEach, describe, expect, it, vi } from "vitest";

// Regressions for the console faults the 28 Dec 2026 workflow-svc live test found.

const apiPost = vi.fn();
vi.mock("@/lib/api/client", async (orig) => ({
  ...(await orig<typeof import("@/lib/api/client")>()),
  apiPost: (...args: unknown[]) => apiPost(...args),
}));

import { definitionNext, runLifecycleCommand } from "@/lib/api/workflow";
import { transitionText } from "@/components/admin/workflow/console/drawer";
import type { Directory } from "@/components/admin/workflow/console/data";

const identity = { principalId: "p-admin", tenantId: "t-1", legalEntityId: "e-1" };
const dir: Directory = {
  name: (id) => ({ "p-admin": "Admin", "p-legal": "Legal Counsel", "p-cfo": "CFO" })[id ?? ""] ?? String(id),
  entity: () => "Zoiko UK",
  definition: () => undefined,
};

describe("runLifecycleCommand", () => {
  beforeEach(() => {
    apiPost.mockReset();
    apiPost.mockResolvedValue({ ok: true, data: {} });
  });

  it("sends X-Expected-Version with If-Match on invalidate (400 missing_expected_version before)", async () => {
    await runLifecycleCommand({ identity, workflowInstanceId: "w-1", command: "invalidate", reasonCode: "RETURN:DATA_CORRECTION_REQUIRED", rowVersion: 7, idempotencyKey: "k" });
    const options = apiPost.mock.calls[0][3];
    expect(options.ifMatch).toBe('"v7"');
    expect(options.expectedVersion).toBe("7");
  });

  it("leaves X-Expected-Version off the other commands", async () => {
    await runLifecycleCommand({ identity, workflowInstanceId: "w-1", command: "cancel", rowVersion: 3, idempotencyKey: "k" });
    expect(apiPost.mock.calls[0][3].expectedVersion).toBeUndefined();
  });
});

describe("definitionNext", () => {
  it("offers approve before a checker has approved, publish after", () => {
    expect(definitionNext("APPROVAL_PENDING", null)).toEqual(["approve", "reject"]);
    expect(definitionNext("APPROVAL_PENDING", "p-legal")).toEqual(["publish", "reject"]);
    expect(definitionNext("VALIDATED")).toEqual(["submit-approval"]);
    expect(definitionNext("RETIRED")).toEqual([]);
  });
});

describe("transitionText", () => {
  const base = { workflow_transition_id: "t", workflow_instance_id: "w", acted_at: "2026-12-28T06:56:05Z" };

  it("reads a re-escalation of an escalated stage as an escalation, not an approval", () => {
    const t = { ...base, from_state: "ESCALATED", to_state: "ESCALATED", stage_order: 1, acted_by: "p-legal",
      rationale: "escalated to p-admin by p-legal: code=ESCALATE:APPROVER_UNAVAILABLE" };
    expect(transitionText(t as never, dir)).toBe("Escalated to Admin by Legal Counsel");
  });

  it("still reads a quorum vote on an escalated stage as a vote", () => {
    const t = { ...base, from_state: "ESCALATED", to_state: "ESCALATED", stage_order: 1, acted_by: "p-legal",
      rationale: "quorum vote APPROVE by p-legal: 1/2 approvals (1 of 2 eligible voted)" };
    expect(transitionText(t as never, dir)).toBe("Legal Counsel approved stage 1");
  });
});
