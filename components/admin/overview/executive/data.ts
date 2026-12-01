// Executive Dashboard: the reads one render needs, each made once per request
// with the session's own identity (React cache), so two cards that need the
// same window share one call.
//
// Sources, all live:
//   governance-decision-log-svc  GET /v1/decisions/summary  → decision KPIs, both charts
//   obligations-svc (+ the Obligations console's model)    → obligation KPIs
//   /readyz of every service, grouped by business domain   → Domain status
//   workflow-svc /v1/workflows/mine, exception-escalation-svc, authorization-svc
//     SoD exceptions, payroll-exceptions-svc, obligations-svc → My Work
//   audit-event-store-svc GET /v1/events                   → Recent activity

import { cache } from "react";
import type { ApiError, ApiResult } from "@/lib/api/client";
import { getDecisionSummary } from "@/lib/api/governance";
import { readDomainHealth } from "@/lib/api/domain-health";
import { getAuditEvents } from "@/lib/api/audit-events";
import { listEscalatedExceptions, type EscalatedException } from "@/lib/api/compliance";
import { listSoDExceptions, type SoDException } from "@/lib/api/authorization";
import { listPayrollExceptions } from "@/lib/api/payroll";
import { listObligations, isTerminal } from "@/lib/api/obligations";
import { listMyWork } from "@/lib/api/workflow";
import { currentSession } from "@/lib/authz-inbox";
import { humanizeCode } from "@/lib/humanize";
import { OPEN } from "@/lib/my-work-tasks";
import { loadConsole } from "@/components/admin/obligations/console/data";
import { descriptionOf, loadDirectory, titleOf } from "@/components/admin/workflow/console/data";

const NO_SESSION: ApiError = { kind: "http", status: 401, message: "No signed-in session" };

/** One clock reading per request, so every "2h ago" on the page is measured from the same instant. */
export const renderedAt = cache(() => Date.now());

/** The decision ledger's summary over the last `days` days. */
export const readSummary = cache(async (days: number) => {
  const current = await currentSession();
  if (!current) return { ok: false, error: NO_SESSION } as const;
  return getDecisionSummary({ days }, current.identity);
});

/** The obligation register as the Obligations console reads it, so the figures match that page. */
export const readObligations = cache(async () => {
  const current = await currentSession();
  if (!current) return null;
  return loadConsole(current.identity);
});

export const readDomains = cache(() => readDomainHealth());

export const readActivity = cache(async () => {
  const current = await currentSession();
  if (!current) return { ok: false as const, error: NO_SESSION.message };
  // The largest page the service gives (200, newest first): most stored events
  // are read checks the panel drops, so a 50-event page often held no activity.
  return getAuditEvents(current.identity, { limit: 200 });
});

// ── My Work ──────────────────────────────────────────────────────────────────

export type WorkKind = "approval" | "exception" | "action";
export type WorkIcon = "approval" | "case" | "access" | "payroll" | "obligation";

export type WorkItem = {
  /** Unique across sources: an assigned case is also an open exception. */
  key: string;
  kind: WorkKind;
  icon: WorkIcon;
  title: string;
  subtitle: string;
  at: string | null;
  href: string;
};

export type WorkList = { items: WorkItem[]; errors: { service: string; error: ApiError }[] };

export type MyWork = { approvals: WorkList; exceptions: WorkList; assigned: WorkList };

const OPEN_CASE_STATUSES = ["OPEN", "INVESTIGATING", "ESCALATED"] as const;
const ACTIVE_SOD_STATUSES = ["REQUESTED", "APPROVED"] as const;
const OPEN_PAYROLL_STATUSES = new Set(["OPEN", "IN_REVIEW"]);

function newestFirst(items: WorkItem[]): WorkItem[] {
  return items.sort((a, b) => (Date.parse(b.at ?? "") || 0) - (Date.parse(a.at ?? "") || 0));
}

/** Rows from several reads of one register; a failed read is reported once, not hidden. */
function gather<T>(service: string, reads: ApiResult<T[]>[], into: WorkList, map: (row: T) => WorkItem) {
  const failed = reads.find((r) => !r.ok);
  if (failed && !failed.ok) {
    into.errors.push({ service, error: failed.error });
    return;
  }
  const seen = new Set(into.items.map((i) => i.key));
  for (const r of reads) {
    if (!r.ok) continue;
    for (const row of r.data ?? []) {
      const item = map(row);
      if (!seen.has(item.key)) {
        seen.add(item.key);
        into.items.push(item);
      }
    }
  }
}

function caseItem(c: EscalatedException, kind: WorkKind, href: string): WorkItem {
  return {
    key: `case:${c.exception_case_id}`,
    kind,
    icon: "case",
    title: humanizeCode(c.exception_type) || "Exception case",
    subtitle: [humanizeCode(c.severity_level), humanizeCode(c.linked_object_type)].filter(Boolean).join(" · "),
    at: c.created_at,
    href,
  };
}

/**
 * The caller's queue, by the same rules as the My Work pages: Tasks &
 * Approvals (workflows waiting on the caller's decision), Exceptions (open
 * compliance cases, SoD exceptions requested or in force, open payroll
 * exceptions) and Assigned Actions (cases assigned to the caller, open
 * obligations the caller recorded on their legal entity).
 */
export const readMyWork = cache(async (): Promise<MyWork | null> => {
  const current = await currentSession();
  if (!current) return null;
  const { identity } = current;
  const me = identity.principalId;

  const [decide, directory, caseReads, sodReads, payroll, mine, obligations] = await Promise.all([
    listMyWork(identity, "decide"),
    loadDirectory(identity),
    Promise.all(OPEN_CASE_STATUSES.map((status) => listEscalatedExceptions(identity, { status, limit: 200 }))),
    Promise.all(ACTIVE_SOD_STATUSES.map((status) => listSoDExceptions(identity, { status }))),
    listPayrollExceptions(identity),
    listEscalatedExceptions(identity, { assignedToUser: me, limit: 200 }),
    listObligations({ identity, legalEntityId: identity.legalEntityId, limit: 200 }),
  ]);
  const { dir } = directory;

  const approvals: WorkList = { items: [], errors: [] };
  if (decide.ok) {
    for (const w of decide.data.records) {
      if (!OPEN.has(String(w.workflow_status))) continue;
      approvals.items.push({
        key: `wf:${w.workflow_instance_id}`,
        kind: "approval",
        icon: "approval",
        title: titleOf(w, dir),
        subtitle: descriptionOf(w, dir, w.stages?.length),
        at: w.started_at ?? w.created_at ?? null,
        href: `/admin/my-work/tasks?id=${encodeURIComponent(w.workflow_instance_id)}`,
      });
    }
  } else {
    approvals.errors.push({ service: "workflow-svc", error: decide.error });
  }

  const exceptions: WorkList = { items: [], errors: [] };
  const EXC = "/admin/my-work/exceptions";
  // Each item opens its own details card on the Exceptions page.
  const detailOf = (key: string) => `${EXC}?id=${encodeURIComponent(key)}`;
  gather("exception-escalation-svc", caseReads, exceptions, (c) => caseItem(c, "exception", detailOf(`case:${c.exception_case_id}`)));
  gather<SoDException>("authorization-svc", sodReads, exceptions, (e) => ({
    key: `sod:${e.sod_exception_id}`,
    kind: "exception",
    icon: "access",
    title: e.status === "REQUESTED" ? "Duty-conflict exception requested" : "Duty-conflict exception in force",
    subtitle: e.reason || e.compensating_control,
    at: e.created_at ?? e.effective_from,
    href: detailOf(`sod:${e.sod_exception_id}`),
  }));
  gather(
    "payroll-exceptions-svc",
    [payroll.ok ? { ok: true, data: (payroll.data ?? []).filter((p) => OPEN_PAYROLL_STATUSES.has(p.status)) } : payroll],
    exceptions,
    (p) => ({
      key: `payroll:${p.exception_id}`,
      kind: "exception",
      icon: "payroll",
      title: humanizeCode(p.exception_type) || "Payroll exception",
      subtitle: p.description || humanizeCode(p.severity),
      at: p.created_at,
      href: detailOf(`payroll:${p.exception_id}`),
    }),
  );

  const assigned: WorkList = { items: [], errors: [] };
  const ASSIGNED = "/admin/my-work/assigned-actions";
  gather(
    "exception-escalation-svc",
    [mine.ok ? { ok: true, data: mine.data.filter((c) => c.assigned_to_user === me && c.case_status !== "RESOLVED" && c.case_status !== "CLOSED") } : mine],
    assigned,
    (c) => caseItem(c, "action", ASSIGNED),
  );
  gather(
    "obligations-svc",
    [obligations.ok ? { ok: true, data: obligations.data.filter((o) => o.created_by_principal_id === me && !isTerminal(o.obligation_status)) } : obligations],
    assigned,
    (o) => ({
      key: `obl:${o.obligation_id}`,
      kind: "action",
      icon: "obligation",
      title: humanizeCode(o.obligation_type) || "Obligation",
      subtitle: `Due ${o.due_date.slice(0, 10)}${o.obligation_code ? ` · ${o.obligation_code}` : ""}`,
      at: o.created_at,
      href: `/admin/obligations?id=${encodeURIComponent(o.obligation_id)}`,
    }),
  );

  newestFirst(approvals.items);
  newestFirst(exceptions.items);
  newestFirst(assigned.items);
  return { approvals, exceptions, assigned };
});

/** Every item once: an assigned case is listed as an action, not twice. */
export function allWork(w: MyWork): WorkList {
  const seen = new Set<string>();
  const items: WorkItem[] = [];
  for (const list of [w.approvals, w.assigned, w.exceptions]) {
    for (const item of list.items) {
      if (seen.has(item.key)) continue;
      seen.add(item.key);
      items.push(item);
    }
  }
  return { items: newestFirst(items), errors: [...w.approvals.errors, ...w.assigned.errors, ...w.exceptions.errors] };
}
