import { describe, expect, it } from "vitest";
import type { WorkforceHandoff } from "@/lib/api/workforce";
import type { RegisterRow } from "@/lib/hr-console";
import {
  canOfferHandoff,
  describeHandoff,
  handoffChecklistItem,
  nextHandoffStep,
  reasonText,
} from "@/lib/hr-handoff";

function row(over: Partial<RegisterRow> = {}): RegisterRow {
  return {
    id: "a1",
    ref: "HR-ON-1",
    category: "onboarding",
    title: "Onboarding",
    employeeId: "e1",
    employeeName: "A. Person",
    entityId: "E1",
    owner: "HR",
    dueAt: "",
    dueBasis: "",
    state: "COMPLETED",
    overdue: false,
    workTab: "directory",
    detail: [],
    checklist: [],
    sourceService: "employee-master-svc",
    sourceRef: "e1",
    privacy: "INTERNAL",
    registered: {
      actionId: "a1",
      version: 5,
      evidenceRefs: [],
      redacted: false,
    },
    ...over,
  } as RegisterRow;
}

function handoff(over: Partial<WorkforceHandoff> = {}): WorkforceHandoff {
  return {
    handoff_id: "h1",
    legal_entity_id: "E1",
    action_id: "a1",
    action_type: "ONBOARDING",
    destination: "PAYROLL",
    source_event_id: "r1",
    action_version: 5,
    handoff_state: "PENDING",
    attempts: 1,
    requested_by: "ann",
    privacy_class: "INTERNAL",
    row_version: 1,
    created_at: "2026-12-05T10:00:00Z",
    updated_at: "2026-12-05T10:00:00Z",
    ...over,
  };
}

describe("canOfferHandoff", () => {
  it("offers it for a completed, registered onboarding or leave action", () => {
    expect(canOfferHandoff(row())).toBe(true);
    expect(canOfferHandoff(row({ category: "leave" }))).toBe(true);
  });
  it("does not offer it before HR has decided", () => {
    for (const state of [
      "OPEN",
      "IN_PROGRESS",
      "WAITING_REVIEW",
      "BLOCKED",
      "CANCELLED",
    ] as const)
      expect(canOfferHandoff(row({ state }))).toBe(false);
  });
  it("does not offer it for types that are not handed off", () => {
    expect(canOfferHandoff(row({ category: "case" }))).toBe(false);
    expect(canOfferHandoff(row({ category: "eligibility" }))).toBe(false);
  });
  it("does not offer it when the action names no employee", () => {
    expect(canOfferHandoff(row({ employeeId: "" }))).toBe(false);
  });
  it("does not offer it for an unregistered row or one whose employee link is withheld", () => {
    expect(canOfferHandoff(row({ registered: undefined }))).toBe(false);
    expect(
      canOfferHandoff(
        row({
          registered: {
            actionId: "a1",
            version: 5,
            evidenceRefs: [],
            redacted: true,
          },
        }),
      ),
    ).toBe(false);
  });
});

describe("describeHandoff keeps HR completion and Payroll acknowledgement apart", () => {
  it("says nothing has reached Payroll when there is no handoff", () => {
    const v = describeHandoff(null);
    expect(v.label).toBe("Not handed off");
    expect(v.detail).toMatch(/nothing in Payroll has changed/i);
  });
  it("is not complete while pending, and says so", () => {
    const v = describeHandoff(handoff());
    expect(v.tone).toBe("warning");
    expect(v.detail).toMatch(/not complete until Payroll answers/i);
  });
  it("shows the attempt number on a retry", () => {
    expect(describeHandoff(handoff({ attempts: 3 })).detail).toMatch(
      /attempt 3/,
    );
  });
  it("is a success only once Payroll acknowledged", () => {
    const v = describeHandoff(handoff({ handoff_state: "ACKNOWLEDGED" }));
    expect(v.tone).toBe("success");
    expect(v.label).toMatch(/acknowledged by payroll/i);
  });
  it("shows a rejection on its own and says the HR action is unaffected", () => {
    const v = describeHandoff(
      handoff({ handoff_state: "REJECTED", reason_code: "WORKER_NOT_FOUND" }),
    );
    expect(v.tone).toBe("danger");
    expect(v.detail).toMatch(/does not know this worker/i);
    expect(v.detail).toMatch(/HR action is still completed/i);
  });
});

describe("reasonText", () => {
  it("turns a known code into words and an unknown code into readable text, never blank", () => {
    expect(reasonText("WORKER_CONTEXT_INVALID")).toMatch(/cannot pay/i);
    expect(reasonText("SOME_NEW_CODE")).toBe("some new code");
    expect(reasonText(undefined)).toBe("no reason given");
  });
});

describe("nextHandoffStep", () => {
  it("requests when there is none, retries only a rejection, and otherwise offers nothing", () => {
    expect(nextHandoffStep(null)).toBe("request");
    expect(
      nextHandoffStep(handoff({ handoff_state: "REJECTED", reason_code: "X" })),
    ).toBe("retry");
    expect(nextHandoffStep(handoff({ handoff_state: "PENDING" }))).toBe("none");
    expect(nextHandoffStep(handoff({ handoff_state: "ACKNOWLEDGED" }))).toBe(
      "none",
    );
  });
});

describe("handoffChecklistItem", () => {
  it("says not read until the handoff has been read", () => {
    expect(handoffChecklistItem(row(), undefined).status).toBe("not_read");
  });
  it("is not applicable before HR completes the action", () => {
    const i = handoffChecklistItem(row({ state: "IN_PROGRESS" }), null);
    expect(i.status).toBe("not_read");
    expect(i.text).toMatch(/completes/);
  });
  it("never shows a missing or pending handoff as clear", () => {
    expect(handoffChecklistItem(row(), null).status).toBe("attention");
    expect(handoffChecklistItem(row(), handoff()).status).toBe("attention");
    expect(
      handoffChecklistItem(row(), handoff({ handoff_state: "REJECTED" }))
        .status,
    ).toBe("attention");
  });
  it("is clear only once Payroll acknowledged", () => {
    const i = handoffChecklistItem(
      row(),
      handoff({ handoff_state: "ACKNOWLEDGED" }),
    );
    expect(i.status).toBe("clear");
    expect(i.text).toBe("Acknowledged by Payroll");
  });
  it("leaves an unregistered row as not read", () => {
    expect(
      handoffChecklistItem(row({ registered: undefined }), undefined).status,
    ).toBe("not_read");
  });
});
