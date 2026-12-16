import type { ApiResult } from "@/lib/api/client";
import { feedOutcomeText, type FeedGaps } from "@/lib/api/register-feed";
import { fmtDate } from "@/components/admin/registers/tables";

/**
 * Register events (permits, IP, officers) that are not legal deadlines yet, with the reason. This is the companion of
 * the clock tables above it: a missing rule is shown here so that an empty calendar is never read as "nothing due".
 */
export function RegisterFeedGapsView({ gaps }: { gaps: ApiResult<FeedGaps> | null }) {
  if (!gaps) return null;
  if (!gaps.ok) {
    return (
      <div className="rounded-lg border border-amber-300 bg-amber-50 px-4 py-3 text-[12.5px] text-amber-900 dark:border-amber-700 dark:bg-amber-950/30 dark:text-amber-200">
        The register dates that have no certified deadline could not be read: {gaps.error.message}. Do not read the calendar above as complete.
      </div>
    );
  }
  const { gaps: rows, gap_count } = gaps.data;
  if (gap_count === 0) {
    return (
      <p className="rounded-lg border border-slate-200 px-4 py-3 text-[12.5px] text-slate-600 dark:border-slate-800 dark:text-slate-300">
        No register event is waiting for a deadline rule. Events are only turned into deadlines when a rule is configured and the jurisdiction service certifies a due date.
      </p>
    );
  }
  return (
    <div className="space-y-2">
      <p className="text-[12px] text-slate-600 dark:text-slate-300">
        {gap_count} register {gap_count === 1 ? "event has" : "events have"} no certified deadline. None of these is a due date, and none is shown above as one.
      </p>
      <ul className="divide-y divide-slate-200 rounded-lg border border-slate-200 text-[12.5px] dark:divide-slate-800 dark:border-slate-800">
        {rows.map((g) => (
          <li key={g.intake_id} className="px-4 py-2.5">
            <div className="flex flex-wrap items-baseline gap-x-3">
              <span className="font-semibold text-navy-950 dark:text-slate-100">{g.event_type}</span>
              <span className="text-slate-500">
                {g.source_object_type.replaceAll("_", " ")} {g.source_object_id}
                {g.jurisdiction_code ? ` · ${g.jurisdiction_code}` : ""}
                {g.anchor_date ? ` · date ${fmtDate(g.anchor_date)}` : ""}
              </span>
            </div>
            <div className="text-slate-700 dark:text-slate-300">
              {feedOutcomeText(g.outcome)}
              {g.detail?.why ? `: ${g.detail.why}` : ""}
            </div>
            <div className="text-[11.5px] text-slate-500">
              Checked {g.attempts} {g.attempts === 1 ? "time" : "times"}, last on {fmtDate(g.evaluated_at.slice(0, 10))}
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}
