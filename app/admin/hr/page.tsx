import type { Metadata } from "next";
import { redirect } from "next/navigation";
import {
  Badge,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui";
import { PageHeader, CopyableId } from "@/components/admin/shared";
import {
  EmploymentContractsPanel,
  NewHrRequestMenu,
} from "@/components/admin/hr";
import { HrOverview } from "@/components/admin/hr/HrOverview";
import { HrWorkspace } from "@/components/admin/hr/HrWorkspace";
import {
  buildRegister,
  composition,
  mergeWithRegister,
  lifecycleOf,
  summarise,
} from "@/lib/hr-console";
import { RegisterCard } from "@/components/admin/my-work/RegisterCard";
import { severityTone } from "@/components/admin/my-work/tones";
import { currentSession } from "@/lib/authz-inbox";
import {
  listEmployees,
  listLeaveRequests,
  listDepartments,
  listReviewCycles,
  listWorkforceAlerts,
  listTerminations,
  listReviews,
  listHrCases,
  type LeaveRequest,
  type Department,
  type ReviewCycle,
  type ComplianceAlert,
} from "@/lib/api/hr";
import { listWorkforceActions } from "@/lib/api/workforce";
import { formatDate, formatDateTime } from "@/lib/format";
import { humanizeCode } from "@/lib/humanize";

export const metadata: Metadata = { title: "HR & Workforce | Zoiko Suite" };

export default async function HrPage() {
  const current = await currentSession();
  if (!current) redirect("/login");
  const { identity } = current;

  const [
    employees,
    leave,
    departments,
    cycles,
    alerts,
    terminations,
    reviews,
    cases,
  ] = await Promise.all([
    listEmployees(identity),
    listLeaveRequests(identity),
    listDepartments(identity),
    listReviewCycles(identity),
    listWorkforceAlerts(identity),
    listTerminations(identity),
    listReviews(identity),
    listHrCases(identity),
  ]);
  const registerRead = await listWorkforceActions(
    identity.legalEntityId ?? "",
    identity,
  );

  const now = new Date();
  // The services carry no per-entity time zone yet, so overdue is judged in
  // the zone configured here, defaulting to UTC. Shown on the page.
  const timeZone = process.env.HR_CONSOLE_TIME_ZONE || "UTC";
  const entityId = identity.legalEntityId ?? "";
  const empList = employees.ok ? employees.data : null;
  const termList = terminations.ok ? terminations.data : [];
  const lifecycle = empList ? lifecycleOf(empList, termList) : null;
  const deptList = departments.ok ? departments.data : [];
  const derived = buildRegister({
    employees: empList ?? [],
    leave: leave.ok ? leave.data : [],
    alerts: alerts.ok ? alerts.data : [],
    cases: cases.ok ? cases.data : [],
    entityId,
    timeZone,
    now,
  });
  // The live register overlays the derived rows: its state, version, owner and
  // overdue flag win where an entry exists. If the register cannot be read the
  // derived rows stand alone and the page says so.
  const { rows: register } = mergeWithRegister(
    derived,
    registerRead.ok ? registerRead.data.items : [],
    empList ?? [],
  );
  // A partial register would understate overdue work, so say "—" instead.
  const registerComplete =
    employees.ok &&
    leave.ok &&
    alerts.ok &&
    cases.ok &&
    terminations.ok &&
    registerRead.ok &&
    !registerRead.data.truncated;
  const summary = summarise(
    lifecycle,
    leave.ok ? leave.data : null,
    registerComplete ? register : null,
  );
  const asOfLabel = `as of ${formatDateTime(now.toISOString())}`;

  return (
    <div className="space-y-6">
      <PageHeader
        title="HR & Workforce"
        description="Workforce lifecycle, employee assurance and operational actions across entities and jurisdictions."
        actions={<NewHrRequestMenu />}
      />

      <div
        role="status"
        className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-navy-100 bg-navy-50/50 px-4 py-2.5 text-xs text-slate-600 dark:border-slate-800 dark:bg-slate-900/50 dark:text-slate-300"
      >
        <span>
          <strong className="text-navy-900 dark:text-white">
            Scope: your authorised entity
          </strong>
          {" · "}every card, chart and table below uses this scope and the same
          snapshot
        </span>
        <span className="flex flex-wrap gap-2">
          <span className="rounded border border-slate-200 px-2 py-0.5 dark:border-slate-700">
            Entity {entityId ? entityId.slice(0, 8) : "—"}
          </span>
          <span className="rounded border border-slate-200 px-2 py-0.5 dark:border-slate-700">
            {asOfLabel}
          </span>
          <span className="rounded border border-slate-200 px-2 py-0.5 dark:border-slate-700">
            Time zone {timeZone}
          </span>
        </span>
      </div>

      <HrOverview
        summary={summary}
        lifecycle={lifecycle}
        byDepartment={
          empList
            ? composition(empList, deptList, "department", termList)
            : null
        }
        byType={
          empList
            ? composition(empList, deptList, "employmentType", termList)
            : null
        }
        asOfLabel={asOfLabel}
      />

      <HrWorkspace
        register={register}
        incomplete={!registerComplete}
        registerReadable={registerRead.ok}
        timeZone={timeZone}
        employees={employees.ok ? employees.data : []}
        leave={leave.ok ? leave.data : []}
        terminations={terminations.ok ? terminations.data : []}
        departments={departments.ok ? departments.data : []}
        cycles={cycles.ok ? cycles.data : []}
        reviews={reviews.ok ? reviews.data : []}
        alerts={alerts.ok ? alerts.data : []}
        cases={cases.ok ? cases.data : []}
        principalId={identity.principalId ?? ""}
      />

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-2">
        <RegisterCard<LeaveRequest>
          title="Leave requests"
          description="Leave and absence requests."
          service="leave-absence-svc"
          read={leave}
          rowKey={(r) => r.request_id}
          emptyLabel="No leave request"
          columns={[
            {
              header: "Employee",
              cell: (r) => <CopyableId value={r.employee_id} />,
            },
            { header: "From", cell: (r) => formatDate(r.start_date) },
            { header: "To", cell: (r) => formatDate(r.end_date) },
            { header: "Status", cell: (r) => humanizeCode(r.status) },
          ]}
        />

        <RegisterCard<Department>
          title="Departments"
          description="The organisation structure."
          service="org-structure-svc"
          read={departments}
          rowKey={(d) => d.department_id}
          emptyLabel="No department is recorded"
          columns={[
            { header: "Code", cell: (d) => d.code },
            { header: "Name", cell: (d) => d.name },
            {
              header: "Manager",
              cell: (d) =>
                d.manager_id ? <CopyableId value={d.manager_id} /> : "—",
            },
          ]}
        />

        <RegisterCard<ReviewCycle>
          title="Review cycles"
          description="Performance review cycles."
          service="performance-review-svc"
          read={cycles}
          rowKey={(c) => c.cycle_id}
          emptyLabel="No review cycle"
          columns={[
            { header: "Name", cell: (c) => c.cycle_name },
            { header: "From", cell: (c) => formatDate(c.period_start) },
            { header: "To", cell: (c) => formatDate(c.period_end) },
            { header: "Status", cell: (c) => humanizeCode(c.status) },
          ]}
        />

        <RegisterCard<ComplianceAlert>
          title="Workforce compliance alerts"
          description="Alerts raised by workforce compliance checks."
          service="workforce-compliance-svc"
          read={alerts}
          rowKey={(a) => a.alert_id}
          emptyLabel="No workforce compliance alert"
          columns={[
            { header: "Category", cell: (a) => humanizeCode(a.category) },
            {
              header: "Severity",
              cell: (a) => (
                <Badge tone={severityTone(a.severity)}>
                  {humanizeCode(a.severity)}
                </Badge>
              ),
            },
            {
              header: "Status",
              cell: (a) => (a.is_resolved ? "Resolved" : "Open"),
            },
            { header: "Raised", cell: (a) => formatDateTime(a.created_at) },
          ]}
        />
      </div>

      <Card>
        <CardHeader>
          <div>
            <CardTitle>Employment contracts</CardTitle>
            <CardDescription>
              Issue, amend, terminate and look up employment contracts in
              employment-contracts-svc.
            </CardDescription>
          </div>
        </CardHeader>
        <CardContent>
          <EmploymentContractsPanel />
        </CardContent>
      </Card>
      <p className="text-xs text-slate-500">
        HR data controls: purpose limitation · tenant and entity isolation ·
        workforce RBAC · region-specific retention · auditable lifecycle actions
      </p>
    </div>
  );
}
