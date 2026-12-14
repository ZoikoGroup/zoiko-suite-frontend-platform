"use server";

import { cookies } from "next/headers";
import {
  SESSION_COOKIE,
  decodeSession,
  type SessionIdentity,
} from "@/lib/auth";
import {
  assignEmployee,
  createPosition,
  getEmployeeAssignment,
  listPositions,
  type OrgAssignment,
  type Position,
} from "@/lib/api/hr";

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

export type OrgResult<T> =
  { ok: true; data: T; message?: string } | { ok: false; message: string };

export async function loadPositionsAction(
  departmentId: string,
): Promise<OrgResult<Position[]>> {
  const identity = await identityOrNull();
  if (!identity) return EXPIRED;
  const res = await listPositions(departmentId, identity);
  return res.ok
    ? { ok: true, data: res.data }
    : { ok: false, message: res.error.message };
}

export async function createPositionAction(input: {
  departmentId: string;
  title: string;
  code: string;
  jobLevel: string;
  maxHeadcount: number;
}): Promise<OrgResult<Position[]>> {
  const identity = await identityOrNull();
  if (!identity) return EXPIRED;
  if (!identity.legalEntityId)
    return { ok: false, message: "No legal entity in your session." };
  const title = input.title.trim();
  const code = input.code.trim();
  if (!title || !code)
    return { ok: false, message: "Title and code are required." };
  if (!Number.isInteger(input.maxHeadcount) || input.maxHeadcount < 1) {
    return {
      ok: false,
      message: "Max headcount must be a whole number of at least 1.",
    };
  }
  const res = await createPosition(
    {
      legal_entity_id: identity.legalEntityId,
      department_id: input.departmentId,
      title,
      code,
      job_level: input.jobLevel.trim(),
      max_headcount: input.maxHeadcount,
    },
    identity,
  );
  if (!res.ok) return { ok: false, message: res.error.message };
  const list = await listPositions(input.departmentId, identity);
  return list.ok
    ? { ok: true, data: list.data, message: `Position ${code} created.` }
    : { ok: false, message: list.error.message };
}

export async function assignEmployeeAction(input: {
  employeeId: string;
  departmentId: string;
  positionId: string;
  managerEmployeeId?: string;
  effectiveFrom: string;
}): Promise<OrgResult<OrgAssignment>> {
  const identity = await identityOrNull();
  if (!identity) return EXPIRED;
  if (
    !input.employeeId ||
    !input.departmentId ||
    !input.positionId ||
    !input.effectiveFrom
  ) {
    return {
      ok: false,
      message:
        "Employee, department, position and effective date are required.",
    };
  }
  const res = await assignEmployee(
    {
      employee_id: input.employeeId,
      department_id: input.departmentId,
      position_id: input.positionId,
      manager_employee_id: input.managerEmployeeId || undefined,
      effective_from: input.effectiveFrom,
    },
    identity,
  );
  return res.ok
    ? { ok: true, data: res.data, message: "Assignment recorded." }
    : { ok: false, message: res.error.message };
}

export async function loadAssignmentAction(
  employeeId: string,
): Promise<OrgResult<OrgAssignment | null>> {
  const identity = await identityOrNull();
  if (!identity) return EXPIRED;
  const res = await getEmployeeAssignment(employeeId, identity);
  return res.ok
    ? { ok: true, data: res.data }
    : { ok: false, message: res.error.message };
}
