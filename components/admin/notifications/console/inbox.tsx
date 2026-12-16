// The "Unified notification inbox" card of the mock (1102px tall): title row
// (56) and tabs (53), toolbar (83), the "Showing" strip (38), seven 116px rows
// and the pager (60). Every row is one link that opens it in the details card.

import Link from "next/link";
import Form from "next/form";
import type { ReactNode } from "react";
import { ArrowRight, ArrowUpRight, BellRing, Check, ChevronLeft, ChevronRight, CircleDollarSign, Cog, ShieldAlert, X, type LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import { FilterSelect } from "@/components/admin/console/FilterSelect";
import {
  BASE,
  CATEGORY_LABEL,
  PRIORITY_FILTERS,
  PRIORITY_LABEL,
  PRIORITY_RULE,
  TABS,
  href,
  timeAgo,
  type Category,
  type Message,
  type Query,
  type TabKey,
} from "@/lib/notification-inbox";
import { MarkReadButton } from "./client";
import { CARD, CHIP, DIVIDE, FAINT, INK, LINK, MUTED, PRIORITY_TONE, TILE } from "./palette";
import { LiveSearchInput } from "@/components/admin/console/LiveSearchInput";

const ICON: Record<Category, LucideIcon> = {
  security: ShieldAlert,
  governance: Check,
  operations: Cog,
  finance: CircleDollarSign,
};

const TILE_OF = { critical: TILE.red, high: TILE.amber, normal: TILE.blue } as const;

export function Chip({ tone, children, title, className }: { tone: keyof typeof CHIP; children: ReactNode; title?: string; className?: string }) {
  return (
    <span title={title} className={cn("inline-flex h-[24px] shrink-0 items-center rounded-[6px] px-[8px] text-[12px] font-semibold", CHIP[tone], className)}>
      {children}
    </span>
  );
}

/** The kept filters of a link that changes the tab or page. */
function keep(q: Query): Query {
  return { q: q.q, priority: q.priority, entity: q.entity, unread: q.unread };
}

export function InboxTabs({ query, tab, counts }: { query: Query; tab: TabKey; counts: Record<TabKey, number> | null }) {
  return (
    <nav aria-label="Inbox views" className={cn("mx-[20px] flex h-[54px] items-stretch gap-[23px] overflow-x-auto border-b pl-[9px]", DIVIDE)}>
      {TABS.map((t) => {
        const on = t.key === tab;
        const n = counts?.[t.key];
        return (
          <Link
            key={t.key}
            href={href(keep(query), { tab: t.key === "all" ? undefined : t.key })}
            scroll={false}
            aria-current={on ? "page" : undefined}
            data-testid={`nt-tab-${t.key}`}
            className={cn(
              "relative flex shrink-0 items-center whitespace-nowrap px-[6px] text-[16px] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#245b92]/40",
              on ? "font-bold text-[#122243] dark:text-white" : "font-medium text-[#7a8089] hover:text-[#122243] dark:text-slate-400 dark:hover:text-slate-100",
            )}
          >
            {t.label}
            {n !== undefined && <span className="ml-[5px] font-bold">({n.toLocaleString()})</span>}
            {on && <span className="absolute inset-x-0 bottom-[-1px] h-[3px] rounded-full bg-[#c69a4f]" />}
          </Link>
        );
      })}
    </nav>
  );
}

export function InboxToolbar({ query, tab, entities, visibleUnread }: { query: Query; tab: TabKey; entities: [string, string][]; visibleUnread: string[] }) {
  const hidden = (omit: string[]) =>
    Object.entries({ tab: tab === "all" ? undefined : tab, q: query.q, priority: query.priority, entity: query.entity, unread: query.unread }).filter(
      ([k, v]) => v && !omit.includes(k),
    ) as [string, string][];
  return (
    <div className="flex flex-col gap-[11px] px-[20px] pb-[15px] pt-[24px] @min-[64rem]:flex-row @min-[64rem]:items-center">
      <Form action={BASE} scroll={false} role="search" className="relative min-w-0 flex-1">
        {hidden(["q"]).map(([k, v]) => (
          <input key={k} type="hidden" name={k} value={v} />
        ))}
        <LiveSearchInput
          name="q"
          defaultValue={query.q ?? ""}
          aria-label="Search notifications"
          placeholder="Search notifications, entities, reference IDs..."
          data-testid="nt-search"
          className="h-[44px] w-full rounded-[8px] border border-[#e1e6ee] bg-[#f8fafc] px-[14px] text-[15px] text-[#0b1b3a] outline-none placeholder:text-[#7d8591] focus:border-[#245b92] focus:bg-white focus:ring-2 focus:ring-[#245b92]/15 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
        />
      </Form>
      <Form action={BASE} scroll={false} key={`${query.priority}|${query.entity}`} className="flex flex-wrap items-center gap-[11px]">
        {hidden(["priority", "entity"]).map(([k, v]) => (
          <input key={k} type="hidden" name={k} value={v} />
        ))}
        <FilterSelect
          name="priority"
          aria-label="Priority"
          title={PRIORITY_RULE}
          defaultValue={query.priority ?? ""}
          options={PRIORITY_FILTERS}
          className="w-[132px]"
          selectClassName="h-[44px] rounded-[8px] border-[#e1e6ee] pl-[14px] text-[15px] font-normal text-[#14223d]"
        />
        <FilterSelect
          name="entity"
          aria-label="Legal entity"
          defaultValue={query.entity ?? ""}
          options={[["", "All entities"], ...entities]}
          className="w-[148px]"
          selectClassName="h-[44px] rounded-[8px] border-[#e1e6ee] pl-[14px] text-[15px] font-normal text-[#14223d]"
        />
      </Form>
      <MarkReadButton
        ids={visibleUnread}
        testId="nt-mark-visible"
        className="inline-flex h-[44px] w-[158px] items-center justify-center gap-[6px] rounded-[8px] border border-[#e1e6ee] bg-white text-[13px] font-semibold text-[#14223d] hover:bg-[#f6f8fb] dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:hover:bg-slate-800"
      >
        <Check className="h-[13px] w-[13px]" strokeWidth={2.6} aria-hidden /> Mark visible read
      </MarkReadButton>
    </div>
  );
}

export function ShowingStrip({ query, shown, total, auditHref }: { query: Query; shown: number; total: number; auditHref: string | null }) {
  return (
    <div className={cn("flex h-[38px] items-center justify-between gap-3 border-y bg-[#fbfcfe] px-[20px] dark:bg-slate-900/60", DIVIDE)}>
      <p className={cn("flex min-w-0 items-center gap-[8px] truncate text-[12.5px]", MUTED)}>
        <span data-testid="nt-showing">
          Showing {shown.toLocaleString()} of {total.toLocaleString()} notification{total === 1 ? "" : "s"} · Most recent first
        </span>
        {query.unread === "1" && (
          <Link
            href={href({ ...keep(query), tab: query.tab, unread: undefined })}
            scroll={false}
            className="inline-flex h-[20px] items-center gap-1 rounded-full bg-[#e5f0ff] px-2 text-[11.5px] font-semibold text-[#2f5d92] hover:bg-[#d7e7fc] dark:bg-blue-500/15 dark:text-blue-300"
            title="Show read notices too"
          >
            Unread only <X className="h-3 w-3" aria-hidden />
          </Link>
        )}
      </p>
      {auditHref && (
        <Link href={auditHref} scroll={false} className={cn("inline-flex shrink-0 items-center gap-[4px] text-[13px] font-medium", LINK)} data-testid="nt-audit-link">
          View delivery &amp; audit history <ArrowUpRight className="h-[13px] w-[13px]" aria-hidden />
        </Link>
      )}
    </div>
  );
}

export function InboxRows({
  rows,
  query,
  selectedId,
  entityName,
  now,
  empty,
}: {
  rows: Message[];
  query: Query;
  selectedId?: string;
  entityName: (id: string) => string;
  now: number;
  empty: ReactNode;
}) {
  if (rows.length === 0) return <div className="flex min-h-[300px] flex-1 items-center justify-center @min-[80rem]:min-h-[812px]">{empty}</div>;
  return (
    <ul className="flex-1 @min-[80rem]:min-h-[812px]" data-testid="nt-rows">
      {rows.map((m) => {
        const on = m.id === selectedId;
        const Icon = m.priority === "critical" && m.category === "security" ? ShieldAlert : m.kind === "info" && m.category === "operations" ? BellRing : ICON[m.category];
        return (
          <li key={m.id} className={cn("border-b", DIVIDE)}>
            <Link
              href={href({ ...keep(query), tab: query.tab, page: query.page }, { id: m.id, pane: undefined })}
              scroll={false}
              aria-current={on ? "true" : undefined}
              data-testid="nt-row"
              data-id={m.id}
              className={cn(
                "relative flex h-[115px] items-start gap-[17px] pl-[21px] pr-[20px] pt-[17px] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#245b92]/40",
                on ? "bg-[#f2f7fd] dark:bg-slate-800/60" : "hover:bg-[#f8fafd] dark:hover:bg-slate-800/40",
              )}
            >
              {on && <span aria-hidden className="absolute inset-y-0 left-0 w-[3px] bg-[#c29a48]" />}
              {m.unread && <span aria-label="Unread" className="absolute left-[8px] top-[24px] h-[7px] w-[7px] rounded-full bg-[#1d63c0]" />}
              <span className={cn("flex h-[45px] w-[45px] shrink-0 items-center justify-center rounded-[10px]", TILE_OF[m.priority])}>
                <Icon className="h-[19px] w-[19px]" strokeWidth={2.2} aria-hidden />
              </span>
              <span className="min-w-0 flex-1">
                <span className={cn("-mt-[3px] block truncate text-[16.5px] leading-[22px]", m.unread ? "font-bold" : "font-semibold", INK)}>{m.subject}</span>
                <span className={cn("mt-[8px] block truncate text-[14px] leading-[20px]", MUTED)}>{m.body.replace(/\s+/g, " ") || "No message text."}</span>
                <span className="mt-[7px] flex min-w-0 items-center gap-[8px] whitespace-nowrap text-[12.5px]">
                  <Chip tone={PRIORITY_TONE[m.priority]}>{PRIORITY_LABEL[m.priority]}</Chip>
                  <span className={FAINT}>{CATEGORY_LABEL[m.category]}</span>
                  <span className={FAINT} aria-hidden>
                    •
                  </span>
                  <span className="truncate font-semibold text-[#4a5463] dark:text-slate-300">{entityName(m.entityId)}</span>
                  <span className={cn("shrink-0", FAINT)}>• {m.ref}</span>
                </span>
              </span>
              <span className="flex shrink-0 flex-col items-end">
                <span className={cn("-mt-[2px] text-[12.5px] leading-[18px]", FAINT)} title={new Date(m.createdAt).toISOString()}>
                  {timeAgo(m.createdAt, now)}
                </span>
                <span className="mt-[14px] inline-flex items-center gap-[5px] text-[13.5px] font-semibold leading-[20px] text-[#245b92] dark:text-blue-300">
                  Review details <ArrowRight className="h-[13px] w-[13px]" strokeWidth={2.4} aria-hidden />
                </span>
              </span>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

export type PagerModel = { from: number; to: number; total: number; page: number; pages: number; at: (p: number) => string };

export function InboxPager({ m, note }: { m: PagerModel | null; note: string }) {
  const list = m ? pageList(m.page, m.pages) : [];
  return (
    <div className="flex h-[60px] shrink-0 items-center justify-between gap-3 px-[20px]">
      <p className={cn("truncate text-[13px]", MUTED)} data-testid="nt-pager-note">
        {m ? `Showing ${m.from.toLocaleString()}–${m.to.toLocaleString()} of ${m.total.toLocaleString()} · ${note}` : note}
      </p>
      {m && m.pages > 1 && (
        <nav aria-label="Pages" className="flex items-center gap-[9px]">
          {m.page > 1 && (
            <Link href={m.at(m.page - 1)} scroll={false} aria-label="Previous page" className={PAGE}>
              <ChevronLeft className="h-[13px] w-[13px]" aria-hidden />
            </Link>
          )}
          {list.map((n, i) =>
            n === "gap" ? (
              <span key={`gap-${i}`} className={cn("w-[14px] text-center text-[13px]", FAINT)}>
                …
              </span>
            ) : (
              <Link
                key={n}
                href={m.at(n)}
                scroll={false}
                aria-current={n === m.page ? "page" : undefined}
                className={n === m.page ? cn(PAGE, "border-[#132847] bg-[#132847] font-semibold text-white dark:border-blue-600 dark:bg-blue-600") : PAGE}
              >
                {n}
              </Link>
            ),
          )}
          {m.page < m.pages && (
            <Link href={m.at(m.page + 1)} scroll={false} aria-label="Next page" className={PAGE}>
              <ChevronRight className="h-[13px] w-[13px]" aria-hidden />
            </Link>
          )}
        </nav>
      )}
    </div>
  );
}

const PAGE =
  "inline-flex h-[27px] min-w-[26px] items-center justify-center rounded-[6px] border border-[#e1e6ee] bg-white px-[6px] text-[12.5px] text-[#4a5463] hover:bg-[#f6f8fb] dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800";

function pageList(page: number, pages: number): (number | "gap")[] {
  if (pages <= 5) return Array.from({ length: pages }, (_, i) => i + 1);
  const out: (number | "gap")[] = [1];
  const lo = Math.max(2, page - 1);
  const hi = Math.min(pages - 1, page + 1);
  if (lo > 2) out.push("gap");
  for (let n = lo; n <= hi; n++) out.push(n);
  if (hi < pages - 1) out.push("gap");
  out.push(pages);
  return out;
}

export function InboxCard({ children, live }: { children: ReactNode; live: string }) {
  return (
    <section aria-label="Unified notification inbox" className={cn(CARD, "flex min-w-0 flex-col overflow-hidden @min-[80rem]:min-h-[1102px]")} data-testid="nt-inbox">
      <div className="flex h-[56px] items-start justify-between gap-3 px-[20px] pt-[15px]">
        <h2 className={cn("text-[22px] font-bold leading-[28px] tracking-[-0.01em]", INK)}>Unified notification inbox</h2>
        <span className={cn("mt-[6px] inline-flex shrink-0 items-center gap-[7px] text-[13px]", MUTED)} data-testid="nt-live">
          <span className="h-[8px] w-[8px] rounded-full bg-[#1d79c8]" aria-hidden />
          {live}
        </span>
      </div>
      {children}
    </section>
  );
}
