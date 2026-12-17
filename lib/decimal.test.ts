import { describe, expect, it } from "vitest";
import * as decimal from "./decimal";
import { compareDecimal, formatDecimal, isZeroDecimal, parseDecimal } from "./decimal";

describe("exact decimals", () => {
  it("rejects malformed input", () => {
    for (const v of ["", "1e5", "1.", ".5", "1,000", "--1", "NaN"]) expect(parseDecimal(v), v).toBeNull();
  });

  it("compares and detects zero", () => {
    expect(compareDecimal("1.10", "1.1")).toBe(0);
    expect(compareDecimal("-1", "0")).toBe(-1);
    expect(compareDecimal("x", "1")).toBeNull();
    expect(isZeroDecimal("-0.000")).toBe(true);
    expect(isZeroDecimal("0.001")).toBe(false);
  });

  it("formats with grouping and without rounding", () => {
    expect(formatDecimal("1234567.891")).toBe("1,234,567.891");
    expect(formatDecimal("-1000")).toBe("-1,000.00");
    expect(formatDecimal("0.5")).toBe("0.50");
    expect(formatDecimal("-0.00")).toBe("0.00");
    expect(formatDecimal("oops")).toBe("oops");
    expect(formatDecimal(null)).toBe("—");
  });

  it("keeps values beyond 2^53 exact when formatting", () => {
    expect(formatDecimal("9007199254740993.01")).toBe("9,007,199,254,740,993.01");
  });

  // ZS-FIN-FE-DEC-001 §04: totals are the service's, never summed in the browser.
  it("offers no way to add amounts up", () => {
    expect(Object.keys(decimal).sort()).toEqual(["compareDecimal", "formatDecimal", "isZeroDecimal", "parseDecimal"]);
  });
});
