import { describe, expect, it } from "vitest";
import {
  isIsoDate,
  validateBonus,
  validateEnrollment,
  validatePlan,
  validateWageRevision,
} from "@/lib/payroll-forms";

const wage = {
  employeeId: "e1",
  payType: "SALARY",
  amount: 5000,
  currency: "GBP",
  effectiveFrom: "2026-12-01",
  reason: "Annual review",
};

describe("isIsoDate", () => {
  it("accepts real dates only", () => {
    expect(isIsoDate("2026-12-01")).toBe(true);
    expect(isIsoDate("2026-02-30")).toBe(false);
    expect(isIsoDate("01/12/2026")).toBe(false);
    expect(isIsoDate("")).toBe(false);
  });
});

describe("validateWageRevision", () => {
  it("passes a complete revision", () =>
    expect(validateWageRevision(wage)).toBeNull());
  it("rejects pay types the service does not accept", () => {
    expect(validateWageRevision({ ...wage, payType: "COMMISSION" })).toMatch(
      /salary or hourly/,
    );
  });
  it("needs a reason, a positive amount, a currency code and a date", () => {
    expect(validateWageRevision({ ...wage, reason: " " })).toMatch(/reason/);
    expect(validateWageRevision({ ...wage, amount: 0 })).toMatch(/amount/);
    expect(validateWageRevision({ ...wage, currency: "gbp" })).toMatch(
      /Currency/,
    );
    expect(validateWageRevision({ ...wage, effectiveFrom: "" })).toMatch(
      /date/,
    );
    expect(validateWageRevision({ ...wage, employeeId: "" })).toMatch(
      /employee/,
    );
  });
});

describe("validateBonus", () => {
  const b = {
    employeeId: "e1",
    bonusType: "ANNUAL",
    amount: 100,
    currency: "USD",
    grantDate: "2026-12-01",
  };
  it("passes and rejects", () => {
    expect(validateBonus(b)).toBeNull();
    expect(validateBonus({ ...b, bonusType: "SPOT" })).toMatch(/bonus type/);
    expect(validateBonus({ ...b, amount: -1 })).toMatch(/amount/);
  });
});

describe("validateEnrollment", () => {
  const e = {
    employeeId: "e1",
    planId: "p1",
    coverageLevel: "EMPLOYEE_ONLY",
    effectiveFrom: "2026-12-01",
  };
  it("passes and rejects", () => {
    expect(validateEnrollment(e)).toBeNull();
    expect(validateEnrollment({ ...e, planId: "" })).toMatch(/plan/);
    expect(validateEnrollment({ ...e, coverageLevel: "ALL" })).toMatch(
      /coverage/,
    );
    expect(validateEnrollment({ ...e, contribution: -5 })).toMatch(/negative/);
  });
});

describe("validatePlan", () => {
  const p = {
    name: "Health",
    planType: "DENTAL",
    providerName: "Acme",
    taxTreatment: "PRE_TAX",
    currency: "GBP",
  };
  it("passes and rejects", () => {
    expect(validatePlan(p)).toBeNull();
    expect(validatePlan({ ...p, taxTreatment: "NONE" })).toMatch(/pre-tax/);
    expect(validatePlan({ ...p, employerPct: 120 })).toMatch(/0 and 100/);
    expect(validatePlan({ ...p, name: "" })).toMatch(/name/);
  });
});
