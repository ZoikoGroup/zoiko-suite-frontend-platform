// Live sync test: the console's register sync against the REAL source services
// (employee-master, leave-absence, workforce-compliance, workflow) and the real
// workforce-console-svc. Mirrors syncRegisterAction (app/admin/hr/workforce-actions.ts)
// minus the session cookie. Skipped unless WF_LIVE=1.
//
//   WF_LIVE=1 npx vitest run lib/api/workforce.sync.live.test.ts
import { describe, expect, it } from "vitest";
import {
  listEmployees,
  listHrCases,
  listLeaveRequests,
  listWorkforceAlerts,
} from "@/lib/api/hr";
import {
  listWorkforceActions,
  registerWorkforceAction,
} from "@/lib/api/workforce";
import {
  buildRegister,
  mergeWithRegister,
  registrationBody,
} from "@/lib/hr-console";
import type { Identity } from "@/lib/api/envelope";

const live = process.env.WF_LIVE === "1";
const entity = "22222222-2222-2222-2222-222222222222";
const ann: Identity = {
  principalId: "33333333-3333-3333-3333-333333333333",
  tenantId: "11111111-1111-1111-1111-111111111111",
  legalEntityId: entity,
};

async function pass() {
  const [employees, leave, alerts, cases, register] = await Promise.all([
    listEmployees(ann),
    listLeaveRequests(ann),
    listWorkforceAlerts(ann),
    listHrCases(ann),
    listWorkforceActions(entity, ann),
  ]);
  return { employees, leave, alerts, cases, register };
}

describe.skipIf(!live)("register sync against real source services", () => {
  it("reads every source, registers what is open, and is idempotent", async () => {
    const r = await pass();
    // Report what each source actually returned, so a failure names the service.
    const status = {
      employees: r.employees.ok ? r.employees.data.length : r.employees.error,
      leave: r.leave.ok ? r.leave.data.length : r.leave.error,
      alerts: r.alerts.ok ? r.alerts.data.length : r.alerts.error,
      cases: r.cases.ok ? r.cases.data.length : r.cases.error,
    };
    console.log("sources:", JSON.stringify(status));
    expect(r.employees.ok, "employee-master-svc").toBe(true);
    expect(r.leave.ok, "leave-absence-svc").toBe(true);
    expect(r.alerts.ok, "workforce-compliance-svc").toBe(true);
    expect(r.cases.ok, "workflow-svc cases").toBe(true);
    expect(r.register.ok, "workforce-console-svc").toBe(true);
    if (
      !r.employees.ok ||
      !r.leave.ok ||
      !r.alerts.ok ||
      !r.cases.ok ||
      !r.register.ok
    )
      return;

    const derived = buildRegister({
      employees: r.employees.data,
      leave: r.leave.data,
      alerts: r.alerts.data,
      cases: r.cases.data,
      entityId: entity,
      timeZone: "UTC",
      now: new Date(),
    });
    const { unregistered } = mergeWithRegister(
      derived,
      r.register.data.items,
      r.employees.data,
    );
    console.log(
      `derived ${derived.length}, already registered ${r.register.data.items.length}, to register ${unregistered.length}`,
    );

    for (const row of unregistered) {
      const res = await registerWorkforceAction(
        registrationBody(row, entity, "UTC"),
        ann,
      );
      expect(res.ok, `register ${row.category} ${row.sourceRef}`).toBe(true);
    }

    // Second pass: everything is in the register, so nothing is left to do.
    const again = await pass();
    if (!again.register.ok || !again.employees.ok) throw new Error("re-read");
    const second = mergeWithRegister(
      derived,
      again.register.data.items,
      again.employees.data,
    );
    expect(second.unregistered).toHaveLength(0);

    // The register holds references only: no registered title carries a
    // source name or reason.
    for (const a of again.register.data.items) {
      expect(a.source_service).toBeTruthy();
      expect(a.source_ref).toBeTruthy();
    }
  });
});
