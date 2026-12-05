"use client";

import { useState } from "react";
import { AlertTriangle, CalendarClock, UserCheck, Users } from "lucide-react";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  StatCard,
} from "@/components/ui";
import type {
  CompositionBy,
  CompositionRow,
  Lifecycle,
  Summary,
} from "@/lib/hr-console";

function n(v: number | null): string {
  return v == null ? "—" : v.toLocaleString("en-GB");
}

const COMPOSITION_COLOUR = [
  "bg-navy-600",
  "bg-teal-600",
  "bg-violet-500",
  "bg-gold-500",
  "bg-rose-400",
  "bg-slate-400",
];

/**
 * Spec regions C, D and E: four action-oriented cards, workforce composition
 * and employee lifecycle. A null input means that service could not be read;
 * it shows "—", never zero.
 */
export function HrOverview({
  summary,
  lifecycle,
  byDepartment,
  byType,
  asOfLabel,
}: {
  summary: Summary;
  lifecycle: Lifecycle | null;
  byDepartment: { rows: CompositionRow[]; total: number } | null;
  byType: { rows: CompositionRow[]; total: number } | null;
  asOfLabel: string;
}) {
  const [by, setBy] = useState<CompositionBy>("department");
  const comp = by === "department" ? byDepartment : byType;
  const unclassified = comp?.rows.find((r) => r.label === "Unclassified");
  const max = Math.max(1, ...(comp?.rows.map((r) => r.count) ?? [1]));

  const lifeRows = lifecycle
    ? [
        { label: "Active", count: lifecycle.active },
        { label: "Onboarding", count: lifecycle.onboarding },
        { label: "Exiting", count: lifecycle.exiting },
        { label: "Other status", count: lifecycle.other },
      ]
    : [];
  const lifeMax = Math.max(1, ...lifeRows.map((r) => r.count));

  return (
    <>
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label="Active employees"
          value={n(summary.activeEmployees)}
          icon={Users}
          tone="navy"
          helper={
            summary.population != null
              ? `of ${n(summary.population)} on record · ${asOfLabel}`
              : "employee-master-svc unavailable"
          }
        />
        <StatCard
          label="Onboarding"
          value={n(summary.onboarding)}
          icon={UserCheck}
          tone="emerald"
          helper="employees with onboarding status"
        />
        <StatCard
          label="Leave requests"
          value={n(summary.leavePending)}
          icon={CalendarClock}
          tone="violet"
          helper="awaiting action"
        />
        <StatCard
          label="Overdue HR actions"
          value={n(summary.overdueActions)}
          icon={AlertTriangle}
          tone="rose"
          helper="past due date in the entity time zone"
        />
      </div>

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-2">
        <Card>
          <CardHeader>
            <div>
              <CardTitle>Workforce composition</CardTitle>
              <CardDescription>
                Active workers only, by{" "}
                {by === "department" ? "department" : "employment type"}.
              </CardDescription>
            </div>
            <div
              role="group"
              aria-label="Composition basis"
              className="flex overflow-hidden rounded-lg border border-slate-200 text-xs dark:border-slate-700"
            >
              {(
                [
                  ["department", "Department"],
                  ["employmentType", "Type"],
                ] as const
              ).map(([k, label]) => (
                <button
                  key={k}
                  type="button"
                  aria-pressed={by === k}
                  onClick={() => setBy(k)}
                  className={`px-3 py-1.5 font-semibold ${
                    by === k
                      ? "bg-navy-700 text-white"
                      : "text-slate-600 dark:text-slate-300"
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </CardHeader>
          <CardContent>
            {!comp ? (
              <p className="text-sm text-slate-500">
                Composition is unavailable: the employee service could not be
                read.
              </p>
            ) : comp.total === 0 ? (
              <p className="text-sm text-slate-500">
                No active workers in this scope.
              </p>
            ) : (
              <>
                <ul className="space-y-2.5">
                  {comp.rows.map((r, i) => (
                    <li
                      key={r.label}
                      className="grid grid-cols-[8rem_1fr_3rem] items-center gap-3 text-sm"
                    >
                      <span className="truncate">{r.label}</span>
                      <span className="h-2.5 rounded-full bg-slate-100 dark:bg-slate-800">
                        <span
                          className={`block h-2.5 rounded-full ${COMPOSITION_COLOUR[i % COMPOSITION_COLOUR.length]}`}
                          style={{ width: `${(r.count / max) * 100}%` }}
                        />
                      </span>
                      <span className="text-right font-semibold tabular-nums">
                        {r.count}
                      </span>
                    </li>
                  ))}
                </ul>
                <p className="mt-4 text-xs text-slate-500">
                  Total {comp.total} active workers
                  {unclassified
                    ? `, of whom ${unclassified.count} are unclassified (no ${by === "department" ? "department" : "employment type"} recorded).`
                    : ". Every worker is classified."}
                </p>
              </>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <div>
              <CardTitle>Employee lifecycle</CardTitle>
              <CardDescription>
                Mutually exclusive status snapshot, {asOfLabel}.
              </CardDescription>
            </div>
          </CardHeader>
          <CardContent>
            {!lifecycle ? (
              <p className="text-sm text-slate-500">
                Lifecycle is unavailable: the employee service could not be
                read.
              </p>
            ) : (
              <>
                <ul className="space-y-2.5">
                  {lifeRows.map((r, i) => (
                    <li
                      key={r.label}
                      className="grid grid-cols-[8rem_1fr_3rem] items-center gap-3 text-sm"
                    >
                      <span>{r.label}</span>
                      <span className="h-2.5 rounded-full bg-slate-100 dark:bg-slate-800">
                        <span
                          className={`block h-2.5 rounded-full ${COMPOSITION_COLOUR[i % COMPOSITION_COLOUR.length]}`}
                          style={{ width: `${(r.count / lifeMax) * 100}%` }}
                        />
                      </span>
                      <span className="text-right font-semibold tabular-nums">
                        {r.count}
                      </span>
                    </li>
                  ))}
                </ul>
                <p className="mt-4 text-xs text-slate-500">
                  {lifecycle.active} + {lifecycle.onboarding} +{" "}
                  {lifecycle.exiting} + {lifecycle.other} ={" "}
                  {lifecycle.population} on record. Exiting means an approved or
                  initiated termination; other status covers on leave,
                  suspended, terminated and similar.
                </p>
              </>
            )}
          </CardContent>
        </Card>
      </div>
    </>
  );
}
