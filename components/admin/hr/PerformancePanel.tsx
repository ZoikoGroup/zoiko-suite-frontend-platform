"use client";

import { Fragment, useState, useTransition } from "react";
import { Badge } from "@/components/ui";
import type { Employee, ReviewCycle, ReviewRecord } from "@/lib/api/hr";
import {
  closeCycleAction,
  completeReviewAction,
  createCycleAction,
  createReviewAction,
  submitReviewAction,
  type PerformanceActionState,
} from "@/app/admin/hr/performance-actions";
import { nameOf } from "@/lib/hr-workspace";
import { formatDate } from "@/lib/format";
import { humanizeCode } from "@/lib/humanize";

const field =
  "w-full rounded-lg border border-slate-200 bg-transparent px-3 py-2 text-sm dark:border-slate-700";
const btn = "rounded-md px-2.5 py-1 text-xs font-semibold disabled:opacity-50";

const REVIEW_TONE = {
  DRAFT: "warning",
  SUBMITTED: "info",
  COMPLETED: "success",
} as const;

/** Review cycles and per-employee review records: open/close cycles, assign, submit (rating + comments), complete. */
export function PerformancePanel({
  cycles,
  reviews,
  employees,
  principalId,
}: {
  cycles: ReviewCycle[];
  reviews: ReviewRecord[];
  employees: Employee[];
  principalId: string;
}) {
  const [pending, startTransition] = useTransition();
  const [notice, setNotice] = useState<PerformanceActionState | null>(null);
  const run = (fn: () => Promise<PerformanceActionState>, after?: () => void) =>
    startTransition(async () => {
      const r = await fn();
      setNotice(r);
      if (r.ok) after?.();
    });

  const [cName, setCName] = useState("");
  const [cStart, setCStart] = useState("");
  const [cEnd, setCEnd] = useState("");

  const openCycles = cycles.filter((c) => c.status === "OPEN");
  const [rCycle, setRCycle] = useState("");
  const [rEmp, setREmp] = useState("");
  const [rReviewer, setRReviewer] = useState("");

  const [filterCycle, setFilterCycle] = useState("all");
  const [drafting, setDrafting] = useState<string | null>(null);
  const [rating, setRating] = useState("3");
  const [comments, setComments] = useState("");

  const cycleName = (id: string) =>
    cycles.find((c) => c.cycle_id === id)?.cycle_name ?? id.slice(0, 8);
  const shown = reviews.filter(
    (r) => filterCycle === "all" || r.cycle_id === filterCycle,
  );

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

      <div className="grid gap-6 xl:grid-cols-2">
        <section>
          <h3 className="mb-2 text-sm font-bold">Review cycles</h3>
          <table className="w-full text-left text-sm">
            <thead className="bg-slate-50 text-xs text-slate-500 dark:bg-slate-800/50">
              <tr>
                <th className="px-3 py-2">Cycle</th>
                <th className="px-3 py-2">Period</th>
                <th className="px-3 py-2">Status</th>
                <th className="px-3 py-2 text-right">Action</th>
              </tr>
            </thead>
            <tbody>
              {cycles.length === 0 && (
                <tr>
                  <td
                    colSpan={4}
                    className="px-3 py-6 text-center text-slate-500"
                  >
                    No review cycle yet.
                  </td>
                </tr>
              )}
              {cycles.map((c) => (
                <tr
                  key={c.cycle_id}
                  className="border-t border-slate-100 dark:border-slate-800"
                >
                  <td className="px-3 py-2 font-semibold">{c.cycle_name}</td>
                  <td className="px-3 py-2">
                    {formatDate(c.period_start)} – {formatDate(c.period_end)}
                  </td>
                  <td className="px-3 py-2">
                    <Badge tone={c.status === "OPEN" ? "success" : "neutral"}>
                      {humanizeCode(c.status)}
                    </Badge>
                  </td>
                  <td className="px-3 py-2 text-right">
                    {c.status === "OPEN" ? (
                      <button
                        type="button"
                        disabled={pending}
                        className={`${btn} border border-slate-300 dark:border-slate-600`}
                        onClick={() => run(() => closeCycleAction(c.cycle_id))}
                      >
                        Close
                      </button>
                    ) : (
                      "—"
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>

          <form
            className="mt-4 grid grid-cols-2 gap-3"
            onSubmit={(e) => {
              e.preventDefault();
              run(
                () =>
                  createCycleAction({
                    name: cName,
                    periodStart: cStart,
                    periodEnd: cEnd,
                  }),
                () => {
                  setCName("");
                  setCStart("");
                  setCEnd("");
                },
              );
            }}
          >
            <input
              className={`${field} col-span-2`}
              placeholder="Cycle name, e.g. H2 2026"
              value={cName}
              onChange={(e) => setCName(e.target.value)}
            />
            <input
              className={field}
              type="date"
              aria-label="Period start"
              value={cStart}
              onChange={(e) => setCStart(e.target.value)}
            />
            <input
              className={field}
              type="date"
              aria-label="Period end"
              value={cEnd}
              onChange={(e) => setCEnd(e.target.value)}
            />
            <button
              type="submit"
              disabled={pending}
              className="col-span-2 rounded-md bg-navy-700 px-3 py-2 text-sm font-semibold text-white disabled:opacity-50"
            >
              Open review cycle
            </button>
          </form>
        </section>

        <section>
          <h3 className="mb-2 text-sm font-bold">Start a review</h3>
          {openCycles.length === 0 ? (
            <p className="text-sm text-slate-500">
              Open a review cycle first; reviews can only be created in an open
              cycle.
            </p>
          ) : (
            <form
              className="grid grid-cols-2 gap-3"
              onSubmit={(e) => {
                e.preventDefault();
                run(
                  () =>
                    createReviewAction({
                      cycleId: rCycle,
                      employeeId: rEmp,
                      reviewerPrincipalId: rReviewer,
                    }),
                  () => {
                    setREmp("");
                    setRReviewer("");
                  },
                );
              }}
            >
              <select
                className={field}
                value={rCycle}
                onChange={(e) => setRCycle(e.target.value)}
              >
                <option value="">Open cycle…</option>
                {openCycles.map((c) => (
                  <option key={c.cycle_id} value={c.cycle_id}>
                    {c.cycle_name}
                  </option>
                ))}
              </select>
              <select
                className={field}
                value={rEmp}
                onChange={(e) => setREmp(e.target.value)}
              >
                <option value="">Employee…</option>
                {employees.map((e) => (
                  <option key={e.employee_id} value={e.employee_id}>
                    {e.first_name} {e.last_name}
                  </option>
                ))}
              </select>
              <input
                className={`${field} col-span-2`}
                placeholder={`Reviewer principal id (blank = you: ${principalId.slice(0, 8)}…)`}
                value={rReviewer}
                onChange={(e) => setRReviewer(e.target.value)}
              />
              <button
                type="submit"
                disabled={pending}
                className="col-span-2 rounded-md bg-navy-700 px-3 py-2 text-sm font-semibold text-white disabled:opacity-50"
              >
                Create review record
              </button>
            </form>
          )}
        </section>
      </div>

      <section>
        <div className="mb-2 flex items-center justify-between">
          <h3 className="text-sm font-bold">Review records</h3>
          <select
            className={`${field} max-w-xs`}
            value={filterCycle}
            onChange={(e) => setFilterCycle(e.target.value)}
            aria-label="Filter by cycle"
          >
            <option value="all">All cycles</option>
            {cycles.map((c) => (
              <option key={c.cycle_id} value={c.cycle_id}>
                {c.cycle_name}
              </option>
            ))}
          </select>
        </div>
        <table className="w-full text-left text-sm">
          <thead className="bg-slate-50 text-xs text-slate-500 dark:bg-slate-800/50">
            <tr>
              <th className="px-3 py-2">Worker</th>
              <th className="px-3 py-2">Cycle</th>
              <th className="px-3 py-2">Rating</th>
              <th className="px-3 py-2">Status</th>
              <th className="px-3 py-2 text-right">Next step</th>
            </tr>
          </thead>
          <tbody>
            {shown.length === 0 && (
              <tr>
                <td
                  colSpan={5}
                  className="px-3 py-6 text-center text-slate-500"
                >
                  No review record.
                </td>
              </tr>
            )}
            {shown.map((r) => (
              <Fragment key={r.review_id}>
                <tr className="border-t border-slate-100 dark:border-slate-800">
                  <td className="px-3 py-2 font-semibold">
                    {nameOf(employees, r.employee_id)}
                  </td>
                  <td className="px-3 py-2">{cycleName(r.cycle_id)}</td>
                  <td className="px-3 py-2 tabular-nums">
                    {r.rating != null ? `${r.rating} / 5` : "—"}
                  </td>
                  <td className="px-3 py-2">
                    <Badge tone={REVIEW_TONE[r.status] ?? "neutral"}>
                      {humanizeCode(r.status)}
                    </Badge>
                  </td>
                  <td className="px-3 py-2 text-right">
                    {r.status === "DRAFT" && (
                      <button
                        type="button"
                        disabled={pending}
                        className={`${btn} bg-navy-700 text-white`}
                        onClick={() => {
                          setDrafting(
                            drafting === r.review_id ? null : r.review_id,
                          );
                          setRating("3");
                          setComments("");
                        }}
                      >
                        {drafting === r.review_id ? "Cancel" : "Submit…"}
                      </button>
                    )}
                    {r.status === "SUBMITTED" && (
                      <button
                        type="button"
                        disabled={pending}
                        className={`${btn} bg-emerald-600 text-white`}
                        onClick={() =>
                          run(() => completeReviewAction(r.review_id))
                        }
                      >
                        Complete
                      </button>
                    )}
                    {r.status === "COMPLETED" && "—"}
                  </td>
                </tr>
                {drafting === r.review_id && (
                  <tr>
                    <td
                      colSpan={5}
                      className="bg-slate-50 px-3 py-3 dark:bg-slate-800/40"
                    >
                      <div className="flex flex-wrap items-center gap-3">
                        <select
                          className={`${field} w-28`}
                          aria-label="Rating"
                          value={rating}
                          onChange={(e) => setRating(e.target.value)}
                        >
                          {[1, 2, 3, 4, 5].map((n) => (
                            <option key={n} value={n}>
                              {n} / 5
                            </option>
                          ))}
                        </select>
                        <input
                          className={`${field} min-w-60 flex-1`}
                          placeholder="Comments (required)"
                          value={comments}
                          onChange={(e) => setComments(e.target.value)}
                        />
                        <button
                          type="button"
                          disabled={pending}
                          className={`${btn} bg-navy-700 text-white`}
                          onClick={() =>
                            run(
                              () =>
                                submitReviewAction(
                                  r.review_id,
                                  Number(rating),
                                  comments,
                                ),
                              () => setDrafting(null),
                            )
                          }
                        >
                          Submit review
                        </button>
                      </div>
                    </td>
                  </tr>
                )}
              </Fragment>
            ))}
          </tbody>
        </table>
      </section>
    </div>
  );
}
