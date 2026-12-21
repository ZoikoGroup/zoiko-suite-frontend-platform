import type { ApiResult } from "@/lib/api/client";
import { licenceEvaluationLines, type LicenceEvaluation } from "@/lib/api/legal-registers";

const AMBER = "rounded-lg border border-amber-300 bg-amber-50 px-4 py-3 text-[12.5px] text-amber-900 dark:border-amber-700 dark:bg-amber-950/30 dark:text-amber-200";

/**
 * The jurisdiction service's validity windows for licence types, as it answered them. Each is LEGACY_UNVERIFIED: it is
 * recorded verbatim and never starts a certified deadline. A window with no dates says why instead of a blank.
 */
export function LicenceEvaluationsView({ evaluations }: { evaluations: ApiResult<{ items: LicenceEvaluation[] }> | null }) {
  if (!evaluations) return null;
  if (!evaluations.ok) return <div className={AMBER}>The licence evaluations could not be read: {evaluations.error.message}. This is not the same as there being none.</div>;
  const items = evaluations.data.items ?? [];
  return (
    <div className="space-y-2">
      <p className="text-[12px] text-slate-600 dark:text-slate-300">
        Validity windows of licence types as the jurisdiction service answered them. They are recorded as given, are not certified, and never start a deadline. A permit&apos;s certified deadline is evaluated from the permit itself.
      </p>
      {items.length === 0 ? (
        <p className="rounded-lg border border-slate-200 px-4 py-3 text-[12.5px] text-slate-600 dark:border-slate-800 dark:text-slate-300">No licence has been evaluated for this entity.</p>
      ) : (
        <ul className="divide-y divide-slate-200 rounded-lg border border-slate-200 text-[12.5px] dark:divide-slate-800 dark:border-slate-800">
          {items.map((e) => (
            <li key={e.evaluation_id} className="space-y-0.5 px-4 py-2.5">
              <div className="flex flex-wrap items-baseline gap-x-3">
                <span className="font-semibold text-navy-950 dark:text-slate-100">{e.licence_code} in {e.jurisdiction_code}</span>
                <span className="text-[11.5px] text-slate-500">{e.outcome === "LICENCE_EVALUATED" ? (e.licence_status ?? "").replaceAll("_", " ").toLowerCase() : e.outcome.replaceAll("_", " ").toLowerCase()}</span>
                <span className="text-[11.5px] text-amber-700 dark:text-amber-300">not certified</span>
              </div>
              <div className="text-slate-600 dark:text-slate-300">{licenceEvaluationLines(e).join(" · ")}</div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
