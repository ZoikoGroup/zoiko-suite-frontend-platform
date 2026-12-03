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
import { buildHrActions } from "@/lib/hr-workspace";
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

  return (
    <div className="space-y-6">
      <PageHeader
        title="HR & Workforce"
        description="Workforce command center for employment lifecycle, HR actions and workforce compliance, read live from each owning service with your session."
        actions={<NewHrRequestMenu />}
      />

      <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-navy-100 bg-navy-50/50 px-4 py-2.5 text-xs text-slate-600 dark:border-slate-800 dark:bg-slate-900/50 dark:text-slate-300">
        <span>
          <strong className="text-navy-900 dark:text-white">
            Role-scoped workforce oversight
          </strong>
          {" · "}jurisdiction-aware policies · employment data minimization ·
          evidence-backed actions
        </span>
        <span className="flex gap-2">
          <span className="rounded border border-slate-200 px-2 py-0.5 dark:border-slate-700">
            Entity{" "}
            {identity.legalEntityId ? identity.legalEntityId.slice(0, 8) : "—"}
          </span>
          <span className="rounded border border-slate-200 px-2 py-0.5 dark:border-slate-700">
            Live data
          </span>
        </span>
      </div>

      <HrOverview
        employees={employees.ok ? employees.data : null}
        leave={leave.ok ? leave.data : null}
        alerts={alerts.ok ? alerts.data : null}
        cases={cases.ok ? cases.data : null}
      />

      <HrWorkspace
        actions={buildHrActions(
          employees.ok ? employees.data : [],
          leave.ok ? leave.data : [],
          alerts.ok ? alerts.data : [],
        )}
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
