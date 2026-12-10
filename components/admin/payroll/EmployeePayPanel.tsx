"use client";

import { useState, useTransition } from "react";
import { Badge } from "@/components/ui";
import type { BenefitPlan, CompensationStructure } from "@/lib/api/payroll";
import {
  approveBonusAction,
  cancelElectionAction,
  createPlanAction,
  enrollAction,
  grantBonusAction,
  loadEmployeePayAction,
  reviseWageAction,
  type EmployeePay,
  type PayActionState,
} from "@/app/admin/payroll/people-pay-actions";
import { formatDate } from "@/lib/format";
import { humanizeCode } from "@/lib/humanize";

type Read<T> = { ok: true; data: T } | { ok: false; message: string };
export type PayEmployee = { id: string; name: string };

const field =
  "w-full rounded-lg border border-slate-200 bg-transparent px-3 py-2 text-sm dark:border-slate-700";
const btn =
  "rounded-lg bg-navy-900 px-3 py-2 text-sm font-semibold text-white disabled:opacity-50";
const num = (v: number) =>
  v.toLocaleString("en-GB", { maximumFractionDigits: 2 });
const today = () => new Date().toISOString().slice(0, 10);
const REVISION_TYPES = ["MERIT", "PROMOTION", "ADJUSTMENT", "COLA", "MARKET"];
const BONUS_TYPES = ["PERFORMANCE", "ANNUAL", "SIGNING", "RETENTION"];
const COVERAGE = [
  "EMPLOYEE_ONLY",
  "EMPLOYEE_PLUS_SPOUSE",
  "EMPLOYEE_PLUS_FAMILY",
];
const PLAN_TYPES = [
  "HEALTH_INSURANCE",
  "DENTAL",
  "VISION",
  "RETIREMENT_401K",
  "HSA",
  "LIFE_INSURANCE",
];

function Labelled({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <label className="block text-xs text-slate-500">
      {label}
      <div className="mt-1">{children}</div>
    </label>
  );
}

/**
 * Compensation and benefits for one employee. The services only serve wage
 * history, bonuses and elections per employee, so the console picks an employee
 * first and reads on demand rather than listing the whole workforce.
 */
export function EmployeePayPanel({
  mode,
  employees,
  structures,
  plans,
}: {
  mode: "compensation" | "benefits";
  employees: PayEmployee[];
  structures: Read<CompensationStructure[]>;
  plans: Read<BenefitPlan[]>;
}) {
  const [pending, startTransition] = useTransition();
  const [notice, setNotice] = useState<PayActionState | null>(null);
  const [employeeId, setEmployeeId] = useState("");
  const [pay, setPay] = useState<EmployeePay | { error: string } | null>(null);

  function reload(id: string) {
    startTransition(async () => setPay(await loadEmployeePayAction(id)));
  }
  function choose(id: string) {
    setEmployeeId(id);
    setPay(null);
    setNotice(null);
    if (id) reload(id);
  }
  const act = (fn: () => Promise<PayActionState>, after?: () => void) =>
    startTransition(async () => {
      const r = await fn();
      setNotice(r);
      if (r.ok) {
        after?.();
        if (employeeId) setPay(await loadEmployeePayAction(employeeId));
      }
    });

  const [wage, setWage] = useState({
    payType: "SALARY",
    amount: "",
    currency: "GBP",
    effectiveFrom: today(),
    reason: "",
    revisionType: "MERIT",
  });
  const [bonus, setBonus] = useState({
    bonusType: "PERFORMANCE",
    amount: "",
    currency: "GBP",
    grantDate: today(),
    notes: "",
  });
  const [approveNote, setApproveNote] = useState("");
  const [enrol, setEnrol] = useState({
    planId: "",
    coverageLevel: "EMPLOYEE_ONLY",
    effectiveFrom: today(),
    contribution: "",
  });
  const [plan, setPlan] = useState({
    name: "",
    planType: "HEALTH_INSURANCE",
    providerName: "",
    taxTreatment: "PRE_TAX",
    currency: "GBP",
    employerPct: "",
  });

  const data = pay && !("error" in pay) ? pay : null;
  const planName = (id: string) =>
    (plans.ok ? plans.data.find((p) => p.plan_id === id)?.name : undefined) ??
    id.slice(0, 8);

  return (
    <div className="space-y-6 p-5">
      {notice && (
        <p
          className={`rounded-lg px-3 py-2 text-sm ${notice.ok ? "bg-emerald-50 text-emerald-700" : "bg-rose-50 text-rose-700"}`}
        >
          {notice.message}
        </p>
      )}

      {mode === "benefits" && (
        <section className="rounded-lg border border-slate-100 p-4 dark:border-slate-800">
          <h3 className="mb-3 text-sm font-bold">Benefit plans</h3>
          {!plans.ok ? (
            <p className="text-sm text-slate-500">
              Plans could not be read from benefits-svc.
            </p>
          ) : plans.data.length === 0 ? (
            <p className="text-sm text-slate-500">
              No benefit plan is recorded yet. Create one below.
            </p>
          ) : (
            <table className="mb-4 w-full text-sm">
              <thead className="text-left text-xs text-slate-500">
                <tr>
                  <th className="py-1">Plan</th>
                  <th>Type</th>
                  <th>Provider</th>
                  <th>Tax</th>
                  <th>Employer %</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {plans.data.map((p) => (
                  <tr
                    key={p.plan_id}
                    className="border-t border-slate-100 dark:border-slate-800"
                  >
                    <td className="py-2 font-medium">{p.name}</td>
                    <td>{humanizeCode(p.plan_type)}</td>
                    <td>{p.provider_name}</td>
                    <td>{humanizeCode(p.deduction_tax_treatment)}</td>
                    <td>{p.employer_contribution_pct}%</td>
                    <td>{humanizeCode(p.status)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          <div className="grid gap-3 md:grid-cols-6">
            <Labelled label="Plan name">
              <input
                className={field}
                value={plan.name}
                onChange={(e) => setPlan({ ...plan, name: e.target.value })}
              />
            </Labelled>
            <Labelled label="Type">
              <select
                className={field}
                value={plan.planType}
                onChange={(e) => setPlan({ ...plan, planType: e.target.value })}
              >
                {PLAN_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {humanizeCode(t)}
                  </option>
                ))}
              </select>
            </Labelled>
            <Labelled label="Provider">
              <input
                className={field}
                value={plan.providerName}
                onChange={(e) =>
                  setPlan({ ...plan, providerName: e.target.value })
                }
              />
            </Labelled>
            <Labelled label="Deduction">
              <select
                className={field}
                value={plan.taxTreatment}
                onChange={(e) =>
                  setPlan({ ...plan, taxTreatment: e.target.value })
                }
              >
                <option value="PRE_TAX">Pre-tax</option>
                <option value="POST_TAX">Post-tax</option>
              </select>
            </Labelled>
            <Labelled label="Currency / employer %">
              <div className="flex gap-1">
                <input
                  className={field}
                  maxLength={3}
                  value={plan.currency}
                  onChange={(e) =>
                    setPlan({ ...plan, currency: e.target.value })
                  }
                />
                <input
                  className={field}
                  inputMode="decimal"
                  placeholder="%"
                  value={plan.employerPct}
                  onChange={(e) =>
                    setPlan({ ...plan, employerPct: e.target.value })
                  }
                />
              </div>
            </Labelled>
            <div className="flex items-end">
              <button
                type="button"
                className={btn}
                disabled={pending}
                onClick={() => act(() => createPlanAction(plan))}
              >
                Create plan
              </button>
            </div>
          </div>
        </section>
      )}

      {mode === "compensation" && (
        <section>
          <h3 className="mb-2 text-sm font-bold">Pay structures</h3>
          {!structures.ok ? (
            <p className="text-sm text-slate-500">
              Structures could not be read from compensation-svc.
            </p>
          ) : structures.data.length === 0 ? (
            <p className="text-sm text-slate-500">
              No compensation structure is recorded.
            </p>
          ) : (
            <table className="w-full text-sm">
              <thead className="text-left text-xs text-slate-500">
                <tr>
                  <th className="py-1">Name</th>
                  <th>Pay type</th>
                  <th>Range</th>
                  <th>Overtime</th>
                  <th>Grade</th>
                </tr>
              </thead>
              <tbody>
                {structures.data.map((s) => (
                  <tr
                    key={s.structure_id}
                    className="border-t border-slate-100 dark:border-slate-800"
                  >
                    <td className="py-2 font-medium">{s.name}</td>
                    <td>{humanizeCode(s.pay_type)}</td>
                    <td>
                      {s.currency} {num(s.min_amount)} – {num(s.max_amount)}
                    </td>
                    <td>{s.overtime_multiplier}×</td>
                    <td>{s.grade_code ?? "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>
      )}

      <section className="rounded-lg border border-slate-100 p-4 dark:border-slate-800">
        <div className="flex flex-wrap items-end gap-3">
          <Labelled label="Employee">
            <select
              className={`${field} w-72`}
              value={employeeId}
              onChange={(e) => choose(e.target.value)}
            >
              <option value="">Choose an employee…</option>
              {employees.map((e) => (
                <option key={e.id} value={e.id}>
                  {e.name}
                </option>
              ))}
            </select>
          </Labelled>
          {pending && (
            <span className="pb-2 text-xs text-slate-400">Working…</span>
          )}
        </div>
        {pay && "error" in pay && (
          <p className="mt-3 text-sm text-rose-700">{pay.error}</p>
        )}
        {data && data.notes.length > 0 && (
          <p className="mt-3 text-xs text-slate-500">
            Some sections could not be read: {data.notes.join(" · ")}
          </p>
        )}
        {employees.length === 0 && (
          <p className="mt-3 text-sm text-slate-500">
            No employee could be read from employee-master-svc.
          </p>
        )}
      </section>

      {employeeId && data && mode === "compensation" && (
        <>
          <section className="grid gap-6 lg:grid-cols-2">
            <div>
              <h3 className="mb-2 text-sm font-bold">Wage history</h3>
              {data.wages == null ? (
                <p className="text-sm text-slate-500">
                  Wage history could not be read.
                </p>
              ) : data.wages.length === 0 ? (
                <p className="text-sm text-slate-500">
                  No wage revision recorded for this employee.
                </p>
              ) : (
                <ul className="space-y-1.5 text-sm">
                  {data.wages.map((w) => (
                    <li
                      key={w.revision_id}
                      className="flex flex-wrap justify-between gap-2 border-t border-slate-100 pt-1.5 dark:border-slate-800"
                    >
                      <span>
                        {w.currency} {num(w.amount)}{" "}
                        <span className="text-xs text-slate-400">
                          {humanizeCode(w.pay_type)}
                        </span>
                      </span>
                      <span className="text-xs text-slate-500">
                        from {formatDate(w.effective_from)} ·{" "}
                        {humanizeCode(w.status)}
                        {w.revision_type
                          ? ` · ${humanizeCode(w.revision_type)}`
                          : ""}
                      </span>
                      <span className="w-full text-xs text-slate-400">
                        {w.reason}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
            <div>
              <h3 className="mb-2 text-sm font-bold">Revise wage</h3>
              <div className="grid grid-cols-2 gap-3">
                <Labelled label="Pay type">
                  <select
                    className={field}
                    value={wage.payType}
                    onChange={(e) =>
                      setWage({ ...wage, payType: e.target.value })
                    }
                  >
                    <option value="SALARY">Salary</option>
                    <option value="HOURLY">Hourly</option>
                  </select>
                </Labelled>
                <Labelled label="Revision type">
                  <select
                    className={field}
                    value={wage.revisionType}
                    onChange={(e) =>
                      setWage({ ...wage, revisionType: e.target.value })
                    }
                  >
                    {REVISION_TYPES.map((t) => (
                      <option key={t} value={t}>
                        {humanizeCode(t)}
                      </option>
                    ))}
                  </select>
                </Labelled>
                <Labelled label="Amount">
                  <input
                    className={field}
                    inputMode="decimal"
                    value={wage.amount}
                    onChange={(e) =>
                      setWage({ ...wage, amount: e.target.value })
                    }
                  />
                </Labelled>
                <Labelled label="Currency">
                  <input
                    className={field}
                    maxLength={3}
                    value={wage.currency}
                    onChange={(e) =>
                      setWage({ ...wage, currency: e.target.value })
                    }
                  />
                </Labelled>
                <Labelled label="Effective from">
                  <input
                    className={field}
                    type="date"
                    value={wage.effectiveFrom}
                    onChange={(e) =>
                      setWage({ ...wage, effectiveFrom: e.target.value })
                    }
                  />
                </Labelled>
                <Labelled label="Reason (required)">
                  <input
                    className={field}
                    value={wage.reason}
                    onChange={(e) =>
                      setWage({ ...wage, reason: e.target.value })
                    }
                  />
                </Labelled>
              </div>
              <button
                type="button"
                className={`${btn} mt-3`}
                disabled={pending}
                onClick={() =>
                  act(
                    () => reviseWageAction({ employeeId, ...wage }),
                    () => setWage({ ...wage, amount: "", reason: "" }),
                  )
                }
              >
                Save revision
              </button>
            </div>
          </section>

          <section className="grid gap-6 lg:grid-cols-2">
            <div>
              <h3 className="mb-2 text-sm font-bold">Bonuses</h3>
              {data.bonuses == null ? (
                <p className="text-sm text-slate-500">
                  Bonuses could not be read.
                </p>
              ) : data.bonuses.length === 0 ? (
                <p className="text-sm text-slate-500">
                  No bonus granted to this employee.
                </p>
              ) : (
                <ul className="space-y-2 text-sm">
                  {data.bonuses.map((b) => (
                    <li
                      key={b.grant_id}
                      className="border-t border-slate-100 pt-2 dark:border-slate-800"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span>
                          {b.currency} {num(b.amount)}{" "}
                          <span className="text-xs text-slate-400">
                            {humanizeCode(b.bonus_type)}
                          </span>
                        </span>
                        <Badge
                          tone={
                            b.status === "APPROVED" || b.status === "PAID"
                              ? "success"
                              : b.status === "CANCELLED"
                                ? "neutral"
                                : "warning"
                          }
                        >
                          {humanizeCode(b.status)}
                        </Badge>
                      </div>
                      <p className="text-xs text-slate-400">
                        Granted {formatDate(b.grant_date)}
                      </p>
                      {b.status === "PENDING" && (
                        <div className="mt-1.5 flex gap-2">
                          <input
                            className={field}
                            placeholder="Approval note (optional)"
                            value={approveNote}
                            onChange={(e) => setApproveNote(e.target.value)}
                          />
                          <button
                            type="button"
                            className={btn}
                            disabled={pending}
                            onClick={() =>
                              act(
                                () =>
                                  approveBonusAction(b.grant_id, approveNote),
                                () => setApproveNote(""),
                              )
                            }
                          >
                            Approve
                          </button>
                        </div>
                      )}
                    </li>
                  ))}
                </ul>
              )}
              <p className="mt-2 text-xs text-slate-400">
                The service may refuse approval by the person who granted the
                bonus; its reason is shown above.
              </p>
            </div>
            <div>
              <h3 className="mb-2 text-sm font-bold">Grant bonus</h3>
              <div className="grid grid-cols-2 gap-3">
                <Labelled label="Type">
                  <select
                    className={field}
                    value={bonus.bonusType}
                    onChange={(e) =>
                      setBonus({ ...bonus, bonusType: e.target.value })
                    }
                  >
                    {BONUS_TYPES.map((t) => (
                      <option key={t} value={t}>
                        {humanizeCode(t)}
                      </option>
                    ))}
                  </select>
                </Labelled>
                <Labelled label="Grant date">
                  <input
                    className={field}
                    type="date"
                    value={bonus.grantDate}
                    onChange={(e) =>
                      setBonus({ ...bonus, grantDate: e.target.value })
                    }
                  />
                </Labelled>
                <Labelled label="Amount">
                  <input
                    className={field}
                    inputMode="decimal"
                    value={bonus.amount}
                    onChange={(e) =>
                      setBonus({ ...bonus, amount: e.target.value })
                    }
                  />
                </Labelled>
                <Labelled label="Currency">
                  <input
                    className={field}
                    maxLength={3}
                    value={bonus.currency}
                    onChange={(e) =>
                      setBonus({ ...bonus, currency: e.target.value })
                    }
                  />
                </Labelled>
              </div>
              <Labelled label="Notes (optional)">
                <input
                  className={field}
                  value={bonus.notes}
                  onChange={(e) =>
                    setBonus({ ...bonus, notes: e.target.value })
                  }
                />
              </Labelled>
              <button
                type="button"
                className={`${btn} mt-3`}
                disabled={pending}
                onClick={() =>
                  act(
                    () => grantBonusAction({ employeeId, ...bonus }),
                    () => setBonus({ ...bonus, amount: "", notes: "" }),
                  )
                }
              >
                Grant bonus
              </button>
            </div>
          </section>
        </>
      )}

      {employeeId && data && mode === "benefits" && (
        <section className="grid gap-6 lg:grid-cols-2">
          <div className="space-y-4">
            <div>
              <h3 className="mb-2 text-sm font-bold">Payroll deductions</h3>
              {data.deductions == null ? (
                <p className="text-sm text-slate-500">
                  The deduction summary could not be read.
                </p>
              ) : (
                <dl className="grid grid-cols-2 gap-x-3 gap-y-1.5 text-sm">
                  <dt className="text-slate-500">Pre-tax</dt>
                  <dd>
                    {data.deductions.currency}{" "}
                    {num(data.deductions.pre_tax_deduction_total)}
                  </dd>
                  <dt className="text-slate-500">Post-tax</dt>
                  <dd>
                    {data.deductions.currency}{" "}
                    {num(data.deductions.post_tax_deduction_total)}
                  </dd>
                  <dt className="text-slate-500">Employer contribution</dt>
                  <dd>
                    {data.deductions.currency}{" "}
                    {num(data.deductions.employer_contribution_total)}
                  </dd>
                  <dt className="text-slate-500">Active elections</dt>
                  <dd>{data.deductions.elections_count}</dd>
                </dl>
              )}
            </div>
            <div>
              <h3 className="mb-2 text-sm font-bold">Elections</h3>
              {data.elections == null ? (
                <p className="text-sm text-slate-500">
                  Elections could not be read.
                </p>
              ) : data.elections.length === 0 ? (
                <p className="text-sm text-slate-500">
                  This employee is not enrolled in any plan.
                </p>
              ) : (
                <ul className="space-y-2 text-sm">
                  {data.elections.map((el) => (
                    <li
                      key={el.election_id}
                      className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-2 dark:border-slate-800"
                    >
                      <span>
                        {planName(el.plan_id)}{" "}
                        <span className="text-xs text-slate-400">
                          {humanizeCode(el.coverage_level)}
                        </span>
                      </span>
                      <span className="text-xs text-slate-500">
                        from {formatDate(el.effective_from)} · employee{" "}
                        {num(el.employee_contribution_amount)} · employer{" "}
                        {num(el.employer_contribution_amount)}
                      </span>
                      {el.status === "ACTIVE" ? (
                        <button
                          type="button"
                          disabled={pending}
                          className="text-xs font-semibold text-rose-600 disabled:opacity-50"
                          onClick={() => {
                            if (
                              window.confirm(
                                "Cancel this election? Payroll stops deducting it.",
                              )
                            )
                              act(() => cancelElectionAction(el.election_id));
                          }}
                        >
                          Cancel
                        </button>
                      ) : (
                        <Badge tone="neutral">{humanizeCode(el.status)}</Badge>
                      )}
                    </li>
                  ))}
                </ul>
              )}
              <p className="mt-2 text-xs text-slate-400">
                To change coverage, cancel the election and enrol again.
              </p>
            </div>
          </div>
          <div>
            <h3 className="mb-2 text-sm font-bold">Enrol in a plan</h3>
            <div className="grid grid-cols-2 gap-3">
              <Labelled label="Plan">
                <select
                  className={field}
                  value={enrol.planId}
                  onChange={(e) =>
                    setEnrol({ ...enrol, planId: e.target.value })
                  }
                >
                  <option value="">Choose a plan…</option>
                  {(plans.ok ? plans.data : [])
                    .filter((p) => p.status === "ACTIVE")
                    .map((p) => (
                      <option key={p.plan_id} value={p.plan_id}>
                        {p.name}
                      </option>
                    ))}
                </select>
              </Labelled>
              <Labelled label="Coverage">
                <select
                  className={field}
                  value={enrol.coverageLevel}
                  onChange={(e) =>
                    setEnrol({ ...enrol, coverageLevel: e.target.value })
                  }
                >
                  {COVERAGE.map((c) => (
                    <option key={c} value={c}>
                      {humanizeCode(c)}
                    </option>
                  ))}
                </select>
              </Labelled>
              <Labelled label="Effective from">
                <input
                  className={field}
                  type="date"
                  value={enrol.effectiveFrom}
                  onChange={(e) =>
                    setEnrol({ ...enrol, effectiveFrom: e.target.value })
                  }
                />
              </Labelled>
              <Labelled label="Employee contribution (optional)">
                <input
                  className={field}
                  inputMode="decimal"
                  value={enrol.contribution}
                  onChange={(e) =>
                    setEnrol({ ...enrol, contribution: e.target.value })
                  }
                />
              </Labelled>
            </div>
            <button
              type="button"
              className={`${btn} mt-3`}
              disabled={pending}
              onClick={() =>
                act(
                  () => enrollAction({ employeeId, ...enrol }),
                  () => setEnrol({ ...enrol, planId: "", contribution: "" }),
                )
              }
            >
              Enrol employee
            </button>
          </div>
        </section>
      )}
    </div>
  );
}
