"use server";

import { cookies } from "next/headers";
import { refresh } from "next/cache";
import {
  SESSION_COOKIE,
  decodeSession,
  type SessionIdentity,
} from "@/lib/auth";
import {
  flagVisaExpiry,
  getVisaRecord,
  getWorkAuthorization,
  logWorkingHours,
  recordVisa,
  recordWorkAuthorization,
  resolveWorkforceAlert,
  verifyWorkAuthorization,
  type VisaRecord,
  type WorkAuthorization,
  type WorkingHourLog,
} from "@/lib/api/hr";

export type EmployeeCompliance =
  | { ok: true; workAuth: WorkAuthorization | null; visa: VisaRecord | null }
  | { ok: false; message: string };

export type ComplianceActionState = { ok: boolean; message: string };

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

const EXPIRED = {
  ok: false as const,
  message: "Your session has expired — sign in again.",
};

export async function loadEmployeeComplianceAction(
  employeeId: string,
): Promise<EmployeeCompliance> {
  const identity = await identityOrNull();
  if (!identity) return EXPIRED;
  const [auth, visa] = await Promise.all([
    getWorkAuthorization(employeeId, identity),
    getVisaRecord(employeeId, identity),
  ]);
  if (!auth.ok) return { ok: false, message: auth.error.message };
  if (!visa.ok) return { ok: false, message: visa.error.message };
  return { ok: true, workAuth: auth.data, visa: visa.data };
}

export async function resolveAlertAction(
  alertId: string,
): Promise<ComplianceActionState> {
  const identity = await identityOrNull();
  if (!identity) return EXPIRED;
  const res = await resolveWorkforceAlert(alertId, identity);
  if (!res.ok) return { ok: false, message: res.error.message };
  refresh();
  return { ok: true, message: "Alert resolved." };
}

export async function recordWorkAuthAction(input: {
  employeeId: string;
  documentType: string;
  documentNumber: string;
  issueDate: string;
  expiryDate: string;
  effectiveFrom: string;
}): Promise<ComplianceActionState> {
  const identity = await identityOrNull();
  if (!identity) return EXPIRED;
  if (!identity.legalEntityId)
    return { ok: false, message: "No legal entity in your session." };
  if (
    !input.employeeId ||
    !input.documentType.trim() ||
    !input.documentNumber.trim() ||
    !input.issueDate ||
    !input.effectiveFrom
  ) {
    return {
      ok: false,
      message:
        "Employee, document type, number, issue date and effective date are required.",
    };
  }
  const res = await recordWorkAuthorization(
    {
      legal_entity_id: identity.legalEntityId,
      employee_id: input.employeeId,
      document_type: input.documentType.trim(),
      document_number: input.documentNumber.trim(),
      issue_date: input.issueDate,
      expiry_date: input.expiryDate || undefined,
      effective_from: input.effectiveFrom,
    },
    identity,
  );
  return res.ok
    ? {
        ok: true,
        message: "Work authorisation recorded as pending verification.",
      }
    : { ok: false, message: res.error.message };
}

export async function verifyWorkAuthAction(
  authId: string,
): Promise<ComplianceActionState> {
  const identity = await identityOrNull();
  if (!identity) return EXPIRED;
  const res = await verifyWorkAuthorization(authId, identity);
  return res.ok
    ? { ok: true, message: "Work authorisation verified." }
    : { ok: false, message: res.error.message };
}

export async function recordVisaAction(input: {
  employeeId: string;
  visaType: string;
  issuingCountry: string;
  expirationDate: string;
  gracePeriodDays: number;
}): Promise<ComplianceActionState> {
  const identity = await identityOrNull();
  if (!identity) return EXPIRED;
  if (!identity.legalEntityId)
    return { ok: false, message: "No legal entity in your session." };
  if (
    !input.employeeId ||
    !input.visaType.trim() ||
    !input.issuingCountry.trim() ||
    !input.expirationDate
  ) {
    return {
      ok: false,
      message:
        "Employee, visa type, issuing country and expiration date are required.",
    };
  }
  if (!Number.isInteger(input.gracePeriodDays) || input.gracePeriodDays < 0) {
    return {
      ok: false,
      message: "Grace period must be a whole number of days, 0 or more.",
    };
  }
  const res = await recordVisa(
    {
      legal_entity_id: identity.legalEntityId,
      employee_id: input.employeeId,
      visa_type: input.visaType.trim(),
      issuing_country: input.issuingCountry.trim(),
      expiration_date: input.expirationDate,
      grace_period_days: input.gracePeriodDays,
    },
    identity,
  );
  return res.ok
    ? { ok: true, message: "Visa recorded." }
    : { ok: false, message: res.error.message };
}

export async function flagVisaExpiryAction(
  visaId: string,
): Promise<ComplianceActionState> {
  const identity = await identityOrNull();
  if (!identity) return EXPIRED;
  const res = await flagVisaExpiry(visaId, identity);
  if (!res.ok) return { ok: false, message: res.error.message };
  refresh();
  return {
    ok: true,
    message: "Visa flagged for expiry; a critical alert was raised.",
  };
}

export async function logHoursAction(input: {
  employeeId: string;
  workDate: string;
  hoursWorked: number;
  overtimeHours: number;
}): Promise<ComplianceActionState & { log?: WorkingHourLog }> {
  const identity = await identityOrNull();
  if (!identity) return EXPIRED;
  if (!identity.legalEntityId)
    return { ok: false, message: "No legal entity in your session." };
  if (!input.employeeId || !input.workDate)
    return { ok: false, message: "Employee and work date are required." };
  if (!(input.hoursWorked > 0) || input.hoursWorked > 24) {
    return {
      ok: false,
      message: "Hours worked must be greater than 0 and at most 24.",
    };
  }
  if (!(input.overtimeHours >= 0))
    return { ok: false, message: "Overtime hours cannot be negative." };
  const res = await logWorkingHours(
    {
      legal_entity_id: identity.legalEntityId,
      employee_id: input.employeeId,
      work_date: input.workDate,
      hours_worked: input.hoursWorked,
      overtime_hours: input.overtimeHours,
    },
    identity,
  );
  if (!res.ok) return { ok: false, message: res.error.message };
  refresh();
  const l = res.data;
  return {
    ok: true,
    log: l,
    message: l.is_breached
      ? `Logged — weekly total ${l.weekly_accumulated}h exceeds the ${l.max_allowed_hours}h limit. A breach alert was raised.`
      : `Logged — weekly total ${l.weekly_accumulated}h of ${l.max_allowed_hours}h.`,
  };
}
