"use client";

import { useDeferredValue, useState, useTransition } from "react";
import { Search } from "lucide-react";
import { Badge } from "@/components/ui";
import type {
  ComplianceAlert,
  HrCase,
  Department,
  Employee,
  LeaveRequest,
  ReviewCycle,
  ReviewRecord,
  Termination,
} from "@/lib/api/hr";
import { PerformancePanel } from "@/components/admin/hr/PerformancePanel";
import { CompliancePanel } from "@/components/admin/hr/CompliancePanel";
import { HrCasesPanel } from "@/components/admin/hr/HrCasesPanel";
import { isOpenAlert, isOpenCase } from "@/lib/hr-workspace";
import { OrgStructurePanel } from "@/components/admin/hr/OrgStructurePanel";
import {
  advanceTerminationAction,
  reviewLeaveAction,
} from "@/app/admin/hr/review-actions";
import { isOpenLeave, nameOf } from "@/lib/hr-workspace";
import { OffboardingChecklist } from "@/components/admin/hr/OffboardingChecklist";
import { Fragment } from "react";
import { HrActionRegister } from "@/components/admin/hr/HrActionRegister";
import type { RegisterRow } from "@/lib/hr-console";
import { formatDate } from "@/lib/format";
import { humanizeCode } from "@/lib/humanize";

type Tab =
  | "actions"
  | "directory"
  | "leave"
  | "offboarding"
  | "organisation"
  | "performance"
  | "compliance"
  | "cases";

/** HR actions queue + people directory with a right-hand inspector (design: HR & Workforce). */
export function HrWorkspace({
  register,
  incomplete,
  registerReadable,
  timeZone,
  employees,
  leave,
  terminations,
  departments,
  cycles,
  reviews,
  alerts,
  cases,
  principalId,
}: {
  register: RegisterRow[];
  incomplete: boolean;
  registerReadable: boolean;
  timeZone: string;
  employees: Employee[];
  leave: LeaveRequest[];
  terminations: Termination[];
  departments: Department[];
  cycles: ReviewCycle[];
  reviews: ReviewRecord[];
  alerts: ComplianceAlert[];
  cases: HrCase[];
  principalId: string;
}) {
  const [pending, startTransition] = useTransition();
  const [openChecklist, setOpenChecklist] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ ok: boolean; message: string } | null>(
    null,
  );
  const run = (fn: () => Promise<{ ok: boolean; message: string }>) =>
    startTransition(async () => setNotice(await fn()));
  const [tab, setTab] = useState<Tab>("actions");
  const [q, setQ] = useState("");
  // Filter on a deferred copy: the box updates on every key, the list
  // re-filters when React has time, so typing never stutters on a long list.
  const needle = useDeferredValue(q).trim().toLowerCase();
  const people = employees.filter(
    (e) =>
      !needle ||
      `${e.first_name} ${e.last_name} ${e.email} ${e.job_title ?? ""}`
        .toLowerCase()
        .includes(needle),
  );
  const leaveRows = leave.filter(
    (r) =>
      !needle ||
      `${nameOf(employees, r.employee_id)} ${r.status} ${r.request_id}`
        .toLowerCase()
        .includes(needle),
  );
  const termRows = terminations.filter(
    (t) =>
      !needle ||
      `${nameOf(employees, t.employee_id)} ${t.status} ${t.termination_type}`
        .toLowerCase()
        .includes(needle),
  );

  const tabBtn = (t: Tab, label: string, count: number) => (
    <button
      type="button"
      onClick={() => {
        setTab(t);
      }}
      className={`border-b-2 px-1 pb-2 text-sm font-semibold ${
        tab === t
          ? "border-navy-600 text-navy-900 dark:text-white"
          : "border-transparent text-slate-500"
      }`}
    >
      {label} <span className="ml-1 text-xs text-slate-400">{count}</span>
    </button>
  );

  return (
    <div className="rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
      <div className="flex gap-6 border-b border-slate-200 px-5 pt-4 dark:border-slate-800">
        {tabBtn("actions", "Actions & cases", register.length)}
        {tabBtn("directory", "People directory", employees.length)}
        {tabBtn("leave", "Leave & absence", leave.length)}
        {tabBtn("offboarding", "Offboarding", terminations.length)}
        {tabBtn("organisation", "Organisation", departments.length)}
        {tabBtn("performance", "Performance", reviews.length)}
        {tabBtn("compliance", "Compliance", alerts.filter(isOpenAlert).length)}
        {tabBtn("cases", "Cases", cases.filter(isOpenCase).length)}
      </div>

      {tab === "actions" ? (
        <HrActionRegister
          rows={register}
          incomplete={incomplete}
          registerReadable={registerReadable}
          principalId={principalId}
          timeZone={timeZone}
          onOpenWork={setTab}
        />
      ) : tab === "cases" ? (
        <HrCasesPanel cases={cases} />
      ) : tab === "compliance" ? (
        <CompliancePanel alerts={alerts} employees={employees} />
      ) : tab === "performance" ? (
        <PerformancePanel
          cycles={cycles}
          reviews={reviews}
          employees={employees}
          principalId={principalId}
        />
      ) : tab === "organisation" ? (
        <div className="pt-4">
          <OrgStructurePanel departments={departments} employees={employees} />
        </div>
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-3 px-5 py-3">
            <label className="relative min-w-60 flex-1">
              <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
              <input
                value={q}
                onChange={(e) => {
                  setQ(e.target.value);
                }}
                placeholder="Search name, email or title"
                className="w-full rounded-lg border border-slate-200 bg-transparent py-2 pl-9 pr-3 text-sm dark:border-slate-700"
              />
            </label>
          </div>

          {notice && (
            <p
              className={`mx-5 mb-2 rounded-lg px-3 py-2 text-sm ${
                notice.ok
                  ? "bg-emerald-50 text-emerald-700"
                  : "bg-rose-50 text-rose-700"
              }`}
            >
              {notice.message}
            </p>
          )}

          <div className="flex">
            <div className="min-w-0 flex-1 overflow-x-auto">
              {tab === "leave" ? (
                <table className="w-full text-left text-sm">
                  <thead className="bg-slate-50 text-xs text-slate-500 dark:bg-slate-800/50">
                    <tr>
                      <th className="px-5 py-2">Worker</th>
                      <th className="px-3 py-2">From</th>
                      <th className="px-3 py-2">To</th>
                      <th className="px-3 py-2">Status</th>
                      <th className="px-3 py-2 text-right">Decision</th>
                    </tr>
                  </thead>
                  <tbody>
                    {leaveRows.length === 0 && (
                      <tr>
                        <td
                          colSpan={5}
                          className="px-5 py-8 text-center text-slate-500"
                        >
                          No leave request matches.
                        </td>
                      </tr>
                    )}
                    {leaveRows.map((r) => (
                      <tr
                        key={r.request_id}
                        className="border-t border-slate-100 dark:border-slate-800"
                      >
                        <td className="px-5 py-3 font-semibold">
                          {nameOf(employees, r.employee_id)}
                        </td>
                        <td className="px-3 py-3">
                          {formatDate(r.start_date)}
                        </td>
                        <td className="px-3 py-3">{formatDate(r.end_date)}</td>
                        <td className="px-3 py-3">
                          <Badge
                            tone={
                              isOpenLeave(r.status)
                                ? "warning"
                                : r.status === "APPROVED"
                                  ? "success"
                                  : "neutral"
                            }
                          >
                            {humanizeCode(r.status)}
                          </Badge>
                        </td>
                        <td className="px-3 py-3 text-right">
                          {isOpenLeave(r.status) ? (
                            <span className="inline-flex gap-2">
                              <button
                                type="button"
                                disabled={pending}
                                className="rounded-md bg-emerald-600 px-2.5 py-1 text-xs font-semibold text-white disabled:opacity-50"
                                onClick={() =>
                                  run(() =>
                                    reviewLeaveAction(
                                      r.request_id,
                                      "approve",
                                      "",
                                    ),
                                  )
                                }
                              >
                                Approve
                              </button>
                              <button
                                type="button"
                                disabled={pending}
                                className="rounded-md border border-rose-300 px-2.5 py-1 text-xs font-semibold text-rose-700 disabled:opacity-50"
                                onClick={() =>
                                  run(() =>
                                    reviewLeaveAction(
                                      r.request_id,
                                      "reject",
                                      "",
                                    ),
                                  )
                                }
                              >
                                Reject
                              </button>
                            </span>
                          ) : (
                            "—"
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              ) : tab === "offboarding" ? (
                <table className="w-full text-left text-sm">
                  <thead className="bg-slate-50 text-xs text-slate-500 dark:bg-slate-800/50">
                    <tr>
                      <th className="px-5 py-2">Worker</th>
                      <th className="px-3 py-2">Type</th>
                      <th className="px-3 py-2">Last working day</th>
                      <th className="px-3 py-2">Status</th>
                      <th className="px-3 py-2 text-right">Next step</th>
                      <th className="px-3 py-2 text-right">Checklist</th>
                    </tr>
                  </thead>
                  <tbody>
                    {termRows.length === 0 && (
                      <tr>
                        <td
                          colSpan={6}
                          className="px-5 py-8 text-center text-slate-500"
                        >
                          No termination is recorded.
                        </td>
                      </tr>
                    )}
                    {termRows.map((t) => (
                      <Fragment key={t.termination_id}>
                        <tr className="border-t border-slate-100 dark:border-slate-800">
                          <td className="px-5 py-3 font-semibold">
                            {nameOf(employees, t.employee_id)}
                          </td>
                          <td className="px-3 py-3">
                            {humanizeCode(t.termination_type)}
                          </td>
                          <td className="px-3 py-3">
                            {formatDate(t.last_working_day)}
                          </td>
                          <td className="px-3 py-3">
                            <Badge
                              tone={
                                t.status === "TERMINATED"
                                  ? "neutral"
                                  : t.status === "APPROVED"
                                    ? "info"
                                    : "warning"
                              }
                            >
                              {humanizeCode(t.status)}
                            </Badge>
                          </td>
                          <td className="px-3 py-3 text-right">
                            {t.status === "INITIATED" ||
                            t.status === "APPROVED" ? (
                              <button
                                type="button"
                                disabled={pending}
                                className="rounded-md bg-navy-700 px-2.5 py-1 text-xs font-semibold text-white disabled:opacity-50"
                                onClick={() =>
                                  run(() =>
                                    advanceTerminationAction(
                                      t.termination_id,
                                      t.status === "INITIATED"
                                        ? "approve"
                                        : "finalize",
                                    ),
                                  )
                                }
                              >
                                {t.status === "INITIATED"
                                  ? "Approve"
                                  : "Finalize"}
                              </button>
                            ) : (
                              "—"
                            )}
                          </td>
                          <td className="px-3 py-3 text-right">
                            <button
                              type="button"
                              className="rounded-md border border-slate-300 px-2.5 py-1 text-xs font-semibold dark:border-slate-600"
                              onClick={() =>
                                setOpenChecklist(
                                  openChecklist === t.termination_id
                                    ? null
                                    : t.termination_id,
                                )
                              }
                            >
                              {openChecklist === t.termination_id
                                ? "Hide"
                                : "Checklist"}
                            </button>
                          </td>
                        </tr>
                        {openChecklist === t.termination_id && (
                          <tr>
                            <td colSpan={6} className="p-0">
                              <OffboardingChecklist
                                employeeId={t.employee_id}
                                terminationId={t.termination_id}
                              />
                            </td>
                          </tr>
                        )}
                      </Fragment>
                    ))}
                  </tbody>
                </table>
              ) : (
                <table className="w-full text-left text-sm">
                  <thead className="bg-slate-50 text-xs text-slate-500 dark:bg-slate-800/50">
                    <tr>
                      <th className="px-5 py-2">Name</th>
                      <th className="px-3 py-2">Email</th>
                      <th className="px-3 py-2">Job title</th>
                      <th className="px-3 py-2">Type</th>
                      <th className="px-3 py-2">Status</th>
                      <th className="px-3 py-2">Hired</th>
                    </tr>
                  </thead>
                  <tbody>
                    {people.length === 0 && (
                      <tr>
                        <td
                          colSpan={6}
                          className="px-5 py-8 text-center text-slate-500"
                        >
                          No worker matches.
                        </td>
                      </tr>
                    )}
                    {people.map((e) => (
                      <tr
                        key={e.employee_id}
                        className="border-t border-slate-100 dark:border-slate-800"
                      >
                        <td className="px-5 py-3 font-semibold">
                          {e.first_name} {e.last_name}
                        </td>
                        <td className="px-3 py-3">{e.email}</td>
                        <td className="px-3 py-3">{e.job_title || "—"}</td>
                        <td className="px-3 py-3">
                          {humanizeCode(
                            e.employment_type || e.worker_type || "",
                          ) || "—"}
                        </td>
                        <td className="px-3 py-3">
                          <Badge
                            tone={e.status === "ACTIVE" ? "success" : "neutral"}
                          >
                            {humanizeCode(e.status)}
                          </Badge>
                        </td>
                        <td className="px-3 py-3">{formatDate(e.hire_date)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </div>
        </>
      )}
    </div>
  );
}
