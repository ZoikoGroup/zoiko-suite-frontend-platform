// The five KPI cards of the mock (each 120px tall). Every card is a link to the
// rows it counts.

import Link from "next/link";
import { CalendarClock, Clock3, LockKeyhole, TriangleAlert, UsersRound, type LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import { EXPIRY_WINDOW_DAYS, href, type Kpis, type Query } from "@/lib/delegated-authority";
import { CARD, INK, MUTED, TILE, WORD } from "./palette";

type Card = {
  key: string;
  label: string;
  value: number | null;
  word: string;
  helper: string;
  tone: keyof typeof TILE;
  icon: LucideIcon;
  link: string;
  title: string;
};

export function DelegationKpis({ kpis, query, unread }: { kpis: Kpis; query: Query; unread: boolean }) {
  const reset = { q: undefined, entity: undefined, status: undefined, action: undefined, party: undefined, page: undefined, id: undefined, pane: undefined };
  const cards: Card[] = [
    {
      key: "active",
      label: "Active delegations",
      value: unread ? null : kpis.active,
      word: "Within scope",
      helper: "approved and time-bounded",
      tone: "blue",
      icon: UsersRound,
      link: href(query, { ...reset, tab: undefined, status: "active" }),
      title: "Approved grants in force now or starting soon. Open the register filtered to them.",
    },
    {
      key: "pending",
      label: "Awaiting approval",
      value: unread ? null : kpis.pending,
      word: kpis.pendingForMe > 0 ? `${kpis.pendingForMe} for you` : "None for you",
      helper: "independent decision required",
      tone: "amber",
      icon: Clock3,
      link: href(query, { ...reset, tab: "queue" }),
      title: "Proposals that confer nothing until the delegator or an independent administrator approves them.",
    },
    {
      key: "expiring",
      label: `Expiring within ${EXPIRY_WINDOW_DAYS} days`,
      value: unread ? null : kpis.expiring,
      word: "Renew or revoke",
      helper: "delegated scopes",
      tone: "amber",
      icon: CalendarClock,
      link: href(query, { ...reset, tab: "expiring" }),
      title: `Grants in force whose authority ends within ${EXPIRY_WINDOW_DAYS} days.`,
    },
    {
      key: "sod",
      label: "Policy / SoD exceptions",
      value: kpis.sod,
      word: kpis.sod === null ? "Not visible" : kpis.sodRequested ? `${kpis.sodRequested} to decide` : "Block or remediate",
      helper: kpis.sod === null ? "needs the authorization admin read" : "incompatible authority",
      tone: "red",
      icon: TriangleAlert,
      link: href(query, { ...reset, tab: "exceptions" }),
      title: "Duty-conflict exceptions in authorization-svc that are requested or approved and still running.",
    },
    {
      key: "elevated",
      label: "Emergency elevation",
      value: kpis.elevated,
      word: kpis.elevated === null ? "Not visible" : "JIT + oversight",
      helper: kpis.elevated === null ? "needs the authorization admin read" : "temporary break-glass grants",
      tone: "green",
      icon: LockKeyhole,
      link: "/admin/authorization?tab=elevated",
      title: "Break-glass and just-in-time sessions active now (Authorization › Elevated access).",
    },
  ];

  return (
    <div className="grid grid-cols-1 gap-[14px] @min-[40rem]:grid-cols-2 @min-[64rem]:grid-cols-3 @min-[80rem]:grid-cols-5">
      {cards.map((c) => {
        const Icon = c.icon;
        return (
          <Link
            key={c.key}
            href={c.link}
            scroll={false}
            title={c.title}
            data-testid={`da-kpi-${c.key}`}
            className={cn(
              CARD,
              "group block h-[120px] px-[15px] pt-[15px] transition-shadow hover:shadow-[0_4px_14px_rgba(16,24,40,0.08)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1b4b7a]/40",
            )}
          >
            <div className="flex items-center gap-[10px]">
              <span className={cn("flex h-[32px] w-[32px] shrink-0 items-center justify-center rounded-[8px]", TILE[c.tone])}>
                <Icon className="h-[18px] w-[18px]" strokeWidth={1.8} aria-hidden />
              </span>
              <span className={cn("truncate text-[12px] font-semibold", "text-[#3c4655] dark:text-slate-300")}>{c.label}</span>
            </div>
            <p className={cn("mt-[11px] text-[29px] font-bold leading-[32px] tracking-[-0.02em] tabular-nums", INK)}>
              {c.value === null ? "—" : c.value.toLocaleString()}
            </p>
            <p className="mt-[7px] truncate text-[11px] leading-[14px]">
              <span className={cn("font-semibold", WORD[c.tone])}>{c.word}</span>
              <span className={cn("ml-[7px]", MUTED)}>{c.helper}</span>
            </p>
          </Link>
        );
      })}
    </div>
  );
}
