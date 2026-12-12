// Input checks for the compensation and benefits forms. They mirror what the
// Go handlers reject (compensation-svc, benefits-svc) so a bad form fails here
// with a clear message instead of as a 400 from the service. The service stays
// the authority; these only save a round trip.

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const CURRENCY = /^[A-Z]{3}$/;

export function isIsoDate(v: string): boolean {
  if (!DATE.test(v)) return false;
  const d = new Date(`${v}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === v;
}

export function validateWageRevision(i: {
  employeeId: string;
  payType: string;
  amount: number;
  currency: string;
  effectiveFrom: string;
  reason: string;
}): string | null {
  if (!i.employeeId) return "Choose an employee.";
  if (i.payType !== "SALARY" && i.payType !== "HOURLY")
    return "Pay type must be salary or hourly.";
  if (!Number.isFinite(i.amount) || i.amount <= 0)
    return "Enter an amount above zero.";
  if (!CURRENCY.test(i.currency))
    return "Currency must be a 3-letter code such as GBP.";
  if (!isIsoDate(i.effectiveFrom)) return "Choose an effective date.";
  if (!i.reason.trim()) return "A reason is required for a wage revision.";
  return null;
}

export function validateBonus(i: {
  employeeId: string;
  bonusType: string;
  amount: number;
  currency: string;
  grantDate: string;
}): string | null {
  if (!i.employeeId) return "Choose an employee.";
  if (!["PERFORMANCE", "ANNUAL", "SIGNING", "RETENTION"].includes(i.bonusType))
    return "Choose a bonus type.";
  if (!Number.isFinite(i.amount) || i.amount <= 0)
    return "Enter an amount above zero.";
  if (!CURRENCY.test(i.currency))
    return "Currency must be a 3-letter code such as GBP.";
  if (!isIsoDate(i.grantDate)) return "Choose a grant date.";
  return null;
}

export function validateEnrollment(i: {
  employeeId: string;
  planId: string;
  coverageLevel: string;
  effectiveFrom: string;
  contribution?: number;
}): string | null {
  if (!i.employeeId) return "Choose an employee.";
  if (!i.planId) return "Choose a plan.";
  if (
    !["EMPLOYEE_ONLY", "EMPLOYEE_PLUS_SPOUSE", "EMPLOYEE_PLUS_FAMILY"].includes(
      i.coverageLevel,
    )
  ) {
    return "Choose a coverage level.";
  }
  if (!isIsoDate(i.effectiveFrom)) return "Choose an effective date.";
  if (
    i.contribution != null &&
    (!Number.isFinite(i.contribution) || i.contribution < 0)
  ) {
    return "Contribution cannot be negative.";
  }
  return null;
}

export function validatePlan(i: {
  name: string;
  planType: string;
  providerName: string;
  taxTreatment: string;
  currency: string;
  employerPct?: number;
}): string | null {
  if (!i.name.trim()) return "Plan name is required.";
  if (!i.planType) return "Choose a plan type.";
  if (!i.providerName.trim()) return "Provider is required.";
  if (i.taxTreatment !== "PRE_TAX" && i.taxTreatment !== "POST_TAX")
    return "Choose pre-tax or post-tax.";
  if (!CURRENCY.test(i.currency))
    return "Currency must be a 3-letter code such as GBP.";
  if (
    i.employerPct != null &&
    (!Number.isFinite(i.employerPct) ||
      i.employerPct < 0 ||
      i.employerPct > 100)
  ) {
    return "Employer contribution must be between 0 and 100 percent.";
  }
  return null;
}
