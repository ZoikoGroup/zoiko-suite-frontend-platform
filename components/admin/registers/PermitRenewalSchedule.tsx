import Link from "next/link";
import type { ApiResult } from "@/lib/api/client";
import { renewalNoticeText, renewalScheduleLines, type RenewalSchedule } from "@/lib/api/legal-registers";

const AMBER = "rounded-lg border border-amber-300 bg-amber-50 px-4 py-3 text-[12.5px] text-amber-900 dark:border-amber-700 dark:bg-amber-950/30 dark:text-amber-200";

/**
 * The entity's live permits by expiry date, with when each renewal notice falls due. The dates are the register's own
 * stored expiry dates, not the authority's word, and the lead time is the entity's own setting or the stated default:
 * it is configuration, not a legal period. A permit's certified legal deadline is evaluated from the permit itself.
 */
export function PermitRenewalScheduleView({ schedule, hrefFor }: { schedule: ApiResult<RenewalSchedule> | null; hrefFor: (permitId: string) => string }) {
  if (!schedule) return null;
  if (!schedule.ok) return <div className={AMBER}>The renewal schedule could not be read: {schedule.error.message}. This is not the same as nothing being due.</div>;
  const items = schedule.data.schedule ?? [];
  return (
    <div className="space-y-2">
      <p className="text-[12px] text-slate-600 dark:text-slate-300">
        Live permits by expiry date and when each renewal notice falls due. The dates are the register&apos;s own and are not verified with the authority. The notice lead time is your own setting, or the default where none is set; it is not a statutory period.
      </p>
      {items.length === 0 ? (
        <p className="rounded-lg border border-slate-200 px-4 py-3 text-[12.5px] text-slate-600 dark:border-slate-800 dark:text-slate-300">No live permit has an expiry date to schedule.</p>
      ) : (
        <ul className="divide-y divide-slate-200 rounded-lg border border-slate-200 text-[12.5px] dark:divide-slate-800 dark:border-slate-800">
          {items.map((i) => (
            <li key={i.permit_id} className="space-y-0.5 px-4 py-2.5">
              <div className="flex flex-wrap items-baseline gap-x-3">
                <Link href={hrefFor(i.permit_id)} className="font-semibold text-navy-950 underline-offset-2 hover:underline dark:text-slate-100">{i.title}</Link>
                <span className="text-[11.5px] text-slate-500">{i.authority}{i.jurisdiction_id ? `, ${i.jurisdiction_id}` : ""}</span>
                <span className="text-[11.5px] text-slate-700 dark:text-slate-300">{renewalNoticeText(i)}</span>
              </div>
              <div className="text-slate-600 dark:text-slate-300">{renewalScheduleLines(i).join(" · ")}</div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
