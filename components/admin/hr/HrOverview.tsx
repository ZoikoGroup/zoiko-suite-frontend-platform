import {
  AlertTriangle,
  CalendarClock,
  ClipboardList,
  ShieldAlert,
  Users,
} from "lucide-react";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  StatCard,
} from "@/components/ui";
import type {
  ComplianceAlert,
  Employee,
  HrCase,
  LeaveRequest,
} from "@/lib/api/hr";
import {
  compositionOf,
  isHighSeverity,
  isOpenAlert,
  isOpenCase,
  isOverdueCase,
  isOpenLeave,
  isWorkEligibilityAlert,
} from "@/lib/hr-workspace";

const PALETTE = ["#1d4f91", "#d9a441", "#7d93b8", "#2f855a", "#9b2c2c"];

function n(v: number | null): string {
  return v == null ? "—" : v.toLocaleString("en-GB");
}

/** KPI row and insight panels. A `null` list means that service could not be read. */
export function HrOverview({
  employees,
  leave,
  alerts,
  cases,
}: {
  employees: Employee[] | null;
  leave: LeaveRequest[] | null;
  alerts: ComplianceAlert[] | null;
  cases: HrCase[] | null;
}) {
  const active = employees
    ? employees.filter((e) => e.status === "ACTIVE").length
    : null;
  const pendingLeave = leave
    ? leave.filter((l) => isOpenLeave(l.status)).length
    : null;
  const now = new Date();
  const openCases = cases ? cases.filter(isOpenCase).length : null;
  const overdueCases = cases
    ? cases.filter((c) => isOverdueCase(c, now)).length
    : null;
  const openAlerts = alerts ? alerts.filter((a) => isOpenAlert(a)) : null;
  const eligibility = openAlerts
    ? openAlerts.filter(isWorkEligibilityAlert).length
    : null;
  const urgent = openAlerts
    ? openAlerts.filter((a) => isHighSeverity(a.severity)).length
    : null;
  const comp = employees ? compositionOf(employees) : [];
  const total = comp.reduce((s, c) => s + c.count, 0);

  const stops = comp.map((c, i) => {
    const before = comp.slice(0, i).reduce((s, x) => s + x.count, 0);
    const from = (before / total) * 100;
    const to = ((before + c.count) / total) * 100;
    return `${PALETTE[i % PALETTE.length]} ${from}% ${to}%`;
  });

  return (
    <>
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-5">
        <StatCard
          label="Active workforce"
          value={n(active)}
          icon={Users}
          tone="navy"
          helper={
            employees
              ? `${employees.length} on record`
              : "employee-master-svc unavailable"
          }
        />
        <StatCard
          label="Leave awaiting approval"
          value={n(pendingLeave)}
          icon={CalendarClock}
          tone="gold"
          helper="manager review required"
        />
        <StatCard
          label="Work eligibility reviews"
          value={n(eligibility)}
          icon={ShieldAlert}
          tone="rose"
          helper="open visa / work-authorisation alerts"
        />
        <StatCard
          label="HR cases overdue"
          value={n(overdueCases)}
          icon={AlertTriangle}
          tone="violet"
          helper={
            openCases != null
              ? `${openCases} open · past severity target`
              : "workflow-svc unavailable"
          }
        />
        <StatCard
          label="Open HR actions"
          value={n(
            pendingLeave != null && openAlerts
              ? pendingLeave + openAlerts.length
              : null,
          )}
          icon={ClipboardList}
          tone="emerald"
          helper="leave + compliance queue"
        />
      </div>

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-2">
        <Card>
          <CardHeader>
            <div>
              <CardTitle>Workforce composition</CardTitle>
              <CardDescription>
                Active workers by employment type, from employee-master-svc.
              </CardDescription>
            </div>
          </CardHeader>
          <CardContent>
            {total === 0 ? (
              <p className="text-sm text-slate-500">
                No active workers to chart.
              </p>
            ) : (
              <div className="flex items-center gap-8">
                <div
                  className="relative h-40 w-40 shrink-0 rounded-full"
                  style={{ background: `conic-gradient(${stops.join(",")})` }}
                >
                  <div className="absolute inset-5 flex flex-col items-center justify-center rounded-full bg-white dark:bg-slate-900">
                    <span className="text-2xl font-bold tabular-nums">
                      {total}
                    </span>
                    <span className="text-xs text-slate-500">
                      active workers
                    </span>
                  </div>
                </div>
                <ul className="flex-1 space-y-2 text-sm">
                  {comp.map((c, i) => (
                    <li
                      key={c.label}
                      className="flex items-center justify-between gap-3"
                    >
                      <span className="flex items-center gap-2">
                        <span
                          className="h-2.5 w-2.5 rounded-sm"
                          style={{ background: PALETTE[i % PALETTE.length] }}
                        />
                        {c.label}
                      </span>
                      <span className="font-semibold tabular-nums">
                        {c.count}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <div>
              <CardTitle>Priority people operations</CardTitle>
              <CardDescription>
                Cross-functional exceptions that need attention.
              </CardDescription>
            </div>
          </CardHeader>
          <CardContent>
            <ul className="divide-y divide-slate-100 text-sm dark:divide-slate-800">
              <li className="flex justify-between py-3">
                <span>Right-to-work / visa review</span>
                <span className="font-semibold text-rose-600">
                  {n(eligibility)} open
                </span>
              </li>
              <li className="flex justify-between py-3">
                <span>High-severity compliance alerts</span>
                <span className="font-semibold text-rose-600">
                  {n(urgent)} urgent
                </span>
              </li>
              <li className="flex justify-between py-3">
                <span>Open HR cases</span>
                <span className="font-semibold text-amber-600">
                  {n(openCases)} open
                </span>
              </li>
              <li className="flex justify-between py-3">
                <span>Leave requests awaiting a decision</span>
                <span className="font-semibold text-amber-600">
                  {n(pendingLeave)} pending
                </span>
              </li>
            </ul>
            <p className="mt-3 text-xs text-slate-500">
              Onboarding readiness and offboarding revocation queues are not
              shown: the console has no read for them yet.
            </p>
          </CardContent>
        </Card>
      </div>
    </>
  );
}
