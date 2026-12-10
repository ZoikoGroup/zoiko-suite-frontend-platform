import { describe, expect, it } from "vitest";
import { BACKEND_GAPS, toleranceNote } from "@/lib/payroll-spec";

describe("toleranceNote", () => {
  it("is empty for an exact match, so nothing is implied", () => {
    expect(toleranceNote({ tolerance: "0.0000", lines: [{}] })).toBe("");
    expect(toleranceNote({})).toBe("");
  });
  it("never hides a difference accepted inside the tolerance", () => {
    const n = toleranceNote({
      tolerance: "0.0100",
      lines: [
        { within_tolerance: true, difference: "-0.0100" },
        { within_tolerance: false },
      ],
    });
    expect(n).toContain("1 line within tolerance 0.0100");
    expect(n).toContain("-0.0100");
  });
});

describe("BACKEND_GAPS", () => {
  it("states the payslip gap rather than implying delivery exists", () => {
    expect(BACKEND_GAPS.some((g) => g.includes("Payslip delivery"))).toBe(true);
  });
});
