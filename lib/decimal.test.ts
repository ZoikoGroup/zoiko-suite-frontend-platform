import { describe, expect, it } from "vitest";
import { compareDecimal, formatDecimal, isZeroDecimal, parseDecimal, subtractDecimal, sumDecimals } from "./decimal";

describe("exact decimals", () => {
  it("sums without float error", () => {
    expect(sumDecimals(["0.1", "0.2"]).total).toBe("0.30");
    expect(sumDecimals(["100.005", "-0.005"]).total).toBe("100.000");
  });

  it("keeps values beyond 2^53 exact", () => {
    expect(sumDecimals(["9007199254740993.01", "1.00"]).total).toBe("9007199254740994.01");
  });

  it("skips and counts values that are not decimals, and ignores blanks", () => {
    expect(sumDecimals(["1.00", "abc", "", null, undefined, "2"])).toEqual({ total: "3.00", skipped: 1 });
    expect(sumDecimals([]).total).toBe("0.00");
  });

  it("rejects malformed input", () => {
    for (const v of ["", "1e5", "1.", ".5", "1,000", "--1", "NaN"]) expect(parseDecimal(v), v).toBeNull();
  });

  it("subtracts, compares and detects zero", () => {
    expect(subtractDecimal("10.00", "10.005")).toBe("-0.005");
    expect(subtractDecimal("x", "1")).toBeNull();
    expect(compareDecimal("1.10", "1.1")).toBe(0);
    expect(compareDecimal("-1", "0")).toBe(-1);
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
});
