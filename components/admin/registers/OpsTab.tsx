// The tabs of the registers console for contracts, clauses and templates, the counterparty CRM, share records,
// corporate actions, contract obligations and the board. Server components: every control is a link or a form that
// reads, and a write goes through the same command panel and Server Action as the other registers. A list or section
// that could not be read says so; it is never drawn as empty.

import Link from "next/link";
import { X } from "lucide-react";
import { Badge } from "@/components/ui";
import { CommandPanel, type SubOption } from "./CommandPanel";
import { COMMAND_BY_KEY, commandsFor, type RegisterKind } from "@/lib/register-commands";
import type { ApiError, ApiResult, Identity } from "@/lib/api/client";
import { explainRegisterError } from "@/lib/api/legal-registers";
import { listParkedEvents } from "@/lib/api/outbox";
import { listEnvelopeRegister } from "@/lib/api/signatures";
import { ParkedEventsView } from "./ParkedEvents";
import { ClauseLookups, DrawerLookups, ObligationViews, ReviewPolicies } from "./GovernanceViews";
import { getGovernedDetail, type GovKind } from "@/lib/api/contract-governance";
import { listExecutionPolicies, listIPReviewPolicies, listIdentityBindings, listVotingPolicies } from "@/lib/api/legal-policies";
import type { GovParams } from "@/lib/legal-governance-commands";
import {
  getHolderPosition,
  getRecordsAsOf,
  listCorporateRecords,
  listIPEncumbrances,
  verifyRecordDigest,
  type RecordBasis,
  listActionRegister,
  listBoard,
  listClauseRegister,
  listCommercialRegister,
  listDeviationRules,
  listObligationRegister,
  listPipeline,
  listShareTransactions,
  listSnapshots,
  listTemplateRegister,
  type OpsDetail,
  type OpsList,
} from "@/lib/api/legal-ops";

export const OPS_TABS = [
  { key: "contracts", label: "Contracts" },
  { key: "clauses", label: "Clauses & templates" },
  { key: "relationships", label: "Counterparty CRM" },
  { key: "shares", label: "Share records" },
  { key: "actions", label: "Corporate actions" },
  { key: "obligations", label: "Contract obligations" },
  { key: "board", label: "Board" },
  { key: "records", label: "Corporate record" },
  { key: "signatures", label: "Signatures" },
] as const;
export type OpsTabKey = (typeof OPS_TABS)[number]["key"];
export const isOpsTab = (v: string): v is OpsTabKey => OPS_TABS.some((t) => t.key === v);

type Params = { open?: string; kind?: string; holder?: string; as_of?: string; basis?: string; rtype?: string; digest?: string; gov?: GovParams };

const words = (s: string): string => s.toLowerCase().replace(/_/g, " ").replace(/^./, (c) => c.toUpperCase());
const RECORD_TYPES = [["REGISTRY_PARTICULARS", "Registry particulars"], ["CONSTITUTIONAL_DOCUMENT", "Constitutional document"], ["CERTIFICATE", "Certificate"], ["FILING_ARTIFACT", "Filing artifact"], ["RECORD_BOOK_ENTRY", "Record book entry"]] as const;
const KINDS: readonly GovKind[] = ["voting_policy", "identity_binding", "execution_policy", "ip_review_policy", "review_policy", "contract", "clause", "template", "deviation", "relationship", "opportunity", "share_txn", "caction", "obligation", "snapshot", "meeting", "resolution", "crecord", "envelope"];

/** Which kinds of record each tab can open, so a crafted ?kind= cannot open a record of another tab. */
const KINDS_OF: Record<OpsTabKey, readonly GovKind[]> = {
  contracts: ["contract", "review_policy", "execution_policy", "ip_review_policy"],
  clauses: ["clause", "template", "deviation"],
  relationships: ["relationship", "opportunity"],
  shares: ["share_txn", "snapshot"],
  actions: ["caction"],
  obligations: ["obligation"],
  board: ["meeting", "resolution", "voting_policy", "identity_binding"],
  records: ["crecord"],
  signatures: ["envelope"],
};

/** The commands that create a record, offered on the tab of the register they add to. */
const CREATE_ON: Partial<Record<OpsTabKey, { label: string; keys: string[] }>> = {
  contracts: { label: "Add a contract review policy, an execution policy or an IP review cadence policy", keys: ["review_policy_create", "execution_policy_create", "ip_review_policy_create"] },
  clauses: { label: "Create a template or propose a deviation rule", keys: ["template_create", "deviation_create"] },
  relationships: { label: "Open a relationship", keys: ["relationship_create"] },
  shares: { label: "Certify an ownership snapshot", keys: ["snapshot_certify"] },
  records: { label: "Record a corporate record", keys: ["crecord_create"] },
  signatures: { label: "Create a draft signature envelope", keys: ["envelope_create_draft"] },
  board: { label: "Schedule a meeting, raise a resolution, draft a voting policy or record an identity binding", keys: ["meeting_create", "resolution_create", "voting_policy_create", "identity_binding_record"] },
};

function Unavailable({ what, error }: { what: string; error: Pick<ApiError, "message"> }) {
  return (
    <div className="m-5 rounded-xl border border-amber-200 bg-amber-50/70 px-4 py-3 text-[12.5px] text-amber-900 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200">
      <span className="font-semibold">{what} could not be read.</span> {explainRegisterError(error.message)}
    </div>
  );
}

function Table({ list, hrefFor, empty }: { list: OpsList; hrefFor: (id: string) => string; empty: string }) {
  return (
    <div>
      {list.note && <p className="px-5 pt-4 text-[12px] text-slate-500">{list.note}</p>}
      {list.rows.length === 0 ? (
        <div className="px-5 py-10 text-center text-[13px] text-slate-500">{empty}</div>
      ) : (
        <div className="overflow-x-auto scrollbar-thin">
          <table className="min-w-full text-[12.5px]">
            <thead>
              <tr className="border-b border-slate-100 bg-slate-50/70 dark:border-slate-800 dark:bg-slate-800/30">
                {list.columns.map((c) => (
                  <th key={c} scope="col" className="whitespace-nowrap px-4 py-2.5 text-left text-[11.5px] font-semibold text-slate-500 first:pl-5 dark:text-slate-400">{c}</th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {list.rows.map((r) => (
                <tr key={r.id} className="align-middle hover:bg-slate-50/70 dark:hover:bg-slate-800/30">
                  {r.cells.map((c, i) => (
                    <td key={i} className="px-4 py-3 text-slate-700 first:pl-5 dark:text-slate-300">
                      {i === 0 ? <Link href={hrefFor(r.id)} className="font-medium text-navy-700 hover:underline dark:text-slate-100">{c || "Open"}</Link> : c}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

function Heading({ children }: { children: React.ReactNode }) {
  return <h3 className="px-5 pt-5 text-[13px] font-semibold text-navy-950 dark:text-slate-100">{children}</h3>;
}

function Drawer({ detail, closeHref, entityId, correlationId }: { detail: OpsDetail; closeHref: string; entityId: string; correlationId: string }) {
  const subOptions: Record<string, SubOption[]> = {};
  const unreadable = new Set<string>();
  for (const sec of detail.sections) {
    for (const key of sec.subCommand ?? []) {
      subOptions[key] = sec.items.filter((i) => i.actionFor?.includes(key)).map((i) => ({ value: i.id, label: i.title, version: i.version }));
      if (sec.error) unreadable.add(key);
    }
  }
  const commands = commandsFor(detail.kind as RegisterKind, detail.status).filter((c) => !c.needsSub || unreadable.has(c.key) || (subOptions[c.key]?.length ?? 0) > 0);
  const readOnly = ["snapshot"].includes(detail.kind);
  return (
    <section aria-label={detail.title} className="m-5 rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
      <header className="flex items-start justify-between gap-3 border-b border-slate-100 px-5 py-3.5 dark:border-slate-800">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="text-[14px] font-semibold text-navy-950 dark:text-slate-100">{detail.title}</h2>
          {detail.status && <Badge tone="neutral">{words(detail.status)}</Badge>}
        </div>
        <Link href={closeHref} aria-label="Close" className="rounded-md p-1 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"><X className="h-4 w-4" /></Link>
      </header>
      <div className={readOnly ? "p-5" : "grid gap-6 p-5 lg:grid-cols-[1fr_22rem]"}>
        <div className="space-y-5">
          <dl className="grid grid-cols-2 gap-x-6 gap-y-2 text-[12.5px] sm:grid-cols-3">
            {detail.facts.map(([k, v]) => (
              <div key={k}>
                <dt className="text-slate-500">{k}</dt>
                <dd className="break-words font-medium text-slate-800 dark:text-slate-200">{v || "—"}</dd>
              </div>
            ))}
          </dl>
          {detail.sections.map((sec) => (
            <div key={sec.label}>
              <h3 className="mb-1.5 text-[12px] font-semibold uppercase tracking-wide text-slate-500">{sec.label}</h3>
              {sec.error ? (
                <p className="rounded-lg border border-amber-200 bg-amber-50/70 px-3 py-2 text-[12.5px] text-amber-900 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200">Could not be read. {sec.error}</p>
              ) : sec.items.length === 0 ? (
                <p className="text-[12.5px] text-slate-500">None recorded.</p>
              ) : (
                <ul className="divide-y divide-slate-100 rounded-lg border border-slate-100 dark:divide-slate-800 dark:border-slate-800">
                  {sec.items.map((i) => (
                    <li key={i.id} className="flex items-start justify-between gap-3 px-3 py-2 text-[12.5px]">
                      <div>
                        <p className="whitespace-pre-wrap font-medium text-slate-800 dark:text-slate-200">{i.title}</p>
                        {i.lines.length > 0 && <p className="text-slate-500">{i.lines.join(" · ")}</p>}
                      </div>
                      {i.status && <Badge tone="neutral" className="shrink-0">{words(i.status)}</Badge>}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          ))}
        </div>
        {!readOnly && (
          <div className="border-t border-slate-100 pt-5 lg:border-l lg:border-t-0 lg:pl-6 lg:pt-0 dark:border-slate-800">
            <h3 className="mb-3 text-[12px] font-semibold uppercase tracking-wide text-slate-500">Act on this record</h3>
            {commands.length === 0 ? (
              <p className="text-[12.5px] text-slate-500">No further action applies: this record is {words(detail.status).toLowerCase()}.</p>
            ) : (
              <CommandPanel commands={commands} recordId={detail.id} entityId={entityId} correlationId={correlationId} subOptions={subOptions} rowVersion={detail.rowVersion} />
            )}
          </div>
        )}
      </div>
    </section>
  );
}

/** Compare a digest you computed with the one stored on the record. The service never reads the document, so a match says only that the two digests agree. */
async function DigestCheck({ identity, entity, recordId, digest }: { identity: Identity; entity: string; recordId: string; digest?: string }) {
  const result = digest ? await verifyRecordDigest(identity, recordId, digest) : null;
  const tone: Record<string, string> = { MATCH: "text-emerald-700 dark:text-emerald-300", MISMATCH: "text-red-700 dark:text-red-300", NO_DIGEST_STORED: "text-amber-800 dark:text-amber-200" };
  return (
    <section aria-label="Check a document digest" className="mx-5 mb-5 rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
      <h3 className="text-[13px] font-semibold text-navy-950 dark:text-slate-100">Check a document digest</h3>
      <form method="get" action="/admin/registers" className="mt-2 flex flex-wrap items-end gap-3">
        <input type="hidden" name="tab" value="records" />
        <input type="hidden" name="entity" value={entity} />
        <input type="hidden" name="open" value={recordId} />
        <input type="hidden" name="kind" value="crecord" />
        <div>
          <label htmlFor="digest" className="block text-[12px] font-medium text-slate-600 dark:text-slate-300">SHA-256 of the document</label>
          <input id="digest" name="digest" required defaultValue={digest} className="mt-1 w-96 max-w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 font-mono text-[12px] dark:border-slate-700 dark:bg-slate-900" />
        </div>
        <button type="submit" className="rounded-lg border border-slate-300 px-3 py-1.5 text-[13px] font-medium hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800">Compare</button>
      </form>
      {result && (result.ok ? (
        <p className={`mt-2 text-[12.5px] font-medium ${tone[result.data.result] ?? ""}`}>
          {result.data.result === "MATCH" ? "The digests match." : result.data.result === "MISMATCH" ? "The digests do not match." : "No digest is stored on this record, so there is nothing to compare."}
          <span className="ml-1 font-normal text-slate-500">
            This service did not read the document. Vault comparison: {result.data.document_check}
            {result.data.document_check_reason ? ` (${result.data.document_check_reason.toLowerCase().replace(/_/g, " ")})` : ""}
            {result.data.vault_content_hash ? `, vault hash ${result.data.vault_content_hash}` : ""}.
          </span>
        </p>
      ) : <p className="mt-2 text-[12.5px] text-amber-900 dark:text-amber-200">Could not be compared. {explainRegisterError(result.error.message)}</p>)}
    </section>
  );
}

/** The encumbrances across the entity's IP assets, for the IP tab. A failed read says so; it is never drawn as none. */
export async function IPEncumbranceRegister({ identity, entity, hrefFor }: { identity: Identity; entity: string; hrefFor: (assetId: string) => string }) {
  const r = await listIPEncumbrances(identity, entity);
  return (
    <div className="border-t border-slate-100 dark:border-slate-800">
      <Heading>Encumbrances across the register</Heading>
      {r.ok ? <Table list={r.data} hrefFor={hrefFor} empty="No encumbrance is recorded on any IP asset of this entity." /> : <Unavailable what="The encumbrance register" error={r.error} />}
    </div>
  );
}

/** A policy or binding register under a tab: heading, the service's note, the list. A failed read says so and is never drawn as an empty list. */
async function PolicyList({ heading, what, read, hrefFor, empty }: { heading: string; what: string; read: Promise<ApiResult<OpsList>>; hrefFor: (id: string) => string; empty: string }) {
  const r = await read;
  return (
    <div className="border-t border-slate-100 dark:border-slate-800">
      <Heading>{heading}</Heading>
      {r.ok ? <Table list={r.data} hrefFor={hrefFor} empty={empty} /> : <Unavailable what={what} error={r.error} />}
    </div>
  );
}

async function body(tab: OpsTabKey, identity: Identity, entity: string, params: Params, href: (open?: string, kind?: string) => string, correlationId: string): Promise<React.ReactNode> {
  const mk = (kind: string) => (id: string) => href(id, kind);
  switch (tab) {
    case "contracts": {
      const r = await listCommercialRegister(identity, entity);
      return (
        <>
          {r.ok ? <Table list={r.data} hrefFor={mk("contract")} empty="No contract is on the commercial register for this entity." /> : <Unavailable what="The commercial register" error={r.error} />}
          <ReviewPolicies identity={identity} hrefFor={mk("review_policy")} />
          <PolicyList heading="Execution policies" what="The execution policies" read={listExecutionPolicies(identity)} hrefFor={mk("execution_policy")} empty="No execution policy is defined, so no contract can record its execution until Legal supplies and approves one." />
          <PolicyList heading="IP review cadence policies" what="The IP review cadence policies" read={listIPReviewPolicies(identity, entity)} hrefFor={mk("ip_review_policy")} empty="No cadence policy is defined, so the labelled internal default of 12 months applies." />
        </>
      );
    }
    case "clauses": {
      const [c, t, d] = await Promise.all([listClauseRegister(identity, entity), listTemplateRegister(identity, entity), listDeviationRules(identity, entity)]);
      return (
        <>
          <Heading>Clauses</Heading>
          {c.ok ? <Table list={c.data} hrefFor={mk("clause")} empty="No clause is recorded for this entity." /> : <Unavailable what="The clause library" error={c.error} />}
          <div className="border-t border-slate-100 dark:border-slate-800"><Heading>Templates</Heading></div>
          {t.ok ? <Table list={t.data} hrefFor={mk("template")} empty="No template is recorded for this entity." /> : <Unavailable what="The templates" error={t.error} />}
          <div className="border-t border-slate-100 dark:border-slate-800"><Heading>Deviation rules</Heading></div>
          {d.ok ? <Table list={d.data} hrefFor={mk("deviation")} empty="No deviation rule is recorded for this entity." /> : <Unavailable what="The deviation rules" error={d.error} />}
          <ClauseLookups identity={identity} entity={entity} gp={params.gov ?? {}} />
        </>
      );
    }
    case "relationships": {
      const p = await listPipeline(identity, entity);
      return (
        <>
          <form method="get" action="/admin/registers" className="flex flex-wrap items-end gap-3 px-5 pt-5">
            <input type="hidden" name="tab" value="relationships" />
            <input type="hidden" name="entity" value={entity} />
            <input type="hidden" name="kind" value="relationship" />
            <div>
              <label htmlFor="rel-open" className="block text-[12px] font-medium text-slate-600 dark:text-slate-300">Open a relationship by id</label>
              <input id="rel-open" name="open" required className="mt-1 w-80 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-[13px] dark:border-slate-700 dark:bg-slate-900" />
            </div>
            <button type="submit" className="rounded-lg border border-slate-300 px-3 py-1.5 text-[13px] font-medium hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800">Open</button>
            <p className="w-full text-[12px] text-slate-500">The CRM keeps no list of relationships. They are reached from an opportunity below or by their id.</p>
          </form>
          <Heading>Pipeline</Heading>
          {p.ok ? <Table list={p.data} hrefFor={mk("opportunity")} empty="No opportunity is open or closed for this entity." /> : <Unavailable what="The pipeline" error={p.error} />}
        </>
      );
    }
    case "shares": {
      const [tx, sn] = await Promise.all([listShareTransactions(identity, entity), listSnapshots(identity, entity)]);
      let holder: React.ReactNode = null;
      if (params.holder) {
        const h = await getHolderPosition(identity, entity, params.holder, params.as_of || undefined);
        holder = h.ok ? (
          <div className="mx-5 mb-4 rounded-lg border border-slate-100 p-3 text-[12.5px] dark:border-slate-800">
            <p className="font-medium text-slate-800 dark:text-slate-200">Holder {h.data.holder_id} as of {h.data.as_of} <span className="ml-1 rounded bg-amber-50 px-1.5 py-0.5 text-[11px] font-semibold text-amber-700">Identity {h.data.identity}</span></p>
            {h.data.positions.length === 0 ? <p className="mt-1 text-slate-500">This holder has no position on that date.</p> : (
              <ul className="mt-1 text-slate-600 dark:text-slate-300">{h.data.positions.map((x) => <li key={x.class_code}>{x.class_code}: {x.quantity.toLocaleString("en-GB")} ({x.percent}%)</li>)}</ul>
            )}
          </div>
        ) : <Unavailable what="That holder's position" error={h.error} />;
      }
      return (
        <>
          <Heading>Holder position</Heading>
          <form method="get" action="/admin/registers" className="flex flex-wrap items-end gap-3 px-5 pb-4 pt-2">
            <input type="hidden" name="tab" value="shares" />
            <input type="hidden" name="entity" value={entity} />
            <div>
              <label htmlFor="holder" className="block text-[12px] font-medium text-slate-600 dark:text-slate-300">Holder id</label>
              <input id="holder" name="holder" required defaultValue={params.holder} className="mt-1 w-72 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-[13px] dark:border-slate-700 dark:bg-slate-900" />
            </div>
            <div>
              <label htmlFor="as_of" className="block text-[12px] font-medium text-slate-600 dark:text-slate-300">As of (optional)</label>
              <input id="as_of" name="as_of" type="date" defaultValue={params.as_of} className="mt-1 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-[13px] dark:border-slate-700 dark:bg-slate-900" />
            </div>
            <button type="submit" className="rounded-lg border border-slate-300 px-3 py-1.5 text-[13px] font-medium hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800">Show position</button>
          </form>
          {holder}
          <div className="border-t border-slate-100 dark:border-slate-800"><Heading>Share transactions</Heading></div>
          {tx.ok ? <Table list={tx.data} hrefFor={mk("share_txn")} empty="No share transaction is recorded for this entity." /> : <Unavailable what="The share transactions" error={tx.error} />}
          <div className="border-t border-slate-100 dark:border-slate-800"><Heading>Certified ownership snapshots</Heading></div>
          {sn.ok ? <Table list={sn.data} hrefFor={mk("snapshot")} empty="No ownership snapshot has been certified." /> : <Unavailable what="The ownership snapshots" error={sn.error} />}
        </>
      );
    }
    case "actions": {
      const r = await listActionRegister(identity, entity);
      return r.ok ? <Table list={r.data} hrefFor={mk("caction")} empty="No corporate action is recorded for this entity." /> : <Unavailable what="The corporate actions" error={r.error} />;
    }
    case "obligations": {
      const r = await listObligationRegister(identity, entity);
      return (
        <>
          {r.ok ? <Table list={r.data} hrefFor={mk("obligation")} empty="No contract obligation is recorded for this entity." /> : <Unavailable what="The contract obligations" error={r.error} />}
          <ObligationViews identity={identity} entity={entity} gp={params.gov ?? {}} hrefFor={mk("obligation")} />
        </>
      );
    }
    case "records": {
      const basis: RecordBasis = params.basis === "recorded" ? "recorded" : "effective";
      const [book, asOf, parked] = await Promise.all([listCorporateRecords(identity, entity), params.as_of ? getRecordsAsOf(identity, entity, params.as_of, basis, params.rtype) : Promise.resolve(null), listParkedEvents(identity, entity)]);
      return (
        <>
          <Heading>Look up the record book on a date</Heading>
          <form method="get" action="/admin/registers" className="flex flex-wrap items-end gap-3 px-5 pb-4 pt-2">
            <input type="hidden" name="tab" value="records" />
            <input type="hidden" name="entity" value={entity} />
            <div>
              <label htmlFor="rec-asof" className="block text-[12px] font-medium text-slate-600 dark:text-slate-300">As of</label>
              <input id="rec-asof" name="as_of" type="date" required defaultValue={params.as_of} className="mt-1 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-[13px] dark:border-slate-700 dark:bg-slate-900" />
            </div>
            <div>
              <label htmlFor="rec-basis" className="block text-[12px] font-medium text-slate-600 dark:text-slate-300">By</label>
              <select id="rec-basis" name="basis" defaultValue={basis} className="mt-1 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-[13px] dark:border-slate-700 dark:bg-slate-900">
                <option value="effective">Legal effective date</option>
                <option value="recorded">Date recorded</option>
              </select>
            </div>
            <div>
              <label htmlFor="rec-type" className="block text-[12px] font-medium text-slate-600 dark:text-slate-300">Type (optional)</label>
              <select id="rec-type" name="rtype" defaultValue={params.rtype ?? ""} className="mt-1 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-[13px] dark:border-slate-700 dark:bg-slate-900">
                <option value="">Any</option>
                {RECORD_TYPES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
              </select>
            </div>
            <button type="submit" className="rounded-lg border border-slate-300 px-3 py-1.5 text-[13px] font-medium hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800">Show</button>
          </form>
          {asOf && (asOf.ok ? <Table list={asOf.data} hrefFor={mk("crecord")} empty="No record was in force on that date." /> : <Unavailable what="The record book on that date" error={asOf.error} />)}
          <div className="border-t border-slate-100 dark:border-slate-800"><Heading>Record book</Heading></div>
          {book.ok ? <Table list={book.data} hrefFor={mk("crecord")} empty="No corporate record is recorded for this entity." /> : <Unavailable what="The record book" error={book.error} />}
          <div className="border-t border-slate-100 dark:border-slate-800"><Heading>Events that could not be delivered</Heading></div>
          <div className="px-5 pb-5 pt-2"><ParkedEventsView parked={parked} entityId={entity} correlationId={correlationId} /></div>
        </>
      );
    }
    case "signatures": {
      const r = await listEnvelopeRegister(identity, entity);
      return r.ok ? <Table list={r.data} hrefFor={mk("envelope")} empty="No signature envelope is recorded for this entity." /> : <Unavailable what="The signature envelopes" error={r.error} />;
    }
    case "board": {
      const r = await listBoard(identity, entity);
      if (!r.ok) return <Unavailable what="The board register" error={r.error} />;
      return (
        <>
          <Heading>Meetings</Heading>
          <Table list={r.data.meetings} hrefFor={mk("meeting")} empty="No board meeting is recorded for this entity." />
          <div className="border-t border-slate-100 dark:border-slate-800"><Heading>Resolutions</Heading></div>
          <Table list={r.data.resolutions} hrefFor={mk("resolution")} empty="No resolution is recorded for this entity." />
          <PolicyList heading="Voting policies" what="The voting policies" read={listVotingPolicies(identity, entity)} hrefFor={mk("voting_policy")} empty="No voting policy is defined, so no resolution can open for voting until Legal supplies and approves one." />
          <PolicyList heading="Identity bindings" what="The identity bindings" read={listIdentityBindings(identity, entity)} hrefFor={mk("identity_binding")} empty="No identity binding is recorded, so no ballot can count yet." />
        </>
      );
    }
  }
}

export async function OpsTab({ tab, identity, entity, params, correlationId }: { tab: OpsTabKey; identity: Identity; entity: string; params: Params; correlationId: string }) {
  const href = (open?: string, kind?: string): string => {
    const p = new URLSearchParams({ tab, entity });
    if (open) p.set("open", open);
    if (kind) p.set("kind", kind);
    return `/admin/registers?${p.toString()}`;
  };
  const closeHref = href();

  let drawer: React.ReactNode = null;
  if (params.open) {
    const kind = KINDS.find((k) => k === params.kind);
    if (!kind || !KINDS_OF[tab].includes(kind)) {
      drawer = <Unavailable what="That record" error={{ message: "It is not a record of this tab." }} />;
    } else {
      const detail: ApiResult<OpsDetail> = await getGovernedDetail(identity, kind, params.open, params.gov ?? {}, entity);
      drawer = detail.ok ? (
        <>
          <Drawer detail={detail.data} closeHref={closeHref} entityId={entity} correlationId={correlationId} />
          {kind === "crecord" && <DigestCheck identity={identity} entity={entity} recordId={params.open} digest={params.digest} />}
          <DrawerLookups kind={kind} tab={tab} entity={entity} openId={params.open} gp={params.gov ?? {}} />
        </>
      ) : <Unavailable what="That record" error={detail.error} />;
    }
  }
  const create = CREATE_ON[tab];
  return (
    <>
      {drawer}
      {create && (
        <details className="m-5 rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
          <summary className="cursor-pointer px-5 py-3 text-[13px] font-semibold text-navy-950 dark:text-slate-100">{create.label}</summary>
          <div className="border-t border-slate-100 p-5 dark:border-slate-800">
            <CommandPanel commands={create.keys.map((k) => COMMAND_BY_KEY.get(k)!)} entityId={entity} correlationId={correlationId} />
          </div>
        </details>
      )}
      {await body(tab, identity, entity, params, href, correlationId)}
    </>
  );
}
