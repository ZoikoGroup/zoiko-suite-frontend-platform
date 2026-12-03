"use client";

import { useEffect, useState, useTransition } from "react";
import { Badge } from "@/components/ui";
import type {
  Department,
  Employee,
  OrgAssignment,
  Position,
} from "@/lib/api/hr";
import {
  assignEmployeeAction,
  createPositionAction,
  loadAssignmentAction,
  loadPositionsAction,
} from "@/app/admin/hr/org-actions";
import { formatDate } from "@/lib/format";
import { humanizeCode } from "@/lib/humanize";

const field =
  "w-full rounded-lg border border-slate-200 bg-transparent px-3 py-2 text-sm dark:border-slate-700";

/** Positions per department, a create-position form, and employee assignment with a current-assignment lookup. */
export function OrgStructurePanel({
  departments,
  employees,
}: {
  departments: Department[];
  employees: Employee[];
}) {
  const [deptId, setDeptId] = useState(departments[0]?.department_id ?? "");
  const [positions, setPositions] = useState<Position[]>([]);
  const [notice, setNotice] = useState<{ ok: boolean; message: string } | null>(
    null,
  );
  const [pending, startTransition] = useTransition();

  // create position
  const [title, setTitle] = useState("");
  const [code, setCode] = useState("");
  const [level, setLevel] = useState("");
  const [maxHc, setMaxHc] = useState("1");

  // assignment
  const [empId, setEmpId] = useState("");
  const [posId, setPosId] = useState("");
  const [managerId, setManagerId] = useState("");
  const [effective, setEffective] = useState("");
  const [current, setCurrent] = useState<OrgAssignment | null | undefined>(
    undefined,
  );

  useEffect(() => {
    if (!deptId) return;
    let cancelled = false;
    loadPositionsAction(deptId).then((r) => {
      if (cancelled) return;
      if (r.ok) {
        setPositions(r.data);
        setPosId("");
      } else {
        setNotice({ ok: false, message: r.message });
      }
    });
    return () => {
      cancelled = true;
    };
  }, [deptId]);

  useEffect(() => {
    if (!empId) return;
    let cancelled = false;
    loadAssignmentAction(empId).then((r) => {
      if (cancelled) return;
      if (r.ok) setCurrent(r.data);
      else setNotice({ ok: false, message: r.message });
    });
    return () => {
      cancelled = true;
    };
  }, [empId]);

  if (departments.length === 0) {
    return (
      <p className="px-5 py-8 text-center text-sm text-slate-500">
        No department exists yet. Register a department first, then positions
        can be defined under it.
      </p>
    );
  }

  const nameFor = (id?: string | null) => {
    const e = employees.find((x) => x.employee_id === id);
    return e ? `${e.first_name} ${e.last_name}` : (id ?? "—");
  };

  return (
    <div className="space-y-6 px-5 pb-6">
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

      <div className="flex items-center gap-3">
        <label className="text-sm font-semibold" htmlFor="org-dept">
          Department
        </label>
        <select
          id="org-dept"
          value={deptId}
          onChange={(e) => setDeptId(e.target.value)}
          className={`${field} max-w-xs`}
        >
          {departments.map((d) => (
            <option key={d.department_id} value={d.department_id}>
              {d.code} — {d.name}
            </option>
          ))}
        </select>
      </div>

      <div className="grid gap-6 xl:grid-cols-2">
        <section>
          <h3 className="mb-2 text-sm font-bold">Positions</h3>
          <table className="w-full text-left text-sm">
            <thead className="bg-slate-50 text-xs text-slate-500 dark:bg-slate-800/50">
              <tr>
                <th className="px-3 py-2">Title</th>
                <th className="px-3 py-2">Code</th>
                <th className="px-3 py-2">Level</th>
                <th className="px-3 py-2">Headcount</th>
                <th className="px-3 py-2">Status</th>
              </tr>
            </thead>
            <tbody>
              {positions.length === 0 && (
                <tr>
                  <td
                    colSpan={5}
                    className="px-3 py-6 text-center text-slate-500"
                  >
                    No position in this department.
                  </td>
                </tr>
              )}
              {positions.map((p) => (
                <tr
                  key={p.position_id}
                  className="border-t border-slate-100 dark:border-slate-800"
                >
                  <td className="px-3 py-2 font-semibold">{p.title}</td>
                  <td className="px-3 py-2">{p.code}</td>
                  <td className="px-3 py-2">{p.job_level || "—"}</td>
                  <td className="px-3 py-2 tabular-nums">
                    {p.current_headcount} / {p.max_headcount}
                  </td>
                  <td className="px-3 py-2">
                    <Badge tone={p.status === "ACTIVE" ? "success" : "neutral"}>
                      {humanizeCode(p.status)}
                    </Badge>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>

          <form
            className="mt-4 grid grid-cols-2 gap-3"
            onSubmit={(e) => {
              e.preventDefault();
              startTransition(async () => {
                const r = await createPositionAction({
                  departmentId: deptId,
                  title,
                  code,
                  jobLevel: level,
                  maxHeadcount: Number(maxHc),
                });
                if (r.ok) {
                  setPositions(r.data);
                  setTitle("");
                  setCode("");
                  setLevel("");
                  setMaxHc("1");
                }
                setNotice({
                  ok: r.ok,
                  message: r.ok ? (r.message ?? "Done.") : r.message,
                });
              });
            }}
          >
            <input
              className={field}
              placeholder="Title"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
            />
            <input
              className={field}
              placeholder="Code"
              value={code}
              onChange={(e) => setCode(e.target.value)}
            />
            <input
              className={field}
              placeholder="Job level"
              value={level}
              onChange={(e) => setLevel(e.target.value)}
            />
            <input
              className={field}
              type="number"
              min={1}
              placeholder="Max headcount"
              value={maxHc}
              onChange={(e) => setMaxHc(e.target.value)}
            />
            <button
              type="submit"
              disabled={pending}
              className="col-span-2 rounded-md bg-navy-700 px-3 py-2 text-sm font-semibold text-white disabled:opacity-50"
            >
              Create position
            </button>
          </form>
        </section>

        <section>
          <h3 className="mb-2 text-sm font-bold">Assign employee</h3>
          <form
            className="grid grid-cols-2 gap-3"
            onSubmit={(e) => {
              e.preventDefault();
              startTransition(async () => {
                const r = await assignEmployeeAction({
                  employeeId: empId,
                  departmentId: deptId,
                  positionId: posId,
                  managerEmployeeId: managerId,
                  effectiveFrom: effective,
                });
                if (r.ok) setCurrent(r.data);
                setNotice({
                  ok: r.ok,
                  message: r.ok ? (r.message ?? "Done.") : r.message,
                });
              });
            }}
          >
            <select
              className={field}
              value={empId}
              onChange={(e) => setEmpId(e.target.value)}
            >
              <option value="">Employee…</option>
              {employees.map((e) => (
                <option key={e.employee_id} value={e.employee_id}>
                  {e.first_name} {e.last_name}
                </option>
              ))}
            </select>
            <select
              className={field}
              value={posId}
              onChange={(e) => setPosId(e.target.value)}
            >
              <option value="">Position in this department…</option>
              {positions.map((p) => (
                <option key={p.position_id} value={p.position_id}>
                  {p.title} ({p.code})
                </option>
              ))}
            </select>
            <select
              className={field}
              value={managerId}
              onChange={(e) => setManagerId(e.target.value)}
            >
              <option value="">Manager (optional)…</option>
              {employees
                .filter((e) => e.employee_id !== empId)
                .map((e) => (
                  <option key={e.employee_id} value={e.employee_id}>
                    {e.first_name} {e.last_name}
                  </option>
                ))}
            </select>
            <input
              className={field}
              type="date"
              aria-label="Effective from"
              value={effective}
              onChange={(e) => setEffective(e.target.value)}
            />
            <button
              type="submit"
              disabled={pending}
              className="col-span-2 rounded-md bg-navy-700 px-3 py-2 text-sm font-semibold text-white disabled:opacity-50"
            >
              Assign
            </button>
          </form>

          {empId && (
            <div className="mt-4 rounded-lg bg-slate-50 p-3 text-sm dark:bg-slate-800/40">
              <p className="mb-1 text-xs font-semibold text-slate-500">
                Current assignment
              </p>
              {current === undefined && (
                <p className="text-slate-500">Loading…</p>
              )}
              {current === null && (
                <p className="text-slate-500">
                  This worker has no assignment yet.
                </p>
              )}
              {current && (
                <dl className="space-y-1">
                  <Line
                    label="Department"
                    value={current.department_name || current.department_id}
                  />
                  <Line
                    label="Position"
                    value={current.position_title || current.position_id}
                  />
                  <Line
                    label="Manager"
                    value={nameFor(current.manager_employee_id)}
                  />
                  <Line
                    label="Effective from"
                    value={formatDate(current.effective_from)}
                  />
                  <Line label="Status" value={humanizeCode(current.status)} />
                </dl>
              )}
            </div>
          )}
        </section>
      </div>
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
