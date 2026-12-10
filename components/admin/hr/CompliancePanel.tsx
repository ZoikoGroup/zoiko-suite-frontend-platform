"use client";

import { useEffect, useState, useTransition } from "react";
import { Badge } from "@/components/ui";
import type {
  ComplianceAlert,
  Employee,
  VisaRecord,
  WorkAuthorization,
} from "@/lib/api/hr";
import {
  flagVisaExpiryAction,
  loadEmployeeComplianceAction,
  logHoursAction,
  recordVisaAction,
  recordWorkAuthAction,
  resolveAlertAction,
  verifyWorkAuthAction,
  type ComplianceActionState,
} from "@/app/admin/hr/compliance-actions";
import { nameOf } from "@/lib/hr-workspace";
import { formatDate, formatDateTime } from "@/lib/format";
import { humanizeCode } from "@/lib/humanize";

const field =
  "w-full rounded-lg border border-slate-200 bg-transparent px-3 py-2 text-sm dark:border-slate-700";
const btn = "rounded-md px-2.5 py-1 text-xs font-semibold disabled:opacity-50";
const submit =
  "col-span-2 rounded-md bg-navy-700 px-3 py-2 text-sm font-semibold text-white disabled:opacity-50";

const SEVERITY_TONE: Record<string, "danger" | "warning" | "info" | "neutral"> =
  {
    CRITICAL: "danger",
    WARNING: "warning",
    INFO: "info",
  };
const STATUS_TONE = {
  VERIFIED: "success",
  PENDING: "warning",
  EXPIRED: "danger",
  REJECTED: "danger",
} as const;

/** Workforce compliance: alert queue, per-employee work authorisation and visa, and working-hours logging. */
export function CompliancePanel({
  alerts,
  employees,
}: {
  alerts: ComplianceAlert[];
  employees: Employee[];
}) {
  const [pending, startTransition] = useTransition();
  const [notice, setNotice] = useState<ComplianceActionState | null>(null);
  const [showResolved, setShowResolved] = useState(false);
  const run = (fn: () => Promise<ComplianceActionState>, after?: () => void) =>
    startTransition(async () => {
      const r = await fn();
      setNotice(r);
      if (r.ok) after?.();
    });

  const [empId, setEmpId] = useState("");
  const [workAuth, setWorkAuth] = useState<
    WorkAuthorization | null | undefined
  >(undefined);
  const [visa, setVisa] = useState<VisaRecord | null | undefined>(undefined);
  const [reloadKey, setReloadKey] = useState(0);
  const reload = () => setReloadKey((k) => k + 1);

  useEffect(() => {
    if (!empId) return;
    let cancelled = false;
    loadEmployeeComplianceAction(empId).then((r) => {
      if (cancelled) return;
      if (r.ok) {
        setWorkAuth(r.workAuth);
        setVisa(r.visa);
      } else {
        setNotice({ ok: false, message: r.message });
      }
    });
    return () => {
      cancelled = true;
    };
  }, [empId, reloadKey]);

  // work authorisation form
  const [docType, setDocType] = useState("RIGHT_TO_WORK");
  const [docNo, setDocNo] = useState("");
  const [issue, setIssue] = useState("");
  const [expiry, setExpiry] = useState("");
  const [effective, setEffective] = useState("");
  // visa form
  const [visaType, setVisaType] = useState("");
  const [country, setCountry] = useState("");
  const [visaExp, setVisaExp] = useState("");
  const [grace, setGrace] = useState("0");
  // hours form
  const [workDate, setWorkDate] = useState("");
  const [hours, setHours] = useState("8");
  const [overtime, setOvertime] = useState("0");

  const shown = alerts.filter((a) => showResolved || !a.is_resolved);

  return (
    <div className="space-y-6 px-5 pb-6 pt-4">
      {notice && (
        <p
          className={`rounded-lg px-3 py-2 text-sm ${
            notice.ok
              ? "bg-emerald-50 text-emerald-700"
              : "bg-rose-50 text-rose-700"
          }`}
        >
          {notice.message}
        </p>
      )}

      <section>
        <div className="mb-2 flex items-center justify-between">
          <h3 className="text-sm font-bold">Compliance alerts</h3>
          <label className="flex items-center gap-2 text-xs text-slate-500">
            <input
              type="checkbox"
              checked={showResolved}
              onChange={(e) => setShowResolved(e.target.checked)}
            />
            Show resolved
          </label>
        </div>
        <table className="w-full text-left text-sm">
          <thead className="bg-slate-50 text-xs text-slate-500 dark:bg-slate-800/50">
            <tr>
              <th className="px-3 py-2">Category</th>
              <th className="px-3 py-2">Worker</th>
              <th className="px-3 py-2">Message</th>
              <th className="px-3 py-2">Severity</th>
              <th className="px-3 py-2">Raised</th>
              <th className="px-3 py-2 text-right">Action</th>
            </tr>
          </thead>
          <tbody>
            {shown.length === 0 && (
              <tr>
                <td
                  colSpan={6}
                  className="px-3 py-6 text-center text-slate-500"
                >
                  {showResolved
                    ? "No compliance alert."
                    : "No open compliance alert."}
                </td>
              </tr>
            )}
            {shown.map((a) => (
              <tr
                key={a.alert_id}
                className="border-t border-slate-100 dark:border-slate-800"
              >
                <td className="px-3 py-2 font-semibold">
                  {humanizeCode(a.category)}
                </td>
                <td className="px-3 py-2">
                  {nameOf(employees, a.employee_id)}
                </td>
                <td className="max-w-md px-3 py-2 text-slate-600 dark:text-slate-300">
                  {a.message}
                </td>
                <td className="px-3 py-2">
                  <Badge tone={SEVERITY_TONE[a.severity] ?? "neutral"}>
                    {humanizeCode(a.severity)}
                  </Badge>
                </td>
                <td className="px-3 py-2">{formatDateTime(a.created_at)}</td>
                <td className="px-3 py-2 text-right">
                  {a.is_resolved ? (
                    <span className="text-xs text-slate-500">Resolved</span>
                  ) : (
                    <button
                      type="button"
                      disabled={pending}
                      className={`${btn} border border-slate-300 dark:border-slate-600`}
                      onClick={() => run(() => resolveAlertAction(a.alert_id))}
                    >
                      Resolve
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      <section className="grid gap-6 xl:grid-cols-2">
        <div>
          <h3 className="mb-2 text-sm font-bold">Worker eligibility</h3>
          <select
            className={field}
            value={empId}
            aria-label="Employee"
            onChange={(e) => {
              setEmpId(e.target.value);
              setWorkAuth(undefined);
              setVisa(undefined);
            }}
          >
            <option value="">Select an employee…</option>
            {employees.map((e) => (
              <option key={e.employee_id} value={e.employee_id}>
                {e.first_name} {e.last_name}
              </option>
            ))}
          </select>

          {empId && (
            <div className="mt-4 space-y-4 text-sm">
              <div className="rounded-lg bg-slate-50 p-3 dark:bg-slate-800/40">
                <p className="mb-1 text-xs font-semibold text-slate-500">
                  Work authorisation (latest)
                </p>
                {workAuth === undefined && (
                  <p className="text-slate-500">Loading…</p>
                )}
                {workAuth === null && (
                  <p className="text-slate-500">
                    No work authorisation recorded.
                  </p>
                )}
                {workAuth && (
                  <div className="space-y-1">
                    <Line
                      label="Document"
                      value={`${humanizeCode(workAuth.document_type)} · ${workAuth.document_number}`}
                    />
                    <Line
                      label="Issued"
                      value={formatDate(workAuth.issue_date)}
                    />
                    <Line
                      label="Expires"
                      value={
                        workAuth.expiry_date
                          ? formatDate(workAuth.expiry_date)
                          : "—"
                      }
                    />
                    <div className="flex items-center justify-between pt-1">
                      <Badge tone={STATUS_TONE[workAuth.status] ?? "neutral"}>
                        {humanizeCode(workAuth.status)}
                      </Badge>
                      {workAuth.status === "PENDING" && (
                        <button
                          type="button"
                          disabled={pending}
                          className={`${btn} bg-emerald-600 text-white`}
                          onClick={() =>
                            run(
                              () => verifyWorkAuthAction(workAuth.auth_id),
                              reload,
                            )
                          }
                        >
                          Verify
                        </button>
                      )}
                    </div>
                  </div>
                )}
              </div>

              <div className="rounded-lg bg-slate-50 p-3 dark:bg-slate-800/40">
                <p className="mb-1 text-xs font-semibold text-slate-500">
                  Visa (latest)
                </p>
                {visa === undefined && (
                  <p className="text-slate-500">Loading…</p>
                )}
                {visa === null && (
                  <p className="text-slate-500">No visa recorded.</p>
                )}
                {visa && (
                  <div className="space-y-1">
                    <Line
                      label="Type"
                      value={`${visa.visa_type} · ${visa.issuing_country}`}
                    />
                    <Line
                      label="Expires"
                      value={formatDate(visa.expiration_date)}
                    />
                    <Line
                      label="Grace period"
                      value={`${visa.grace_period_days} days`}
                    />
                    <div className="flex items-center justify-between pt-1">
                      <span className="flex gap-2">
                        <Badge tone={STATUS_TONE[visa.status] ?? "neutral"}>
                          {humanizeCode(visa.status)}
                        </Badge>
                        {visa.flagged_for_expiry && (
                          <Badge tone="danger">Flagged for expiry</Badge>
                        )}
                      </span>
                      {!visa.flagged_for_expiry && (
                        <button
                          type="button"
                          disabled={pending}
                          className={`${btn} border border-rose-300 text-rose-700`}
                          onClick={() =>
                            run(
                              () => flagVisaExpiryAction(visa.visa_id),
                              reload,
                            )
                          }
                        >
                          Flag expiry
                        </button>
                      )}
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>

        <div className="space-y-6">
          <form
            className="grid grid-cols-2 gap-3"
            onSubmit={(e) => {
              e.preventDefault();
              run(
                () =>
                  recordWorkAuthAction({
                    employeeId: empId,
                    documentType: docType,
                    documentNumber: docNo,
                    issueDate: issue,
                    expiryDate: expiry,
                    effectiveFrom: effective,
                  }),
                () => {
                  setDocNo("");
                  reload();
                },
              );
            }}
          >
            <h3 className="col-span-2 text-sm font-bold">
              Record work authorisation {empId ? "" : "(select an employee)"}
            </h3>
            <input
              className={field}
              placeholder="Document type"
              value={docType}
              onChange={(e) => setDocType(e.target.value)}
            />
            <input
              className={field}
              placeholder="Document number"
              value={docNo}
              onChange={(e) => setDocNo(e.target.value)}
            />
            <label className="text-xs text-slate-500">
              Issue date
              <input
                className={field}
                type="date"
                value={issue}
                onChange={(e) => setIssue(e.target.value)}
              />
            </label>
            <label className="text-xs text-slate-500">
              Expiry date (optional)
              <input
                className={field}
                type="date"
                value={expiry}
                onChange={(e) => setExpiry(e.target.value)}
              />
            </label>
            <label className="col-span-2 text-xs text-slate-500">
              Effective from
              <input
                className={field}
                type="date"
                value={effective}
                onChange={(e) => setEffective(e.target.value)}
              />
            </label>
            <button
              type="submit"
              disabled={pending || !empId}
              className={submit}
            >
              Record work authorisation
            </button>
          </form>

          <form
            className="grid grid-cols-2 gap-3"
            onSubmit={(e) => {
              e.preventDefault();
              run(
                () =>
                  recordVisaAction({
                    employeeId: empId,
                    visaType,
                    issuingCountry: country,
                    expirationDate: visaExp,
                    gracePeriodDays: Number(grace),
                  }),
                () => {
                  setVisaType("");
                  reload();
                },
              );
            }}
          >
            <h3 className="col-span-2 text-sm font-bold">Record visa</h3>
            <input
              className={field}
              placeholder="Visa type, e.g. TIER_2"
              value={visaType}
              onChange={(e) => setVisaType(e.target.value)}
            />
            <input
              className={field}
              placeholder="Issuing country"
              value={country}
              onChange={(e) => setCountry(e.target.value)}
            />
            <label className="text-xs text-slate-500">
              Expiration date
              <input
                className={field}
                type="date"
                value={visaExp}
                onChange={(e) => setVisaExp(e.target.value)}
              />
            </label>
            <label className="text-xs text-slate-500">
              Grace period (days)
              <input
                className={field}
                type="number"
                min={0}
                value={grace}
                onChange={(e) => setGrace(e.target.value)}
              />
            </label>
            <button
              type="submit"
              disabled={pending || !empId}
              className={submit}
            >
              Record visa
            </button>
          </form>

          <form
            className="grid grid-cols-3 gap-3"
            onSubmit={(e) => {
              e.preventDefault();
              run(() =>
                logHoursAction({
                  employeeId: empId,
                  workDate,
                  hoursWorked: Number(hours),
                  overtimeHours: Number(overtime),
                }),
              );
            }}
          >
            <h3 className="col-span-3 text-sm font-bold">Log working hours</h3>
            <label className="text-xs text-slate-500">
              Work date
              <input
                className={field}
                type="date"
                value={workDate}
                onChange={(e) => setWorkDate(e.target.value)}
              />
            </label>
            <label className="text-xs text-slate-500">
              Hours worked
              <input
                className={field}
                type="number"
                min={0}
                max={24}
                step="0.25"
                value={hours}
                onChange={(e) => setHours(e.target.value)}
              />
            </label>
            <label className="text-xs text-slate-500">
              Overtime hours
              <input
                className={field}
                type="number"
                min={0}
                step="0.25"
                value={overtime}
                onChange={(e) => setOvertime(e.target.value)}
              />
            </label>
            <button
              type="submit"
              disabled={pending || !empId}
              className={`${submit} col-span-3`}
            >
              Log hours
            </button>
          </form>
        </div>
      </section>
    </div>
  );
}

function Line({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex justify-between gap-3">
      <dt className="text-slate-500">{label}</dt>
      <dd className="font-semibold">{value}</dd>
    </div>
  );
}
