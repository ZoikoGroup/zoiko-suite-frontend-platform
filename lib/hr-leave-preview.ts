// Decision preview for a pending leave request (spec F07, AT-06, AT-07).
//
// This shows what the owning service (leave-absence-svc, decision D05) already
// holds, and says plainly what it does NOT know. It decides nothing: approving
// or rejecting stays in leave-absence-svc, which re-checks authorisation.
//
// Two things are deliberately NOT computed here:
//  - "the approver is not the requester" (AT-06). Nothing links a signed-in
//    person (principal) to an employee, and a leave request records no
//    submitter, so a console check would be a guess. leave-absence-svc does not
//    enforce it either; authorization-svc applies own-object separation of duties
//    only when the caller names the object's owner, which leave-absence-svc does
//    not do. It is shown as "not read" rather than as clear.
//  - delegation (AT-07). The delegation matrix is open decision D04 (HR/Policy).
import type { ChecklistItem } from "@/lib/hr-console";

export type LeaveRequestFacts = {
  request_id: string;
  employee_id: string;
  leave_type_id: string;
  leave_type_name?: string;
  start_date: string;
  end_date: string;
  total_hours?: number;
  status: string;
};

export type LeaveBalanceFacts = {
  leave_type_id: string;
  leave_type_name?: string;
  allocated_hours: number;
  used_hours: number;
  pending_hours: number;
  available_hours: number;
};

const hours = (n: number) => `${Math.round(n * 100) / 100} h`;

/**
 * The preview lines for one leave request. `balances` undefined means the
 * balance could not be read (never "zero"); "forbidden" means the caller may not
 * read it; an empty array means the service answered and holds none.
 */
export function previewLeave(
  request: LeaveRequestFacts,
  balances: LeaveBalanceFacts[] | "forbidden" | undefined,
): ChecklistItem[] {
  const lines: ChecklistItem[] = [];

  // The leave service creates requests as SUBMITTED and ends them APPROVED,
  // REJECTED or CANCELLED. Anything else is not guessed at.
  const status = request.status.toUpperCase();
  lines.push(
    status === "SUBMITTED"
      ? { label: "Request", status: "clear", text: "Awaiting a decision" }
      : ["APPROVED", "REJECTED", "CANCELLED"].includes(status)
        ? {
            label: "Request",
            status: "attention",
            text: `Already ${status.toLowerCase()}; no decision is pending`,
          }
        : {
            label: "Request",
            status: "not_read",
            text: `Status "${request.status}" is not one this console knows`,
          },
  );

  const asked = request.total_hours;
  if (balances === "forbidden") {
    lines.push({
      label: "Balance",
      status: "not_read",
      text: "You may not read this balance",
    });
  } else if (balances === undefined) {
    lines.push({
      label: "Balance",
      status: "not_read",
      text: "Balance could not be read",
    });
  } else {
    const b = balances.find((x) => x.leave_type_id === request.leave_type_id);
    if (!b || asked == null) {
      lines.push({
        label: "Balance",
        status: "attention",
        text: !b
          ? "No balance on record for this leave type"
          : "Hours requested not recorded",
      });
    } else if (status === "SUBMITTED") {
      // The service holds a request's hours in "pending" when it is submitted and
      // refuses a submission the balance cannot cover. So a held request is
      // covered; a shortfall in pending means the record has drifted.
      lines.push(
        b.pending_hours + 1e-9 >= asked
          ? {
              label: "Balance",
              status: "clear",
              text: `${hours(asked)} held; ${hours(b.available_hours)} left after approval`,
            }
          : {
              label: "Balance",
              status: "attention",
              text: `Only ${hours(b.pending_hours)} held for ${hours(asked)} requested`,
            },
      );
    } else {
      lines.push({
        label: "Balance",
        status: "clear",
        text: `${hours(b.available_hours)} available now`,
      });
    }
  }

  lines.push(
    {
      label: "Requester is not the approver",
      status: "not_read",
      text: "Not read here: no person-to-employee link",
    },
    {
      label: "Delegation",
      status: "not_read",
      text: "Not read here: matrix not decided (D04)",
    },
  );
  return lines;
}

/**
 * Whether the console should offer the preview for a row. The register's state
 * and the leave request's own status are different facts (a request the register
 * just took on is OPEN while the leave service still has it SUBMITTED), so this
 * does not gate on a pending register state; the preview's "Request" line
 * reports the leave service's status. A finished action has nothing to decide.
 */
export function canPreviewLeave(row: {
  category: string;
  state: string;
  employeeId: string;
  sourceRef: string;
  registered?: { redacted: boolean };
}): boolean {
  return (
    row.category === "leave" &&
    row.state !== "COMPLETED" &&
    row.state !== "CANCELLED" &&
    !!row.employeeId &&
    !!row.sourceRef &&
    !row.registered?.redacted
  );
}
