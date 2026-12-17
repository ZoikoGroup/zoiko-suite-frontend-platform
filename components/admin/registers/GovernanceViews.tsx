// Read-only views for the LEG-05 / LEG-06 / LEG-07 completion routes, on the contracts, clauses and obligations tabs:
// the contract review policies, the approved-clause lookup and the playbook, the due schedule, the overdue critical
// list and the contract-to-obligation map, and the lookup forms of a record's drawer (compare versions, clause as of a
// date). Server components: every control is a link or a GET form. A read that failed says so and is never drawn as
// empty, and an answer such as "no clause in force" is shown as the service gave it.

import Link from "next/link";
import { Badge } from "@/components/ui";
import { explainRegisterError } from "@/lib/api/legal-registers";
import type { ApiError, Identity } from "@/lib/api/client";
import type { OpsList } from "@/lib/api/legal-ops";
import { clauseLine, findApprovedClause, getContractObligationMap, getDueSchedule, getOverdueCritical, getPlaybook, listReviewPolicies, ruleLine, type GovKind } from "@/lib/api/contract-governance";
import { dateParam, type GovParams } from "@/lib/legal-governance-commands";

const CATEGORIES = [["CONFIDENTIALITY", "Confidentiality"], ["INDEMNIFICATION", "Indemnification"], ["TERMINATION", "Termination"], ["LIABILITY", "Liability"], ["GOVERNING_LAW", "Governing law"], ["PAYMENT_TERMS", "Payment terms"], ["OTHER", "Other"]] as const;
const INPUT = "mt-1 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-[13px] dark:border-slate-700 dark:bg-slate-900";
const LABEL = "block text-[12px] font-medium text-slate-600 dark:text-slate-300";
const BUTTON = "rounded-lg border border-slate-300 px-3 py-1.5 text-[13px] font-medium hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800";

const words = (s: string): string => s.toLowerCase().replace(/_/g, " ").replace(/^./, (c) => c.toUpperCase());

function Unavailable({ what, error }: { what: string; error: Pick<ApiError, "message"> | { message: string } }) {
  return (
    <div className="mx-5 mb-4 rounded-xl border border-amber-200 bg-amber-50/70 px-4 py-3 text-[12.5px] text-amber-900 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200">
      <span className="font-semibold">{what} could not be read.</span> {explainRegisterError(error.message)}
    </div>
  );
}

function Heading({ children }: { children: React.ReactNode }) {
  return <h3 className="px-5 pt-5 text-[13px] font-semibold text-navy-950 dark:text-slate-100">{children}</h3>;
}

function Table({ list, hrefFor, empty }: { list: OpsList; hrefFor?: (id: string) => string; empty: string }) {
  if (list.rows.length === 0) return <div className="px-5 py-6 text-center text-[13px] text-slate-500">{empty}</div>;
  return (
    <div className="overflow-x-auto scrollbar-thin">
      <table className="min-w-full text-[12.5px]">
        <thead>
          <tr className="border-b border-slate-100 bg-slate-50/70 dark:border-slate-800 dark:bg-slate-800/30">
            {list.columns.map((c) => <th key={c} scope="col" className="whitespace-nowrap px-4 py-2.5 text-left text-[11.5px] font-semibold text-slate-500 first:pl-5 dark:text-slate-400">{c}</th>)}
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
          {list.rows.map((r) => (
            <tr key={r.id} className="align-middle hover:bg-slate-50/70 dark:hover:bg-slate-800/30">
              {r.cells.map((c, i) => (
                <td key={i} className="px-4 py-3 text-slate-700 first:pl-5 dark:text-slate-300">
                  {i === 0 && hrefFor ? <Link href={hrefFor(r.id)} className="font-medium text-navy-700 hover:underline dark:text-slate-100">{c || "Open"}</Link> : c}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** Hidden fields that keep a GET form on the same tab, entity and open record. */
function Keep({ tab, entity, open, kind }: { tab: string; entity: string; open?: string; kind?: string }) {
  return (
    <>
      <input type="hidden" name="tab" value={tab} />
      <input type="hidden" name="entity" value={entity} />
      {open && <input type="hidden" name="open" value={open} />}
      {kind && <input type="hidden" name="kind" value={kind} />}
    </>
  );
}

// ── contracts tab ───────────────────────────────────────────────────────────

/** The review policies of the tenant. Each opens in the drawer, where it can be retired. */
export async function ReviewPolicies({ identity, hrefFor }: { identity: Identity; hrefFor: (id: string) => string }) {
  const r = await listReviewPolicies(identity);
  return (
    <div className="border-t border-slate-100 dark:border-slate-800">
      <Heading>Contract review policies</Heading>
      <p className="px-5 pt-1 text-[12px] text-slate-500">Which contracts need a finance, tax, security, privacy or procurement review before they can be approved. A policy applies to the whole tenant.</p>
      {r.ok ? <Table list={r.data} hrefFor={hrefFor} empty="No review policy is defined, so no review is required before approval." /> : <Unavailable what="The review policies" error={r.error} />}
    </div>
  );
}

// ── clauses tab ─────────────────────────────────────────────────────────────

/** FindApprovedClause and the playbook. "None in force" and "more than one in force" are shown as the service answered. */
export async function ClauseLookups({ identity, entity, gp }: { identity: Identity; entity: string; gp: GovParams }) {
  const asOf = dateParam(gp.g_as_of) ?? undefined;
  const approved = gp.g_view === "approved" && gp.g_category && gp.g_jurisdiction ? await findApprovedClause(identity, { category: gp.g_category, jurisdiction: gp.g_jurisdiction, contractType: gp.g_contract_type, asOf, entityId: entity }) : null;
  const playbook = gp.g_view === "playbook" && gp.g_jurisdiction ? await getPlaybook(identity, gp.g_jurisdiction, asOf, entity) : null;
  return (
    <div className="border-t border-slate-100 dark:border-slate-800">
      <Heading>Which clause do I use?</Heading>
      <form method="get" action="/admin/registers" className="flex flex-wrap items-end gap-3 px-5 pb-3 pt-2">
        <Keep tab="clauses" entity={entity} />
        <div>
          <label htmlFor="g-cat" className={LABEL}>Category</label>
          <select id="g-cat" name="g_category" required defaultValue={gp.g_category ?? ""} className={INPUT}>
            <option value="" disabled>Choose</option>
            {CATEGORIES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          </select>
        </div>
        <div>
          <label htmlFor="g-jur" className={LABEL}>Jurisdiction</label>
          <input id="g-jur" name="g_jurisdiction" required defaultValue={gp.g_jurisdiction} className={`${INPUT} w-44`} />
        </div>
        <div>
          <label htmlFor="g-ct" className={LABEL}>Contract type (optional)</label>
          <input id="g-ct" name="g_contract_type" defaultValue={gp.g_contract_type} className={`${INPUT} w-36`} />
        </div>
        <div>
          <label htmlFor="g-asof" className={LABEL}>On (optional)</label>
          <input id="g-asof" name="g_as_of" type="date" defaultValue={gp.g_as_of} className={INPUT} />
        </div>
        <button type="submit" name="g_view" value="approved" className={BUTTON}>Find the clause</button>
        <button type="submit" formNoValidate name="g_view" value="playbook" className={BUTTON} title="Uses the jurisdiction and date only">Show the playbook</button>
      </form>
      {approved && (
        <div className="mx-5 mb-4 rounded-lg border border-slate-100 p-3 text-[12.5px] dark:border-slate-800">
          {approved.result === "FOUND" && (
            <>
              <p className="font-medium text-slate-800 dark:text-slate-200">In force on {approved.asOf}: {clauseLine(approved.clause)}</p>
              {typeof approved.clause.clause_id === "string" && <Link href={`/admin/registers?tab=clauses&entity=${encodeURIComponent(entity)}&open=${encodeURIComponent(approved.clause.clause_id)}&kind=clause`} className="mt-1 inline-block text-navy-700 hover:underline dark:text-slate-200">Open the clause</Link>}
            </>
          )}
          {approved.result === "NONE" && <p className="text-amber-900 dark:text-amber-200"><Badge tone="neutral">{approved.code}</Badge> {approved.message}</p>}
          {approved.result === "CONFLICT" && (
            <>
              <p className="text-amber-900 dark:text-amber-200"><Badge tone="neutral">{approved.code}</Badge> {approved.message}</p>
              <ul className="mt-1 list-disc pl-5 text-slate-700 dark:text-slate-300">
                {approved.candidates.map((c, i) => <li key={i}>{clauseLine(c)}</li>)}
              </ul>
            </>
          )}
          {approved.result === "ERROR" && <p className="text-amber-900 dark:text-amber-200">Could not be looked up. {approved.message}</p>}
        </div>
      )}
      {playbook && (playbook.ok ? (
        <div className="mx-5 mb-4 rounded-lg border border-slate-100 p-3 text-[12.5px] dark:border-slate-800">
          <p className="font-medium text-slate-800 dark:text-slate-200">Playbook for {playbook.data.jurisdiction} on {playbook.data.asOf}</p>
          {playbook.data.note && <p className="mt-1 text-slate-500">{playbook.data.note}</p>}
          {playbook.data.conflicts.length > 0 && <p className="mt-1 text-amber-900 dark:text-amber-200">More than one clause is in force for: {playbook.data.conflicts.join(", ")}. Auto-assembly is blocked for them.</p>}
          {playbook.data.entries.length === 0 && playbook.data.general.length === 0 ? <p className="mt-1 text-slate-500">Nothing is in force for this jurisdiction on that date.</p> : null}
          <ul className="mt-2 space-y-2">
            {playbook.data.entries.map((e, i) => (
              <li key={i}>
                <p className="font-medium text-slate-800 dark:text-slate-200">{clauseLine(e.clause)}</p>
                {e.rules.length === 0 ? <p className="text-slate-500">No approved deviation rule.</p> : <ul className="list-disc pl-5 text-slate-600 dark:text-slate-300">{e.rules.map((r, j) => <li key={j}>{ruleLine(r)}</li>)}</ul>}
              </li>
            ))}
            {playbook.data.general.length > 0 && (
              <li>
                <p className="font-medium text-slate-800 dark:text-slate-200">Rules that name no clause</p>
                <ul className="list-disc pl-5 text-slate-600 dark:text-slate-300">{playbook.data.general.map((r, j) => <li key={j}>{ruleLine(r)}</li>)}</ul>
              </li>
            )}
          </ul>
        </div>
      ) : <Unavailable what="The playbook" error={playbook.error} />)}
    </div>
  );
}

// ── obligations tab ─────────────────────────────────────────────────────────

/** The due schedule, the overdue critical obligations and the obligations of one contract. */
export async function ObligationViews({ identity, entity, gp, hrefFor }: { identity: Identity; entity: string; gp: GovParams; hrefFor: (id: string) => string }) {
  const [due, critical, map] = await Promise.all([
    getDueSchedule(identity, entity, gp.g_window),
    getOverdueCritical(identity, entity),
    gp.g_contract ? getContractObligationMap(identity, gp.g_contract) : Promise.resolve(null),
  ]);
  return (
    <>
      <div className="border-t border-slate-100 dark:border-slate-800"><Heading>Overdue critical</Heading></div>
      <p className="px-5 pt-1 text-[12px] text-slate-500">Open high and critical obligations past their due date.</p>
      {critical.ok ? <Table list={critical.data} hrefFor={hrefFor} empty="No high or critical obligation is overdue." /> : <Unavailable what="The overdue critical list" error={critical.error} />}
      <div className="border-t border-slate-100 dark:border-slate-800"><Heading>Due schedule</Heading></div>
      <form method="get" action="/admin/registers" className="flex flex-wrap items-end gap-3 px-5 pb-2 pt-2">
        <Keep tab="obligations" entity={entity} />
        <div>
          <label htmlFor="g-win" className={LABEL}>Due within (days, 1 to 366)</label>
          <input id="g-win" name="g_window" type="number" min={1} max={366} defaultValue={gp.g_window} className={`${INPUT} w-28`} />
        </div>
        <button type="submit" className={BUTTON}>Show</button>
      </form>
      {due.ok ? (
        <>
          <p className="px-5 text-[12px] text-slate-500">As of {due.data.asOf}, looking {due.data.windowDays} days ahead. {due.data.later} more fall later.</p>
          <p className="px-5 pt-2 text-[12px] font-semibold uppercase tracking-wide text-slate-500">Overdue</p>
          <Table list={due.data.overdue} hrefFor={hrefFor} empty="Nothing is overdue." />
          <p className="px-5 pt-2 text-[12px] font-semibold uppercase tracking-wide text-slate-500">Due soon</p>
          <Table list={due.data.dueSoon} hrefFor={hrefFor} empty="Nothing is due in that window." />
        </>
      ) : <Unavailable what="The due schedule" error={due.error} />}
      <div className="border-t border-slate-100 dark:border-slate-800"><Heading>Obligations of one contract</Heading></div>
      <form method="get" action="/admin/registers" className="flex flex-wrap items-end gap-3 px-5 pb-2 pt-2">
        <Keep tab="obligations" entity={entity} />
        <div>
          <label htmlFor="g-con" className={LABEL}>Contract id</label>
          <input id="g-con" name="g_contract" required defaultValue={gp.g_contract} className={`${INPUT} w-80`} />
        </div>
        <button type="submit" className={BUTTON}>Show</button>
      </form>
      {map && (map.ok ? (
        <>
          <p className="px-5 text-[12px] text-slate-500">{map.data.total} obligation{map.data.total === 1 ? "" : "s"} on this contract{map.data.byStatus.length > 0 ? `: ${map.data.byStatus.map(([k, n]) => `${words(k)} ${n}`).join(", ")}` : ""}.</p>
          <Table list={map.data.list} hrefFor={hrefFor} empty="No obligation is recorded against this contract." />
        </>
      ) : <Unavailable what="That contract's obligations" error={map.error} />)}
    </>
  );
}

// ── drawer lookup forms ─────────────────────────────────────────────────────

/** The inputs of a drawer's lookup sections: the two versions to compare and, for a clause, a date. */
export function DrawerLookups({ kind, tab, entity, openId, gp }: { kind: GovKind; tab: string; entity: string; openId: string; gp: GovParams }) {
  if (kind !== "contract" && kind !== "clause") return null;
  return (
    <section aria-label="Look closer" className="mx-5 mb-5 rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
      <h3 className="text-[13px] font-semibold text-navy-950 dark:text-slate-100">Look closer</h3>
      <form method="get" action="/admin/registers" className="mt-2 flex flex-wrap items-end gap-3">
        <Keep tab={tab} entity={entity} open={openId} kind={kind} />
        <div>
          <label htmlFor="g-from" className={LABEL}>Compare version</label>
          <input id="g-from" name="g_from" type="number" min={1} required defaultValue={gp.g_from} className={`${INPUT} w-24`} />
        </div>
        <div>
          <label htmlFor="g-to" className={LABEL}>with version</label>
          <input id="g-to" name="g_to" type="number" min={1} required defaultValue={gp.g_to} className={`${INPUT} w-24`} />
        </div>
        {kind === "clause" && gp.g_as_of && <input type="hidden" name="g_as_of" value={gp.g_as_of} />}
        <button type="submit" className={BUTTON}>Compare</button>
      </form>
      {kind === "clause" && (
        <form method="get" action="/admin/registers" className="mt-3 flex flex-wrap items-end gap-3">
          <Keep tab={tab} entity={entity} open={openId} kind={kind} />
          <div>
            <label htmlFor="g-asof-d" className={LABEL}>Where did this clause stand on</label>
            <input id="g-asof-d" name="g_as_of" type="date" required defaultValue={gp.g_as_of} className={INPUT} />
          </div>
          {gp.g_from && <input type="hidden" name="g_from" value={gp.g_from} />}
          {gp.g_to && <input type="hidden" name="g_to" value={gp.g_to} />}
          <button type="submit" className={BUTTON}>Show</button>
        </form>
      )}
      <p className="mt-2 text-[12px] text-slate-500">The result appears in the sections above.</p>
    </section>
  );
}
