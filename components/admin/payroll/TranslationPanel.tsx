"use client";

import { useEffect, useState } from "react";
import type { RunTranslation } from "@/lib/api/payroll";
import { loadTranslationAction } from "@/app/admin/payroll/run-actions";

type Loaded =
  | { key: string; ok: true; data: RunTranslation }
  | { key: string; ok: false; message: string };

const ROWS: [keyof RunTranslation["local"], string][] = [
  ["total_gross_pay", "Gross"],
  ["total_net_pay", "Net"],
  ["total_tax_deductions", "Tax"],
  ["total_other_deductions", "Other deductions"],
];

/**
 * Reporting-currency view of a run (spec F10, AT-10, D06). The local amounts are
 * the cash obligation and stay first; the translated column is a separate
 * presentation with its rate, source set, valuation date and basis. When there is
 * no policy or no approved rate, it says so and shows no converted number.
 */
export function TranslationPanel({ runId }: { runId: string }) {
  const [view, setView] = useState<Loaded | null>(null);

  useEffect(() => {
    let live = true;
    void loadTranslationAction(runId).then((res) => {
      if (live) setView({ key: runId, ...res });
    });
    return () => {
      live = false;
    };
  }, [runId]);

  if (!view || view.key !== runId)
    return <p className="text-xs text-slate-500">Loading reporting view…</p>;
  if (!view.ok)
    return (
      <p className="text-xs text-rose-700">
        Reporting-currency view could not be read: {view.message}
      </p>
    );

  const t = view.data;
  const translated = t.translated && t.status !== "SAME_CURRENCY" ? t : null;
  return (
    <section className="space-y-2 text-sm">
      <h3 className="font-bold">Reporting currency</h3>
      <p
        className={`text-xs ${t.status === "TRANSLATED" || t.status === "SAME_CURRENCY" ? "text-slate-600" : "text-amber-700"}`}
      >
        {t.reason}
      </p>
      {translated && t.translated && t.rate && (
        <>
          <table className="w-full text-xs">
            <thead>
              <tr className="text-left text-slate-500">
                <th className="font-medium">Amount</th>
                <th className="font-medium">
                  Local ({t.local_currency}) — cash obligation
                </th>
                <th className="font-medium">
                  Reporting ({t.reporting_currency}) — exact
                </th>
              </tr>
            </thead>
            <tbody>
              {ROWS.map(([k, label]) => (
                <tr key={k}>
                  <td>{label}</td>
                  <td>{t.local[k]}</td>
                  <td>{t.translated?.[k]}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="text-xs text-slate-500">
            Rate {t.rate.rate} ({t.local_currency}→{t.reporting_currency},{" "}
            {t.rate.rate_type}, {t.rate.method.toLowerCase()}) valued{" "}
            {t.valuation_date} on basis {t.policy.date_basis}.{" "}
            {t.rate.components
              .map(
                (c) =>
                  `Observation ${c.observation_id} from source ${c.source_id}, set ${c.set_id} v${c.set_version}`,
              )
              .join("; ")}
            .
          </p>
          <p className="text-xs text-slate-400">
            {t.rounding}. Presentation only; payment stays in {t.local_currency}
            .
          </p>
        </>
      )}
    </section>
  );
}
