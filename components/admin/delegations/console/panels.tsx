// The three panels under the KPI row (262px tall; 556 / 424 / 461 wide in the
// mock): the authority chain of one grant, the expiry watchlist, and the
// guardrails the service enforces. Each heading link opens the matching tab.

import Link from "next/link";
import type { ReactNode } from "react";
import { ArrowRight, Check, CircleCheck, History, ShieldCheck, TriangleAlert, UserRound } from "lucide-react";
import { cn } from "@/lib/utils";
import type { DelegationGrant } from "@/lib/api/delegations";
import {
  actionLabel,
  daysLeft,
  daysText,
  decisionOf,
  EXPIRY_WINDOW_DAYS,
  href,
  limitText,
  stateOf,
  type Names,
  type Query,
} from "@/lib/delegated-authority";
import { CARD, CHIP, INK, LINK, MUTED } from "./palette";

function Panel({
  title,
  sub,
  link,
  linkLabel,
  children,
  className,
  testId,
}: {
  title: string;
  sub: string;
  link: string;
  linkLabel: string;
  children: ReactNode;
  className?: string;
  testId: string;
}) {
  return (
    <section data-testid={testId} className={cn(CARD, "flex flex-col px-[16px] pb-[14px] pt-[15px] @min-[80rem]:h-[262px]", className)}>
      <div className="flex items-baseline justify-between gap-3">
        <h2 className={cn("truncate text-[14.5px] font-semibold leading-[20px]", INK)}>{title}</h2>
        <Link href={link} scroll={false} className={cn("inline-flex shrink-0 items-center gap-1 text-[11.5px] font-semibold", LINK)}>
          {linkLabel} <ArrowRight className="h-[12px] w-[12px]" aria-hidden />
        </Link>
      </div>
      <p className={cn("mt-[2px] truncate text-[11.5px] leading-[16px]", MUTED)}>{sub}</p>
      <div className="mt-[14px] min-h-0 flex-1">{children}</div>
    </section>
  );
}

function Empty({ children }: { children: ReactNode }) {
  return <div className={cn("flex h-full min-h-[120px] items-center justify-center rounded-[8px] border border-dashed border-[#e3e8ef] px-4 text-center text-[12px] dark:border-slate-700", MUTED)}>{children}</div>;
}

// ── authority chain ──────────────────────────────────────────────────────────

function ChainBox({ kicker, name, sub, gold, icon }: { kicker: string; name: string; sub: string; gold?: boolean; icon: ReactNode }) {
  return (
    <div
      className={cn(
        "min-w-0 flex-1 rounded-[8px] border px-[11px] py-[10px]",
        gold
          ? "border-[#efd9a8] bg-[#fff8ea] dark:border-amber-500/30 dark:bg-amber-500/10"
          : "border-[#dfe8f4] bg-[#f7faff] dark:border-slate-700 dark:bg-slate-800/40",
      )}
    >
      <span
        className={cn(
          "flex h-[26px] w-[26px] items-center justify-center rounded-[6px]",
          gold ? "bg-[#fcebc6] text-[#b98222]" : "bg-[#e3eefb] text-[#2a6cb0]",
        )}
      >
        {icon}
      </span>
      <p className={cn("mt-[13px] text-[9.5px] font-medium uppercase tracking-[0.04em]", MUTED)}>{kicker}</p>
      <p className={cn("mt-[3px] truncate text-[12.5px] font-semibold leading-[17px]", INK)} title={name}>
        {name}
      </p>
      <p className={cn("mt-[3px] truncate text-[10.5px] leading-[14px]", MUTED)} title={sub}>
        {sub}
      </p>
    </div>
  );
}

export function ChainPanel({ grant, names, query, now }: { grant: DelegationGrant | undefined; names: Names; query: Query; now: number }) {
  const fmt = (v: string) => new Intl.DateTimeFormat("en-GB", { day: "2-digit", month: "short", year: "numeric" }).format(new Date(v));
  const decision = grant ? decisionOf(grant) : null;
  const chips: [string, boolean][] = grant
    ? [
        ["Tenant isolation enforced", true],
        [decision!.label === "Own authority" ? "Own authority" : "Independent approval", false],
        ["No onward delegation", false],
        ["Full audit trail", false],
      ]
    : [];
  return (
    <Panel
      testId="da-chain"
      title="Authority chain & bounded delegation"
      sub="A delegate cannot exercise more authority than the approved grant permits"
      link={href(query, { tab: "matrix", id: undefined, page: undefined })}
      linkLabel="Inspect authority matrix"
    >
      {grant ? (
        <div className="flex h-full flex-col">
          <Link href={href(query, { id: grant.delegation_id })} scroll={false} className="flex items-stretch gap-[6px] rounded-[8px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1b4b7a]/40" title="Open this grant's details">
            <ChainBox
              kicker="Delegator"
              name={names.person(grant.delegator_principal_id)}
              sub={grant.created_by_principal_id !== grant.delegator_principal_id ? `Arranged by ${names.person(grant.created_by_principal_id)}` : "Gives own authority"}
              icon={<UserRound className="h-[15px] w-[15px]" aria-hidden />}
            />
            <ArrowRight className="mt-[46px] h-[18px] w-[18px] shrink-0 text-[#c69751]" aria-hidden />
            <ChainBox
              gold
              kicker="Authorized grant"
              name={actionLabel(grant.action_type)}
              sub={`${names.entity(grant.legal_entity_id)} · ${limitText(grant)}`}
              icon={<ShieldCheck className="h-[15px] w-[15px]" aria-hidden />}
            />
            <ArrowRight className="mt-[46px] h-[18px] w-[18px] shrink-0 text-[#c69751]" aria-hidden />
            <ChainBox
              kicker="Delegate"
              name={names.person(grant.delegate_principal_id)}
              sub={stateOf(grant, now) === "scheduled" ? `Starts ${fmt(grant.effective_from)}` : `${stateOf(grant, now) === "expired" ? "Ended" : "Expires"} ${fmt(grant.effective_to)}`}
              icon={<UserRound className="h-[15px] w-[15px]" aria-hidden />}
            />
          </Link>
          <div className="mt-[13px] flex flex-wrap gap-[7px] overflow-hidden @min-[80rem]:h-[27px]">
            {chips.map(([label, green]) => (
              <span
                key={label}
                className={cn(
                  "inline-flex h-[27px] items-center gap-1 whitespace-nowrap rounded-[6px] border px-[8px] text-[10px] font-medium",
                  green
                    ? "border-[#cfe7d9] bg-[#ecf7f0] text-[#2b7a52] dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-300"
                    : "border-[#e3e8ef] bg-white text-[#3c4655] dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300",
                )}
              >
                {green && <Check className="h-[11px] w-[11px]" aria-hidden />}
                {label}
              </span>
            ))}
          </div>
        </div>
      ) : (
        <Empty>No delegation is in force. Request one with the gold button above.</Empty>
      )}
    </Panel>
  );
}

// ── expiry watchlist ─────────────────────────────────────────────────────────

export function WatchlistPanel({ grants, names, query, now }: { grants: DelegationGrant[]; names: Names; query: Query; now: number }) {
  return (
    <Panel
      testId="da-watchlist"
      title="Expiry & action watchlist"
      sub="Live delegated grants whose authority ends soonest"
      link={href(query, { tab: "expiring", id: undefined, page: undefined })}
      linkLabel="Open worklist"
    >
      {grants.length === 0 ? (
        <Empty>Nothing is live, so nothing is about to expire.</Empty>
      ) : (
        <ul className="-mt-[12px] divide-y divide-[#eef1f5] dark:divide-slate-800">
          {grants.map((g) => {
            const end = new Date(g.effective_to);
            const days = daysLeft(g, now);
            const state = stateOf(g, now);
            const tone = days <= EXPIRY_WINDOW_DAYS ? CHIP.amber : CHIP.slate;
            return (
              <li key={g.delegation_id}>
                <Link
                  href={href(query, { id: g.delegation_id })}
                  scroll={false}
                  className="flex h-[65px] items-center gap-[12px] rounded-[6px] px-[2px] hover:bg-[#f7f9fc] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#1b4b7a]/40 dark:hover:bg-slate-800/50"
                >
                  <span className="flex h-[40px] w-[36px] shrink-0 flex-col items-center justify-center rounded-[6px] bg-[#f1f5fa] dark:bg-slate-800">
                    <span className={cn("text-[8.5px] font-semibold uppercase leading-none", MUTED)}>
                      {end.toLocaleString("en-GB", { month: "short" })}
                    </span>
                    <span className={cn("mt-[3px] text-[16px] font-bold leading-none tabular-nums", INK)}>{String(end.getDate()).padStart(2, "0")}</span>
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className={cn("block truncate text-[12px] font-semibold leading-[16px]", INK)}>{actionLabel(g.action_type)}</span>
                    <span className={cn("mt-[3px] block truncate text-[10.5px] leading-[13px]", MUTED)}>
                      {names.person(g.delegator_principal_id)} → {names.person(g.delegate_principal_id)} · {state === "pending" ? "Pending" : state === "suspended" ? "Suspended" : names.entity(g.legal_entity_id)}
                    </span>
                  </span>
                  <span className={cn("inline-flex h-[22px] shrink-0 items-center rounded-[6px] px-[8px] text-[10.5px] font-semibold", tone)}>{daysText(days)}</span>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </Panel>
  );
}

// ── guardrails ───────────────────────────────────────────────────────────────

export function GuardrailsPanel({
  toReview,
  refusals30d,
  approvalBound = [],
  query,
}: {
  toReview: number;
  refusals30d: number | null;
  /** Action types whose delegation needs a workflow approval (approval-bound). */
  approvalBound?: string[];
  query: Query;
}) {
  // The service's own count of refused attempts (self-dealing, a delegator
  // lacking the authority or its limit, duty conflicts, self-approval…): the
  // evidence that the bound is enforced, one click from the attempts.
  const refused = refusals30d ?? 0;
  const rows: { icon: ReactNode; title: string; sub: string; chip: string; tone: "green" | "amber"; link?: string; testId?: string; hint?: string }[] = [
    {
      icon: <ShieldCheck className="h-[17px] w-[17px]" aria-hidden />,
      title: "Bounded by delegator authority",
      sub:
        refusals30d === null
          ? "Never exceeds the delegator's own authority, limit or entity"
          : refused
            ? `${refused} attempt${refused === 1 ? "" : "s"} to exceed it refused in 30 days`
            : "No attempt to exceed it in 30 days",
      chip: refused ? `${refused} refused` : "Enforced",
      tone: refused ? "amber" : "green",
      link: refusals30d === null ? undefined : href(query, { tab: "refusals", id: undefined, page: undefined }),
      testId: "da-guard-refusals",
    },
    {
      icon: <CircleCheck className="h-[17px] w-[17px]" aria-hidden />,
      title: "Independent approval",
      sub: approvalBound.length
        ? `Maker-checker and SoD; ${approvalBound.length} action${approvalBound.length === 1 ? "" : "s"} also need a workflow approval`
        : "Maker-checker and SoD validation",
      chip: approvalBound.length ? "Workflow-bound" : "Required",
      tone: "green",
      testId: "da-guard-workflow",
      hint: approvalBound.length ? `Approval-bound: ${approvalBound.join(", ")}` : undefined,
    },
    {
      icon: <TriangleAlert className="h-[17px] w-[17px]" aria-hidden />,
      title: "Exception and conflict queue",
      sub: toReview ? `${toReview} grant${toReview === 1 ? "" : "s"} awaiting approval or on hold` : "Nothing awaiting approval or on hold",
      chip: toReview ? `${toReview} to review` : "Clear",
      tone: toReview ? "amber" : "green",
      link: href(query, { tab: "queue", id: undefined, page: undefined }),
    },
    {
      icon: <History className="h-[17px] w-[17px]" aria-hidden />,
      title: "Expiry, revocation and evidence",
      sub: "Automatic end-of-term expiry + audit events",
      chip: "Configured",
      tone: "green",
    },
  ];
  return (
    <Panel
      testId="da-guardrails"
      className="pb-0"
      title="Decision and safety guardrails"
      sub="Governance gates for creation, exercise and revocation"
      link={href(query, { tab: "exceptions", id: undefined, page: undefined })}
      linkLabel="Review exception register"
    >
      <ul className="-mt-[14px] divide-y divide-[#eef1f5] dark:divide-slate-800">
        {rows.map((r) => {
          const body = (
            <>
              <span
                className={cn(
                  "flex h-[32px] w-[32px] shrink-0 items-center justify-center rounded-[8px]",
                  r.tone === "green" ? "bg-[#eaf8f1] text-[#23935f] dark:bg-emerald-500/15 dark:text-emerald-300" : "bg-[#fdf3df] text-[#c98a2b] dark:bg-amber-500/15 dark:text-amber-300",
                )}
              >
                {r.icon}
              </span>
              <span className="min-w-0 flex-1">
                <span className={cn("block truncate text-[11.5px] font-semibold leading-[15px]", INK)}>{r.title}</span>
                <span className={cn("mt-[2px] block truncate text-[10px] leading-[13px]", MUTED)}>{r.sub}</span>
              </span>
              <span className={cn("inline-flex h-[20px] shrink-0 items-center rounded-[5px] px-[7px] text-[10px] font-semibold", CHIP[r.tone])}>{r.chip}</span>
            </>
          );
          return (
            <li key={r.title} title={r.hint}>
              {r.link ? (
                <Link href={r.link} scroll={false} data-testid={r.testId} className="flex h-[52px] items-center gap-[10px] rounded-[6px] hover:bg-[#f7f9fc] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#1b4b7a]/40 dark:hover:bg-slate-800/50">
                  {body}
                </Link>
              ) : (
                <div className="flex h-[52px] items-center gap-[10px]" data-testid={r.testId}>
                  {body}
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </Panel>
  );
}
