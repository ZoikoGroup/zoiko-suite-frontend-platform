import { describe, expect, it } from "vitest";
import {
  canPreviewLeave,
  previewLeave,
  type LeaveBalanceFacts,
  type LeaveRequestFacts,
} from "@/lib/hr-leave-preview";

const req = (over: Partial<LeaveRequestFacts> = {}): LeaveRequestFacts => ({
  request_id: "r1",
  employee_id: "e1",
  leave_type_id: "t1",
  start_date: "2026-12-20",
  end_date: "2026-12-22",
  total_hours: 16,
  status: "SUBMITTED",
  ...over,
});
const bal = (over: Partial<LeaveBalanceFacts> = {}): LeaveBalanceFacts => ({
  leave_type_id: "t1",
  allocated_hours: 120,
  used_hours: 40,
  pending_hours: 16,
  available_hours: 64,
  ...over,
});
const line = (l: ReturnType<typeof previewLeave>, label: string) =>
  l.find((x) => x.label === label)!;

describe("previewLeave", () => {
  it("a covered pending request is clear and shows what is left", () => {
    const b = line(previewLeave(req(), [bal()]), "Balance");
    expect(b.status).toBe("clear");
    expect(b.text).toBe("16 h held; 64 h left after approval");
  });

  it("flags a shortfall in the held hours instead of calling it covered", () => {
    const b = line(
      previewLeave(req(), [bal({ pending_hours: 8, available_hours: 72 })]),
      "Balance",
    );
    expect(b.status).toBe("attention");
  });

  it("a balance that could not be read is not read, never zero", () => {
    expect(line(previewLeave(req(), undefined), "Balance").status).toBe(
      "not_read",
    );
  });

  it("a balance the caller may not read is said so, not shown as zero", () => {
    const b = line(previewLeave(req(), "forbidden"), "Balance");
    expect(b.status).toBe("not_read");
    expect(b.text).toMatch(/may not read/);
  });

  it("an unknown request status is not guessed at", () => {
    const r = line(
      previewLeave(req({ status: "PENDING" }), [bal()]),
      "Request",
    );
    expect(r.status).toBe("not_read");
  });

  it("no balance for the type is attention, not a silent pass", () => {
    const b = line(previewLeave(req(), []), "Balance");
    expect(b.status).toBe("attention");
    expect(b.text).toMatch(/No balance/);
  });

  it("an already-decided request is not shown as awaiting a decision", () => {
    const r = line(
      previewLeave(req({ status: "APPROVED" }), [bal()]),
      "Request",
    );
    expect(r.status).toBe("attention");
    expect(r.text).toMatch(/approved/);
  });

  it("never claims the separation-of-duties or delegation checks passed", () => {
    const l = previewLeave(req(), [bal()]);
    expect(line(l, "Requester is not the approver").status).toBe("not_read");
    expect(line(l, "Delegation").status).toBe("not_read");
    expect(line(l, "Delegation").text).toMatch(/D04/);
  });

  it("missing requested hours is attention", () => {
    const b = line(
      previewLeave(req({ total_hours: undefined }), [bal()]),
      "Balance",
    );
    expect(b.status).toBe("attention");
  });
});

describe("canPreviewLeave", () => {
  const row = {
    category: "leave",
    state: "WAITING_REVIEW",
    employeeId: "e1",
    sourceRef: "r1",
  };
  it("offers it for an unfinished leave action that names an employee, whatever its register state", () => {
    for (const state of ["OPEN", "IN_PROGRESS", "WAITING_REVIEW", "BLOCKED"])
      expect(canPreviewLeave({ ...row, state })).toBe(true);
  });
  it("not for other categories, decided states or withheld rows", () => {
    expect(canPreviewLeave({ ...row, category: "onboarding" })).toBe(false);
    expect(canPreviewLeave({ ...row, state: "COMPLETED" })).toBe(false);
    expect(canPreviewLeave({ ...row, state: "CANCELLED" })).toBe(false);
    expect(canPreviewLeave({ ...row, employeeId: "" })).toBe(false);
    expect(canPreviewLeave({ ...row, registered: { redacted: true } })).toBe(
      false,
    );
  });
});
