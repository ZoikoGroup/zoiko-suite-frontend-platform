// The bottom row: domain status (live readiness probes), the caller's work
// queue, and the latest audit events.

import Link from "next/link";
import type { ReactNode } from "react";
import {
  Activity,
  Banknote,
  CalendarClock,
  ChevronRight,
  ClipboardCheck,
  Fingerprint,
  Globe2,
  Inbox,
  KeyRound,
  ScrollText,
  ShieldCheck,
  TriangleAlert,
  type LucideIcon,
} from "lucide-react";
import { Skeleton } from "@/components/ui";
import { cn } from "@/lib/utils";
import { BUSINESS_DOMAINS } from "@/lib/constants";
import { SHORT_LABEL } from "@/lib/api/domain-health";
import { allWork, readActivity, readDomains, readMyWork, renderedAt, type WorkIcon, type WorkItem, type WorkKind, type WorkList } from "./data";
import { DOMAIN_CHIP, activityRows, href, rankDomains, shortAgo, utcStamp, type ActivityKind, type ActivityTone, type Query } from "./model";
import { Chip, Empty, Panel, TILE, Unavailable, ViewAll, type ChipTone, type TileTone } from "./parts";

const ROWS = 6;

// ── Domain status ────────────────────────────────────────────────────────────

export async function DomainStatusCard() {
  const { domains } = await readDomains();
  const rows = rankDomains(domains).slice(0, ROWS);
  const iconOf = new Map(BUSINESS_DOMAINS.map((d) => [d.key, d.icon]));
  return (
    <Panel title="Domain status" action={<ViewAll href="/admin/overview/domain-health" />} className="h-[284px]">
      <ul className="mt-[6px] px-[25px] pr-[21px]">
        {rows.map((d) => {
          const Icon = iconOf.get(d.key) ?? Activity;
          const chip = DOMAIN_CHIP[d.state];
          return (
            <li key={d.key} className="border-b border-slate-100 last:border-0 dark:border-slate-800">
              <Link
                href={`/admin/overview/domain-health?domain=${encodeURIComponent(d.key)}`}
                title={d.condition}
                className="group flex h-[34.5px] items-center text-[13px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-navy-500"
              >
                <span className="w-[39px] shrink-0">
                  <Icon className="h-[18px] w-[18px] text-[#0d3b72] dark:text-navy-300" strokeWidth={1.75} />
                </span>
                <span className="min-w-0 flex-1 truncate text-[#1e293b] group-hover:text-[#0b1838] dark:text-slate-200">{SHORT_LABEL[d.key] ?? d.label}</span>
                <span className="w-[96px] shrink-0">
                  <Chip tone={chip.tone}>{chip.label}</Chip>
                </span>
                <span
                  className="w-[36px] shrink-0 text-right text-slate-600 tabular-nums dark:text-slate-400"
                  title={d.monitored ? `${d.ready} of ${d.monitored} monitored services ready` : "No service in this domain has a probe address"}
                >
                  {d.monitored ? `${d.ready}/${d.monitored}` : "—"}
                </span>
                <span className="flex w-[40px] shrink-0 justify-end">
                  <ChevronRight className="h-4 w-4 text-slate-500 transition-transform group-hover:translate-x-0.5" />
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
    </Panel>
  );
}

// ── My Work ──────────────────────────────────────────────────────────────────

export const WORK_TABS = [
  { key: "all", label: "All" },
  { key: "approvals", label: "Approvals" },
  { key: "exceptions", label: "Exceptions" },
  { key: "assigned", label: "Assigned" },
] as const;
export type WorkTab = (typeof WORK_TABS)[number]["key"];

export function workTabOf(raw: string | undefined): WorkTab {
  return WORK_TABS.some((t) => t.key === raw) ? (raw as WorkTab) : "all";
}

const WORK_ICON: Record<WorkIcon, { icon: LucideIcon; tile: TileTone }> = {
  approval: { icon: ClipboardCheck, tile: "amber" },
  case: { icon: TriangleAlert, tile: "amber" },
  access: { icon: KeyRound, tile: "amber" },
  payroll: { icon: Banknote, tile: "amber" },
  obligation: { icon: CalendarClock, tile: "red" },
};

const WORK_CHIP: Record<WorkKind, { label: string; tone: ChipTone }> = {
  approval: { label: "Approval", tone: "danger" },
  exception: { label: "Exception", tone: "danger" },
  action: { label: "Action", tone: "danger" },
};

const WORK_VIEW_ALL: Record<WorkTab, string> = {
  all: "/admin/my-work/tasks",
  approvals: "/admin/my-work/tasks",
  exceptions: "/admin/my-work/exceptions",
  assigned: "/admin/my-work/assigned-actions",
};

const SERVICE_NOUN: Record<WorkTab, string> = {
  all: "work",
  approvals: "approval waiting on you",
  exceptions: "open exception",
  assigned: "action assigned to you",
};

function WorkRow({ item, now }: { item: WorkItem; now: number }) {
  const { icon: Icon, tile } = WORK_ICON[item.icon];
  const chip = WORK_CHIP[item.kind];
  return (
    <li>
      <Link
        href={item.href}
        className="group flex h-[37px] items-center rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-navy-500"
      >
        <span className={cn("flex h-[30px] w-[30px] shrink-0 items-center justify-center rounded-[8px]", TILE[tile])}>
          <Icon className="h-[16px] w-[16px]" strokeWidth={1.9} />
        </span>
        <span className="ml-[8px] min-w-0 flex-1">
          <span className="block truncate text-[13px] font-semibold leading-4 text-[#0b1838] group-hover:underline dark:text-slate-100">{item.title}</span>
          <span className="block truncate text-[12px] leading-4 text-slate-500 dark:text-slate-400">{item.subtitle}</span>
        </span>
        <span className="flex w-[84px] shrink-0 justify-center">
          <Chip tone={chip.tone} className="min-w-[66px]">
            {chip.label}
          </Chip>
        </span>
        <span className="w-[58px] shrink-0 whitespace-nowrap pl-[8px] text-[12px] text-slate-500 tabular-nums dark:text-slate-400" title={utcStamp(item.at)}>
          {shortAgo(item.at, now)}
        </span>
        <span className="flex w-[27px] shrink-0 justify-end">
          <ChevronRight className="h-4 w-4 text-slate-500" />
        </span>
      </Link>
    </li>
  );
}

export async function MyWorkCard({ tab, query }: { tab: WorkTab; query: Query }) {
  const work = await readMyWork();
  const now = renderedAt();
  const lists: Record<WorkTab, WorkList> | null = work
    ? { all: allWork(work), approvals: work.approvals, exceptions: work.exceptions, assigned: work.assigned }
    : null;
  const list = lists?.[tab];

  // Some sources answered and some did not: list what was read, and say
  // which services were missing (one line, so a row makes room for it).
  const failed = list && list.items.length > 0 ? list.errors : [];
  const missing = [...new Set(failed.map((e) => e.service))];

  let body: ReactNode;
  if (!list) {
    body = <Unavailable service="console" error="No signed-in session" />;
  } else if (list.items.length === 0 && list.errors.length > 0) {
    body = <Unavailable service={list.errors[0].service} error={list.errors[0].error} />;
  } else if (list.items.length === 0) {
    body = <Empty icon={<Inbox className="h-4.5 w-4.5" />} label={`No ${SERVICE_NOUN[tab]}`} hint="Items appear here as soon as a service names you." />;
  } else {
    body = (
      <ul className="px-[16px] pl-[22px]">
        {list.items.slice(0, missing.length ? 4 : 5).map((item) => (
          <WorkRow key={item.key} item={item} now={now} />
        ))}
      </ul>
    );
  }
  const partial = missing.length ? missing.join(", ") : null;
  const partialWhy = failed.map((e) => `${e.service}: ${e.error.message}`).join("\n");

  return (
    <Panel title="My Work" action={<ViewAll href={WORK_VIEW_ALL[tab]} />} className="h-[284px]" bodyClassName="flex flex-col">
      <nav aria-label="My Work" className="mx-[22px] mt-[6px] flex shrink-0 gap-[4px] border-b border-slate-100 dark:border-slate-800">
        {WORK_TABS.map((t) => {
          const active = t.key === tab;
          // A list whose only source failed has no count, not a count of zero.
          const l = lists?.[t.key];
          const count = !l ? undefined : l.items.length === 0 && l.errors.length > 0 ? "—" : l.items.length;
          return (
            <Link
              key={t.key}
              href={href(query, { work: t.key === "all" ? undefined : t.key })}
              scroll={false}
              aria-current={active ? "page" : undefined}
              className={cn(
                "-mb-px flex h-[27px] items-center whitespace-nowrap rounded-t-md border-b-2 px-[11px] text-[12.5px] transition-colors",
                active
                  ? "border-[#1d5bd6] bg-[#eef4ff] font-semibold text-[#1d5bd6] dark:border-blue-400 dark:bg-blue-500/10 dark:text-blue-300"
                  : "border-transparent bg-[#f3f5f9] text-slate-500 hover:text-slate-700 dark:bg-slate-800/60 dark:text-slate-400 dark:hover:text-slate-200",
              )}
            >
              {t.label}
              {count !== undefined && ` (${count})`}
            </Link>
          );
        })}
      </nav>
      <div className="min-h-0 flex-1 pt-[4px]">{body}</div>
      {partial && (
        <p className="shrink-0 truncate px-[22px] pb-[10px] text-[11.5px] text-amber-700 dark:text-amber-400" title={partialWhy}>
          Not read: {partial}
        </p>
      )}
    </Panel>
  );
}

// ── Recent activity ──────────────────────────────────────────────────────────

const KIND_ICON: Record<ActivityKind, LucideIcon> = {
  access: ShieldCheck,
  identity: Fingerprint,
  obligation: CalendarClock,
  workflow: ClipboardCheck,
  decision: ScrollText,
  jurisdiction: Globe2,
  other: Activity,
};

const TONE_DOT: Record<ActivityTone, string> = {
  green: "bg-[#16a34a]",
  navy: "bg-[#0d3b72] dark:bg-navy-300",
  amber: "bg-[#d97706]",
  red: "bg-[#dc2626]",
};

export async function RecentActivityCard() {
  const read = await readActivity();
  const now = renderedAt();
  let body: ReactNode;
  if (!read.ok) {
    body = <Unavailable service="audit-event-store-svc" error={read.error} />;
  } else {
    const rows = activityRows(read.data, 5);
    body =
      rows.length === 0 ? (
        <Empty
          icon={<ScrollText className="h-4.5 w-4.5" />}
          label="Nothing changed recently"
          hint={`The latest ${read.data.length} audit events are all read checks or sign-in plumbing.`}
        />
      ) : (
        <ol className="relative mt-[2px] pl-[25px] pr-[17px]">
          {rows.length > 1 && <span aria-hidden className="absolute left-[28px] top-[23px] h-[calc(100%-46px)] w-px bg-slate-200 dark:bg-slate-700" />}
          {rows.map((r) => {
            const Icon = r.tone === "red" || r.tone === "amber" ? TriangleAlert : KIND_ICON[r.kind];
            return (
              <li key={r.id} className="relative flex h-[46px] items-center" title={r.type}>
                <span className={cn("relative z-10 h-[7px] w-[7px] shrink-0 rounded-full ring-2 ring-white dark:ring-slate-900", TONE_DOT[r.tone])} />
                <span className={cn("ml-[11px] flex h-[30px] w-[30px] shrink-0 items-center justify-center rounded-[8px]", TILE[r.tone])}>
                  <Icon className="h-[16px] w-[16px]" strokeWidth={1.9} />
                </span>
                <span className="ml-[12px] min-w-0 flex-1">
                  <span className="block truncate text-[13px] font-semibold leading-4 text-[#0b1838] dark:text-slate-100">{r.title}</span>
                  <span className="block truncate text-[12px] leading-4 text-slate-500 dark:text-slate-400">{r.subtitle}</span>
                </span>
                <span className="ml-2 shrink-0 text-[11.5px] text-slate-500 tabular-nums dark:text-slate-400" title={utcStamp(r.at)}>
                  {shortAgo(r.at, now)}
                </span>
              </li>
            );
          })}
        </ol>
      );
  }
  return (
    <Panel title="Recent activity" action={<ViewAll href="/admin/audit-events" />} className="h-[284px]">
      {body}
    </Panel>
  );
}

export function PanelSkeleton({ className }: { className?: string }) {
  return <Skeleton className={cn("h-[284px] rounded-xl", className)} />;
}
