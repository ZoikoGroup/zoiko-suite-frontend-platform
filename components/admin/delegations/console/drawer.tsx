// "Delegation details & authorization evidence": the right-hand card of the
// register (353px in the mock). Sub-tabs are links (?pane=), so a pane can be
// shared; the footer holds the one command the grant's state allows.

import Link from "next/link";
import type { ReactNode } from "react";
import { CircleCheck, Info, X } from "lucide-react";
import { cn } from "@/lib/utils";
import type { DelegationGrant, HistoryEntry } from "@/lib/api/delegations";
import {
  PANES,
  STATE_HINT,
  STATE_LABEL,
  actionLabel,
  canApprove,
  decisionOf,
  eventsFromHistory,
  eventsOf,
  grantRef,
  href,
  initialsOf,
  limitText,
  stateOf,
  workflowStage,
  type Names,
  type PaneKey,
  type Query,
} from "@/lib/delegated-authority";
import { GrantActions } from "./actions-client";
import { CHIP, INK, MUTED, STATE_TONE } from "./palette";

const fmt = (v: string | null | undefined, time = true) =>
  v
    ? new Intl.DateTimeFormat("en-GB", { day: "2-digit", month: "short", year: "numeric", ...(time ? { hour: "2-digit", minute: "2-digit" } : {}) }).format(new Date(v))
    : "—";

function Facts({ rows }: { rows: [string, ReactNode][] }) {
  return (
    <dl className="divide-y divide-[#eef1f5] dark:divide-slate-800">
      {rows.map(([k, v]) => (
        <div key={k} className="flex min-h-[26px] items-center justify-between gap-3 py-[4px]">
          <dt className={cn("shrink-0 text-[10.5px]", MUTED)}>{k}</dt>
          <dd className={cn("min-w-0 truncate text-right text-[10.5px] font-semibold", INK)}>{v}</dd>
        </div>
      ))}
    </dl>
  );
}

function Kicker({ children }: { children: ReactNode }) {
  return <p className={cn("mb-[8px] mt-[14px] text-[9.5px] font-semibold uppercase tracking-[0.06em]", MUTED)}>{children}</p>;
}

export function DelegationDrawer({
  g,
  names,
  query,
  pane,
  now,
  me,
  closeHref,
  extendKey,
  history,
  people = [],
}: {
  /** People who may be asked to approve an approval-bound grant. */
  people?: [string, string][];
  /** The grant's lifecycle history from the service (oldest first); null when it could not be read, undefined when not loaded. */
  history?: HistoryEntry[] | null;
  g: DelegationGrant;
  names: Names;
  query: Query;
  pane: PaneKey;
  now: number;
  me: string;
  closeHref: string;
  extendKey: string;
}) {
  const state = stateOf(g, now);
  const decision = decisionOf(g);
  const delegate = names.person(g.delegate_principal_id);
  const ref = grantRef(g.delegation_id);
  const scope = [
    names.entity(g.legal_entity_id),
    "No onward grant",
    ...(g.authority_limit_cents && g.authority_limit_currency ? [limitText({ ...g, authority_limit_quantity: null })] : []),
    ...(g.authority_limit_quantity ? [`max ${g.authority_limit_quantity} uses`] : []),
    `${actionLabel(g.action_type)} only`,
  ];
  const evidenceReady = !!g.reason && (g.approval_method === "DELEGATOR_SELF" || !!g.approved_at);

  let body: ReactNode;
  if (pane === "authority") {
    body = (
      <>
        <div className="rounded-[8px] border border-[#e3e8ef] bg-[#fafbfd] px-[13px] py-[11px] dark:border-slate-700 dark:bg-slate-800/40">
          <p className={cn("text-[9.5px] font-medium uppercase tracking-[0.05em]", MUTED)}>Effective delegated authority</p>
          <p className={cn("mt-[3px] text-[15px] font-semibold leading-[20px]", INK)}>
            {actionLabel(g.action_type)}
            {g.authority_limit_cents && g.authority_limit_currency ? ` · ${limitText({ ...g, authority_limit_quantity: null })}` : ""}
          </p>
          <p className={cn("mt-[3px] text-[10.5px]", MUTED)}>{names.entity(g.legal_entity_id)} · Entity and action bound</p>
        </div>
        <div className="mt-[10px]">
          <Facts
            rows={[
              ["Delegator", names.person(g.delegator_principal_id)],
              ["Delegate", delegate],
              ["Tenant / Entity", names.entity(g.legal_entity_id)],
              ["Starts", fmt(g.effective_from)],
              ["Expires", fmt(g.effective_to)],
              ["Approving authority", g.approved_by_principal_id ? names.person(g.approved_by_principal_id) : decision.label],
              ["Action code", <span key="a" className="font-mono">{g.action_type}</span>],
              [
                "SoD check",
                state === "pending"
                  ? "Checked again on approval"
                  : !g.approval_method || g.approval_method === "LEGACY_UNRECORDED"
                    ? "Not recorded"
                    : "Passed when granted",
              ],
              ["Revocation rule", "Immediate + auto-expiry"],
            ]}
          />
        </div>
        <Kicker>Scope restrictions</Kicker>
        <div className="flex flex-wrap gap-[6px]">
          {scope.map((s) => (
            <span key={s} className="inline-flex h-[24px] items-center rounded-[5px] bg-[#eef4fb] px-[8px] text-[10.5px] font-medium text-[#2b5a8a] dark:bg-blue-500/10 dark:text-blue-300">
              {s}
            </span>
          ))}
        </div>
        <div
          className={cn(
            "mt-[12px] rounded-[8px] border px-[12px] py-[10px]",
            evidenceReady ? "border-[#cfe7d9] bg-[#ecf7ef] dark:border-emerald-500/30 dark:bg-emerald-500/10" : "border-[#f1dfb8] bg-[#fdf6e7] dark:border-amber-500/30 dark:bg-amber-500/10",
          )}
        >
          <p className={cn("flex items-center gap-1.5 text-[11.5px] font-semibold", evidenceReady ? "text-[#1f7a4c] dark:text-emerald-300" : "text-[#9a6a17] dark:text-amber-300")}>
            {evidenceReady ? <CircleCheck className="h-[13px] w-[13px]" aria-hidden /> : <Info className="h-[13px] w-[13px]" aria-hidden />}
            {evidenceReady ? "Authorization ready for audit" : "Evidence incomplete"}
          </p>
          <p className={cn("mt-[3px] pl-[19px] text-[10px] leading-[14px]", evidenceReady ? "text-[#3d7a5a] dark:text-emerald-200/80" : "text-[#8a6a2a] dark:text-amber-200/80")}>
            {evidenceReady
              ? "Versioned grant, recorded approval, bounded scope and a stated reason, with lifecycle events in the audit trail."
              : g.status === "PROPOSED"
                ? "Not yet approved. It becomes evidence-complete once approved."
                : "No reason or approval is recorded on this grant (it predates those records)."}
          </p>
        </div>
        <div className="mt-[8px]">
          <Facts
            rows={[
              ["Evidence reference", <span key="c" className="font-mono" title={g.correlation_id}>{g.correlation_id.slice(0, 18)}</span>],
              ["Last changed", fmt(g.updated_at)],
            ]}
          />
        </div>
      </>
    );
  } else if (pane === "conditions") {
    body = (
      <>
        <Facts
          rows={[
            ["Action", actionLabel(g.action_type)],
            ["Monetary limit", g.authority_limit_cents && g.authority_limit_currency ? limitText({ ...g, authority_limit_quantity: null }) : "Delegator's own limit"],
            ["Max uses", g.authority_limit_quantity ? String(g.authority_limit_quantity) : "No count limit"],
            ["Legal entity", names.entity(g.legal_entity_id)],
            ["Window", `${fmt(g.effective_from, false)} → ${fmt(g.effective_to, false)}`],
            ["Onward delegation", "Not allowed"],
            ["Version", `v${g.version ?? "—"}`],
          ]}
        />
        <Kicker>Reason</Kicker>
        <p className={cn("rounded-[8px] bg-[#f6f8fb] px-[12px] py-[10px] text-[11.5px] leading-[16px] dark:bg-slate-800/60", g.reason ? "text-[#2b3445] dark:text-slate-200" : MUTED)}>
          {g.reason || "No reason recorded (granted before reasons were required)."}
        </p>
        {g.suspension_reason && (
          <>
            <Kicker>Suspension reason</Kicker>
            <p className="rounded-[8px] bg-[#fdf0f2] px-[12px] py-[10px] text-[11.5px] leading-[16px] text-[#8a2a3a] dark:bg-rose-500/10 dark:text-rose-200">{g.suspension_reason}</p>
          </>
        )}
      </>
    );
  } else if (pane === "approvals") {
    body = (
      <>
        <Facts
          rows={[
            ["Requested by", names.person(g.created_by_principal_id)],
            ["Requested", fmt(g.created_at)],
            ["Decision", decision.label],
            ["Approved by", g.approved_by_principal_id ? names.person(g.approved_by_principal_id) : g.approval_method === "DELEGATOR_SELF" ? names.person(g.delegator_principal_id) : "—"],
            ["Approved", fmt(g.approved_at ?? (g.approval_method === "DELEGATOR_SELF" ? g.created_at : null))],
            ...(g.workflow_bound
              ? ([
                  ["Workflow approval", "Required (approval-bound action)"],
                  ["Sent to", g.approval_workflow_approver_id ? names.person(g.approval_workflow_approver_id) : "Not requested yet"],
                  [
                    "Workflow",
                    g.approval_workflow_id ? (
                      <Link
                        key="w"
                        href={`/admin/workflows/${g.approval_workflow_id}`}
                        className="font-mono text-[#1b4b7a] underline-offset-2 hover:underline dark:text-blue-300"
                        title={`Open the approval in Workflows (${g.approval_workflow_id})`}
                        data-testid="da-workflow-id"
                        data-workflow={g.approval_workflow_id}
                      >
                        {g.approval_workflow_id.slice(0, 8)}
                      </Link>
                    ) : (
                      "—"
                    ),
                  ],
                ] as [string, ReactNode][])
              : []),
            ...(g.suspended_at ? ([["Suspended by", names.person(g.suspended_by_principal_id)], ["Suspended", fmt(g.suspended_at)]] as [string, ReactNode][]) : []),
            ...(g.revoked_at ? ([["Revoked by", names.person(g.revoked_by_principal_id)], ["Revoked", fmt(g.revoked_at)]] as [string, ReactNode][]) : []),
          ]}
        />
        <p className={cn("mt-[12px] rounded-[8px] bg-[#f6f8fb] px-[12px] py-[10px] text-[10.5px] leading-[15px] dark:bg-slate-800/60", MUTED)}>{decision.hint}</p>
      </>
    );
  } else {
    const fromHistory = !!history && history.length > 0;
    const events = fromHistory ? [...eventsFromHistory(history)].reverse() : eventsOf(g);
    body = (
      <ol className="relative ml-[6px] border-l border-[#e3e8ef] pl-[16px] dark:border-slate-700" data-testid="da-history" data-source={fromHistory ? "service" : "grant"}>
        {events.map((e) => (
          <li key={e.key} className="relative pb-[14px] last:pb-0">
            <span className="absolute -left-[21px] top-[3px] h-[9px] w-[9px] rounded-full border-2 border-white bg-[#1b4b7a] dark:border-slate-900 dark:bg-blue-400" />
            <p className={cn("text-[11.5px] font-semibold", INK)}>
              {e.label}
              {e.version ? <span className={cn("ml-1.5 font-normal", MUTED)}>v{e.version}</span> : null}
            </p>
            <p className={cn("text-[10px]", MUTED)}>
              {fmt(e.at)} · {e.actor ? names.person(e.actor) : "System"}
            </p>
            {e.detail && <p className="mt-[2px] text-[10.5px] text-[#2b3445] dark:text-slate-300">{e.detail}</p>}
          </li>
        ))}
        <li className={cn("pt-[10px] text-[10px] leading-[14px]", MUTED)}>
          {fromHistory
            ? "Every change is kept in the service's append-only history; nothing is overwritten or deleted."
            : history === null
              ? "The service's history could not be read, so only the steps kept on the grant itself are shown (resumes and extensions are missing)."
              : "Only the steps kept on the grant itself are shown."}
        </li>
      </ol>
    );
  }

  return (
    <aside data-testid="da-drawer" aria-label={`Delegation ${ref}`} className="flex h-full min-h-0 flex-col">
      <div className="flex h-[40px] shrink-0 items-center justify-between border-b border-[#edf0f4] bg-[#f8f9fc] px-[13px] dark:border-slate-800 dark:bg-slate-800/40">
        <h2 className={cn("truncate text-[12px] font-semibold", INK)}>Delegation details &amp; authorization evidence</h2>
        <Link href={closeHref} scroll={false} aria-label="Close details" className="rounded p-0.5 text-[#8a93a0] hover:bg-slate-200/60 hover:text-[#3c4655] dark:hover:bg-slate-700">
          <X className="h-[15px] w-[15px]" />
        </Link>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto px-[13px] pb-[12px] scrollbar-thin">
        <div className="flex items-start gap-[10px] pt-[14px]">
          <span className="flex h-[36px] w-[36px] shrink-0 items-center justify-center rounded-full bg-[#e9f1fb] text-[12px] font-semibold text-[#1b4b7a] ring-1 ring-[#d8e4f2] dark:bg-blue-500/15 dark:text-blue-200 dark:ring-blue-500/30">
            {initialsOf(delegate)}
          </span>
          <div className="min-w-0 flex-1">
            <p className={cn("truncate text-[13.5px] font-semibold leading-[18px]", INK)}>{delegate}</p>
            <p className={cn("truncate text-[10px] leading-[14px]", MUTED)}>
              <span title={g.delegation_id}>{ref}</span> · delegated by {names.person(g.delegator_principal_id)}
            </p>
          </div>
          <span title={STATE_HINT[state]} className={cn("inline-flex h-[22px] shrink-0 items-center rounded-[5px] px-[8px] text-[10.5px] font-semibold", CHIP[STATE_TONE[state]])}>
            {STATE_LABEL[state]}
          </span>
        </div>

        <nav aria-label="Details sections" className="mt-[10px] flex gap-[16px] border-b border-[#edf0f4] dark:border-slate-800">
          {PANES.map((p) => {
            const on = p.key === pane;
            return (
              <Link
                key={p.key}
                href={href(query, { pane: p.key })}
                scroll={false}
                aria-current={on ? "page" : undefined}
                className={cn(
                  "relative -mb-px whitespace-nowrap pb-[9px] text-[10.5px]",
                  on ? "font-semibold text-[#0d1f3c] dark:text-white" : "text-[#727b87] hover:text-[#0d1f3c] dark:text-slate-400",
                )}
              >
                {p.label}
                {on && <span className="absolute inset-x-0 bottom-0 h-[2px] rounded-full bg-[#c69751]" />}
              </Link>
            );
          })}
        </nav>

        <div className="pt-[12px]">{body}</div>
      </div>

      <GrantActions
        g={{
          id: g.delegation_id,
          entity: g.legal_entity_id,
          version: g.version ?? 0,
          ref,
          to: g.effective_to,
          state,
          extendKey,
          workflow: workflowStage(g),
          parties: [g.created_by_principal_id, g.delegator_principal_id, g.delegate_principal_id],
          bound: !!g.workflow_bound,
        }}
        auditHref={href(query, { pane: "history" })}
        canApprove={canApprove(g, me)}
        people={people}
      />
    </aside>
  );
}
