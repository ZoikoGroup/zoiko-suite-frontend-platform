import type { ApiResult } from "@/lib/api/client";
import { feedOutcomeText, feedRuleMapping, feedRuleStatus, orderFeedRules, type FeedGaps, type FeedIntakeLog, type FeedRules } from "@/lib/api/register-feed";
import { fmtDate } from "@/components/admin/registers/tables";
import { CommandPanel } from "@/components/admin/registers/CommandPanel";
import { COMMAND_BY_KEY, commandsFor } from "@/lib/register-commands";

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

const AMBER = "rounded-lg border border-amber-300 bg-amber-50 px-4 py-3 text-[12.5px] text-amber-900 dark:border-amber-700 dark:bg-amber-950/30 dark:text-amber-200";
const PLAIN = "rounded-lg border border-slate-200 px-4 py-3 text-[12.5px] text-slate-600 dark:border-slate-800 dark:text-slate-300";

/**
 * The rules that decide which register events ask for a legal deadline. Active ones first, retired ones kept in view with
 * who retired them and why. A rule alone never makes a deadline: it only makes the question to the jurisdiction service.
 */
export function FeedRulesView({ rules, entityId, correlationId }: { rules: ApiResult<FeedRules> | null; entityId: string; correlationId: string }) {
  if (!rules) return null;
  if (!rules.ok) {
    return (
      <div className={AMBER}>
        The feed rules could not be read: {rules.error.message}. Reading them needs the permission to read obligation definitions, which is held at platform level, not per legal entity.
      </div>
    );
  }
  const list = orderFeedRules(rules.data.rules ?? []);
  return (
    <div className="space-y-2">
      <p className="text-[12px] text-slate-600 dark:text-slate-300">
        A rule says which register event should ask the jurisdiction service for a legal deadline. With no rule there is no clock, and the event is listed above as having no certified deadline. A rule never gives a date: a clock starts only when the jurisdiction service holds the obligation rule in a verified pack and calculates one.
      </p>
      {list.length === 0 ? (
        <p className={PLAIN}>No feed rule is configured, so no register event can become a deadline yet.</p>
      ) : (
        <ul className="divide-y divide-slate-200 rounded-lg border border-slate-200 text-[12.5px] dark:divide-slate-800 dark:border-slate-800">
          {list.map((r) => {
            const status = feedRuleStatus(r);
            const retire = commandsFor("feedrule", status);
            return (
              <li key={r.rule_id} className="space-y-1 px-4 py-2.5">
                <div className="flex flex-wrap items-baseline gap-x-3">
                  <span className="font-semibold text-navy-950 dark:text-slate-100">{r.event_type}</span>
                  <span className={status === "ACTIVE" ? "text-emerald-700 dark:text-emerald-400" : "text-slate-500"}>{status === "ACTIVE" ? "Active" : "Retired"}</span>
                  <span className="text-[11.5px] text-slate-500">{r.clock_class.replaceAll("_", " ").toLowerCase()}{r.due_soon_days != null ? `, due soon ${r.due_soon_days} days ahead` : ""}</span>
                </div>
                <div className="text-slate-700 dark:text-slate-300">{feedRuleMapping(r)}</div>
                <div className="text-[11.5px] text-slate-500">Why: {r.reason}. Set by {r.created_by} on {fmtDate(r.created_at.slice(0, 10))}.</div>
                {r.retired_at && (
                  <div className="text-[11.5px] text-slate-500">
                    Retired {fmtDate(r.retired_at.slice(0, 10))}{r.retired_by ? ` by ${r.retired_by}` : ""}{r.retire_reason ? `: ${r.retire_reason}` : ""}. Clocks it produced were not changed.
                  </div>
                )}
                {retire.length > 0 && (
                  <details className="pt-1">
                    <summary className="cursor-pointer text-[12px] font-semibold text-navy-950 dark:text-slate-100">Retire this rule</summary>
                    <div className="pt-3">
                      <CommandPanel commands={retire} recordId={r.rule_id} entityId={entityId} correlationId={correlationId} />
                    </div>
                  </details>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

/** Ask the jurisdiction service again for one entity's gaps, once a rule or jurisdiction content exists. */
export function FeedReevaluate({ entityId, correlationId }: { entityId: string; correlationId: string }) {
  const cmd = COMMAND_BY_KEY.get("feed_reevaluate");
  if (!cmd) return null;
  return (
    <details>
      <summary className="cursor-pointer text-[12.5px] font-semibold text-navy-950 dark:text-slate-100">{cmd.title}</summary>
      <div className="pt-3">
        <CommandPanel commands={[cmd]} entityId={entityId} correlationId={correlationId} />
      </div>
    </details>
  );
}

/** What became of each recent register event, including the ones that did start a clock. */
export function FeedIntakeView({ log }: { log: ApiResult<FeedIntakeLog> | null }) {
  if (!log) return null;
  if (!log.ok) return <div className={AMBER}>The intake log could not be read: {log.error.message}.</div>;
  const rows = log.data.intake ?? [];
  return (
    <details>
      <summary className="cursor-pointer text-[12.5px] font-semibold text-navy-950 dark:text-slate-100">What became of each register event ({rows.length} most recent)</summary>
      {rows.length === 0 ? (
        <p className={`mt-2 ${PLAIN}`}>No register event has reached the feed for this entity.</p>
      ) : (
        <ul className="mt-2 divide-y divide-slate-200 rounded-lg border border-slate-200 text-[12.5px] dark:divide-slate-800 dark:border-slate-800">
          {rows.map((g) => (
            <li key={g.intake_id} className="px-4 py-2">
              <div className="flex flex-wrap items-baseline gap-x-3">
                <span className="font-semibold text-navy-950 dark:text-slate-100">{g.event_type}</span>
                <span className="text-slate-500">
                  {g.source_object_type.replaceAll("_", " ")} {g.source_object_id}
                  {g.jurisdiction_code ? ` · ${g.jurisdiction_code}` : ""}
                  {g.anchor_date ? ` · date ${fmtDate(g.anchor_date)}` : ""}
                </span>
              </div>
              <div className="text-slate-700 dark:text-slate-300">
                {g.outcome === "CLOCK_STARTED" ? "A clock was started from a certified due date" : g.outcome === "SUPERSEDED" ? "Superseded by a later evaluation" : feedOutcomeText(g.outcome)}
                {g.detail?.why ? `: ${g.detail.why}` : ""}
              </div>
              <div className="text-[11.5px] text-slate-500">Evaluated {g.attempts} {g.attempts === 1 ? "time" : "times"}, last on {fmtDate(g.evaluated_at.slice(0, 10))}</div>
            </li>
          ))}
        </ul>
      )}
    </details>
  );
}
