"use client";

import { useEffect, useState } from "react";
import type { EngineBoundary } from "@/lib/api/payroll";
import { loadEngineBoundaryAction } from "@/app/admin/payroll/run-actions";

type Loaded =
  { ok: true; data: EngineBoundary } | { ok: false; message: string };

/**
 * How this deployment splits orchestration from the calculation engine (spec D01, D03).
 * It reports configuration; it does not decide the boundary or certify the engine.
 */
export function EngineBoundaryPanel() {
  const [view, setView] = useState<Loaded | null>(null);

  useEffect(() => {
    let live = true;
    void loadEngineBoundaryAction().then((res) => {
      if (live) setView(res);
    });
    return () => {
      live = false;
    };
  }, []);

  return (
    <details className="rounded-lg border border-slate-200 p-4 text-xs text-slate-600 dark:border-slate-800">
      <summary className="cursor-pointer font-semibold">
        Calculation engine and reconciliation policy
      </summary>
      {!view ? (
        <p className="mt-2 text-slate-500">Loading…</p>
      ) : !view.ok ? (
        <p className="mt-2 text-rose-700">Could not be read: {view.message}</p>
      ) : (
        <div className="mt-2 space-y-2">
          <p>
            <span className="font-medium">Tax engine:</span>{" "}
            {view.data.calculation_engine.service}, mode{" "}
            {view.data.calculation_engine.mode}, statutory amounts:{" "}
            {view.data.calculation_engine.statutory_amounts.replaceAll(
              "_",
              " ",
            )}
            .
          </p>
          {view.data.calculation_engine.warning && (
            <p className="text-amber-700">
              {view.data.calculation_engine.warning}
            </p>
          )}
          <p>
            <span className="font-medium">Reconciliation tolerance:</span>{" "}
            {view.data.reconciliation.exact
              ? "none, amounts must match exactly"
              : view.data.reconciliation.tolerance}{" "}
            ({view.data.reconciliation.basis}).
          </p>
          <p>
            <span className="font-medium">Approvals:</span>{" "}
            {view.data.approvals.required_signers} independent signers.{" "}
            {view.data.approvals.signing}.
          </p>
          <p>
            <span className="font-medium">Owns here:</span>{" "}
            {view.data.orchestration.owns.join("; ")}.
          </p>
          <div>
            <p className="font-medium">Open decisions</p>
            <ul className="list-disc pl-5">
              {view.data.open_decisions.map((d) => (
                <li key={d}>{d}</li>
              ))}
            </ul>
          </div>
          <p className="text-slate-400">{view.data.note}</p>
        </div>
      )}
    </details>
  );
}
