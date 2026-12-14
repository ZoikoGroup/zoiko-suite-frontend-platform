"use server";

import { cookies } from "next/headers";
import { refresh } from "next/cache";
import {
  SESSION_COOKIE,
  decodeSession,
  type SessionIdentity,
} from "@/lib/auth";
import {
  approveBonus,
  cancelElection,
  createBenefitPlan,
  enrollBenefit,
  getDeductionSummary,
  grantBonus,
  listBonuses,
  listEmployeeElections,
  listWageHistory,
  reviseWage,
  type BenefitElection,
  type BonusGrant,
  type DeductionSummary,
  type WageRevision,
} from "@/lib/api/payroll";
import {
  validateBonus,
  validateEnrollment,
  validatePlan,
  validateWageRevision,
} from "@/lib/payroll-forms";

export type PayActionState = { ok: boolean; message: string };

const EXPIRED: PayActionState = {
  ok: false,
  message: "Your session has expired — sign in again.",
};

async function identityOrNull(): Promise<SessionIdentity | null> {
  const store = await cookies();
  const session = decodeSession(store.get(SESSION_COOKIE)?.value);
  if (!session?.email) return null;
  return {
    principalId: session.principalId,
    tenantId: session.tenantId,
    legalEntityId: session.legalEntityId,
  };
}

const optionalNumber = (v: string | undefined): number | undefined => {
  if (v == null || v.trim() === "") return undefined;
  return Number(v);
};

export type EmployeePay = {
  wages: WageRevision[] | null;
  bonuses: BonusGrant[] | null;
  elections: BenefitElection[] | null;
  deductions: DeductionSummary | null;
  notes: string[];
};

/** Everything the services hold on one employee's pay, read on demand. A section the service refused comes back null with its reason. */
export async function loadEmployeePayAction(
  employeeId: string,
): Promise<EmployeePay | { error: string }> {
  const identity = await identityOrNull();
  if (!identity) return { error: EXPIRED.message };
  if (!employeeId) return { error: "Choose an employee." };
  const [wages, bonuses, elections, deductions] = await Promise.all([
    listWageHistory(employeeId, identity),
    listBonuses(employeeId, identity),
    listEmployeeElections(employeeId, identity),
    getDeductionSummary(employeeId, identity),
  ]);
  const notes = [wages, bonuses, elections, deductions].flatMap((r) =>
    r.ok ? [] : [r.error.message],
  );
  return {
    wages: wages.ok ? wages.data : null,
    bonuses: bonuses.ok ? bonuses.data : null,
    elections: elections.ok ? elections.data : null,
    deductions: deductions.ok ? deductions.data : null,
    notes,
  };
}

export async function reviseWageAction(i: {
  employeeId: string;
  payType: string;
  amount: string;
  currency: string;
  effectiveFrom: string;
  reason: string;
  revisionType: string;
}): Promise<PayActionState> {
  const identity = await identityOrNull();
  if (!identity) return EXPIRED;
  const amount = Number(i.amount);
  const currency = i.currency.trim().toUpperCase();
  const bad = validateWageRevision({ ...i, amount, currency });
  if (bad) return { ok: false, message: bad };
  const res = await reviseWage(
    {
      employee_id: i.employeeId,
      pay_type: i.payType,
      amount,
      currency,
      effective_from: i.effectiveFrom,
      reason: i.reason.trim(),
      revision_type: i.revisionType || undefined,
    },
    identity,
  );
  if (!res.ok) return { ok: false, message: res.error.message };
  refresh();
  return {
    ok: true,
    message: `Wage revised to ${currency} ${amount.toLocaleString("en-GB")} from ${i.effectiveFrom}.`,
  };
}

export async function grantBonusAction(i: {
  employeeId: string;
  bonusType: string;
  amount: string;
  currency: string;
  grantDate: string;
  notes: string;
}): Promise<PayActionState> {
  const identity = await identityOrNull();
  if (!identity) return EXPIRED;
  const amount = Number(i.amount);
  const currency = i.currency.trim().toUpperCase();
  const bad = validateBonus({ ...i, amount, currency });
  if (bad) return { ok: false, message: bad };
  const res = await grantBonus(
    {
      employee_id: i.employeeId,
      bonus_type: i.bonusType,
      amount,
      currency,
      grant_date: i.grantDate,
      notes: i.notes.trim() || undefined,
    },
    identity,
  );
  if (!res.ok) return { ok: false, message: res.error.message };
  refresh();
  return {
    ok: true,
    message: `Bonus of ${currency} ${amount.toLocaleString("en-GB")} granted and waiting for approval.`,
  };
}

export async function approveBonusAction(
  grantId: string,
  note: string,
): Promise<PayActionState> {
  const identity = await identityOrNull();
  if (!identity) return EXPIRED;
  const res = await approveBonus(grantId, note.trim(), identity);
  if (!res.ok) return { ok: false, message: res.error.message };
  refresh();
  return { ok: true, message: "Bonus approved." };
}

export async function createPlanAction(i: {
  name: string;
  planType: string;
  providerName: string;
  taxTreatment: string;
  currency: string;
  employerPct: string;
}): Promise<PayActionState> {
  const identity = await identityOrNull();
  if (!identity) return EXPIRED;
  if (!identity.legalEntityId)
    return { ok: false, message: "No legal entity in your session." };
  const currency = i.currency.trim().toUpperCase();
  const employerPct = optionalNumber(i.employerPct);
  const bad = validatePlan({ ...i, currency, employerPct });
  if (bad) return { ok: false, message: bad };
  const res = await createBenefitPlan(
    {
      name: i.name.trim(),
      plan_type: i.planType,
      provider_name: i.providerName.trim(),
      deduction_tax_treatment: i.taxTreatment,
      currency,
      employer_contribution_pct: employerPct,
    },
    identity,
  );
  if (!res.ok) return { ok: false, message: res.error.message };
  refresh();
  return { ok: true, message: `Plan ${res.data.name} created.` };
}

export async function enrollAction(i: {
  employeeId: string;
  planId: string;
  coverageLevel: string;
  effectiveFrom: string;
  contribution: string;
}): Promise<PayActionState> {
  const identity = await identityOrNull();
  if (!identity) return EXPIRED;
  const contribution = optionalNumber(i.contribution);
  const bad = validateEnrollment({ ...i, contribution });
  if (bad) return { ok: false, message: bad };
  const res = await enrollBenefit(
    {
      employee_id: i.employeeId,
      plan_id: i.planId,
      coverage_level: i.coverageLevel,
      effective_from: i.effectiveFrom,
      employee_contribution_amount: contribution,
    },
    identity,
  );
  if (!res.ok) return { ok: false, message: res.error.message };
  refresh();
  return { ok: true, message: "Employee enrolled." };
}

export async function cancelElectionAction(
  electionId: string,
): Promise<PayActionState> {
  const identity = await identityOrNull();
  if (!identity) return EXPIRED;
  const res = await cancelElection(electionId, identity);
  if (!res.ok) return { ok: false, message: res.error.message };
  refresh();
  return { ok: true, message: "Election cancelled." };
}
