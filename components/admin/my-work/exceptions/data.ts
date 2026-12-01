// Exceptions console: the reads one render needs. Everything a reader can
// change lives in the URL (lib/my-work-exceptions.ts), so the page renders on
// the server with no client state.
//
// Sources, read live with the caller's own session:
// - exception-escalation-svc: compliance cases, one read per status so an old
//   open case is never hidden behind newer closed ones (200 per status);
// - authorization-svc: duty-conflict exceptions (another principal's business,
//   so the list needs the administering permission and answers 403 without
//   it), and the SoD rules that give each one its severity;
// - payroll-exceptions-svc: payroll exceptions.
// A source that cannot be read is named on the page; its rows are missing,
// never shown as zero.

import type { SessionIdentity } from "@/lib/auth";
import type { ApiError, ApiResult } from "@/lib/api/client";
import { listEscalatedExceptions, type EscalatedException, type ExceptionCaseStatus } from "@/lib/api/compliance";
import { listSoDExceptions, listSoDRules, type SoDRule } from "@/lib/api/authorization";
import { listPayrollExceptions } from "@/lib/api/payroll";
import { listEntities, type LegalEntity } from "@/lib/api/tenants";
import { listPrincipals } from "@/lib/api/identity";
import { person } from "@/lib/directory";
import { caseRow, payrollRow, sodRow, type CaseRecord, type ExceptionRow, type Names } from "@/lib/my-work-exceptions";

export type SourceProblem = { source: string; message: string };

export type ExceptionsData = {
  rows: ExceptionRow[];
  problems: SourceProblem[];
  /** No source could be read at all. */
  unread: boolean;
  /** A case status hit the 200-row read limit. */
  truncated: boolean;
  /** The SoD rules could not be read, so duty conflicts are unrated. */
  sodUnrated: boolean;
  entities: LegalEntity[];
  names: Names;
  now: number;
};

const CASE_STATUSES: ExceptionCaseStatus[] = ["OPEN", "INVESTIGATING", "ESCALATED", "RESOLVED", "CLOSED"];
const CASE_LIMIT = 200;

export function why(e: ApiError): string {
  if (e.status === 401) return "it did not accept your sign-in. Sign out and sign in again";
  if (e.status === 403) return "your role is not granted this read";
  if (e.status === 503) return "it could not confirm your access just now, so it refused the read (it fails closed). Reload in a minute";
  if (e.kind === "unreachable") return "the service is not reachable";
  if (e.kind === "timeout") return "the service did not answer in time";
  return e.message;
}

export async function loadExceptions(identity: SessionIdentity): Promise<ExceptionsData> {
  const me = identity.principalId;
  const [caseReads, sod, rules, payroll, entitiesRead, principals] = await Promise.all([
    Promise.all(CASE_STATUSES.map((status) => listEscalatedExceptions(identity, { status, limit: CASE_LIMIT }))),
    listSoDExceptions(identity),
    listSoDRules(identity),
    listPayrollExceptions(identity),
    identity.tenantId ? listEntities(identity.tenantId, identity) : Promise.resolve(null),
    listPrincipals(identity, { pageSize: 200 }),
  ]);

  // Names: the identity directory and the entity registry, else short ids.
  const people = new Map<string, string>();
  if (principals.ok) for (const p of principals.data.items ?? []) people.set(p.principal_id, p.display_name || p.email || p.principal_id);
  const entities = entitiesRead?.ok ? (entitiesRead.data ?? []) : [];
  const entityMap = new Map(entities.map((e) => [e.legal_entity_id, e] as const));
  const names: Names = {
    person: (id) => (!id ? "—" : people.get(id) ?? person(id).name),
    entity: (id) => {
      if (!id) return "—";
      const e = entityMap.get(id);
      return e ? e.trading_name || e.legal_name : `${id.slice(0, 8)}…`;
    },
  };

  const problems: SourceProblem[] = [];
  const rows: ExceptionRow[] = [];
  const seen = new Set<string>();
  const add = (r: ExceptionRow) => {
    if (seen.has(r.key)) return;
    seen.add(r.key);
    rows.push(r);
  };
  let read = 0;

  // Compliance cases.
  const caseFailure = caseReads.find((r): r is Extract<ApiResult<EscalatedException[]>, { ok: false }> => !r.ok);
  if (caseFailure) problems.push({ source: "Compliance exception cases (exception-escalation-svc)", message: why(caseFailure.error) });
  else read++;
  let truncated = false;
  for (const r of caseReads) {
    if (!r.ok) continue;
    if (r.data.length >= CASE_LIMIT) truncated = true;
    for (const c of r.data) add(caseRow(c as CaseRecord, names, me));
  }

  // Duty-conflict exceptions, rated by their rule.
  const ruleMap = new Map<string, SoDRule>();
  if (rules.ok) for (const r of rules.data ?? []) ruleMap.set(r.sod_rule_id, r);
  if (sod.ok) {
    read++;
    for (const e of sod.data ?? []) add(sodRow(e, ruleMap.get(e.sod_rule_id), names, me));
  } else {
    problems.push({ source: "Duty-conflict exceptions (authorization-svc)", message: why(sod.error) });
  }

  // Payroll exceptions.
  if (payroll.ok) {
    read++;
    for (const p of payroll.data ?? []) add(payrollRow(p, names, me));
  } else {
    problems.push({ source: "Payroll exceptions (payroll-exceptions-svc)", message: why(payroll.error) });
  }

  return {
    rows,
    problems,
    unread: read === 0,
    truncated,
    sodUnrated: sod.ok && (sod.data ?? []).length > 0 && !rules.ok,
    entities,
    names,
    now: Date.now(),
  };
}
