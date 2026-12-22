// The register's header strip of the Exceptions mock: tabs with counts on the
// left, search and the Filters panel on the right (55px tall, the full width
// of the register and the insights card below it).

import Link from "next/link";
import Form from "next/form";
import { Search } from "lucide-react";
import { cn } from "@/lib/utils";
import { BASE, DOMAINS, SEVERITY_LABEL, SEVERITY_ORDER, SORTS, TABS, filterCount, href, type Query, type TabKey } from "@/lib/my-work-exceptions";
import { FiltersMenu, type FilterField } from "./register-client";
import { LiveSearchInput } from "@/components/admin/console/LiveSearchInput";

export function RegisterStrip({
  query,
  tab,
  counts,
  entities,
  className,
}: {
  query: Query;
  tab: TabKey;
  counts: Record<TabKey, number> | null;
  entities: [string, string][];
  className?: string;
}) {
  // What the search and filter forms keep from the URL.
  const keep = (...omit: string[]) =>
    Object.fromEntries(
      Object.entries(query).filter(([k, v]) => v && !["page", "id", ...omit].includes(k)),
    ) as Record<string, string>;
  const fields: FilterField[] = [
    { name: "source", label: "Kind", value: query.source ?? "", options: [["", "All kinds"], ["case", "Compliance cases"], ["sod", "Duty-conflict exceptions"], ["payroll", "Payroll exceptions"]] },
    { name: "domain", label: "Domain", value: query.domain ?? "", options: [["", "All domains"], ...DOMAINS.map((d) => [d, d] as const)] },
    {
      name: "severity",
      label: "Severity",
      value: query.severity ?? "",
      options: [["", "All severities"], ...SEVERITY_ORDER.map((s) => [s, SEVERITY_LABEL[s]] as const)],
    },
    {
      name: "entity",
      label: "Entity",
      value: query.entity ?? "",
      options: [["", "All entities"], ...entities, ["none", "Not tied to an entity"]],
    },
    { name: "owner", label: "Owner", value: query.owner ?? "", options: [["", "Anyone"], ["me", "Assigned to me"], ["unassigned", "No person assigned"]] },
    { name: "sort", label: "Order", value: query.sort ?? "newest", options: SORTS },
  ];
  const panelHidden = keep("source", "domain", "severity", "entity", "owner", "sort");
  const clearHref = href({ tab: query.tab, q: query.q, ip: query.ip, tp: query.tp, rp: query.rp, rows: query.rows });

  return (
    <div className={cn("flex flex-col gap-3 bg-white px-[16px] pt-3 @min-[67.5rem]:h-[55px] @min-[67.5rem]:flex-row @min-[67.5rem]:items-stretch @min-[67.5rem]:justify-between @min-[67.5rem]:pl-[2px] @min-[67.5rem]:pr-[11px] @min-[67.5rem]:pt-0 dark:bg-slate-900", className)}>
      <nav aria-label="Exception tabs" className="-mb-px flex items-end gap-[6px] overflow-x-auto">
        {TABS.map((t) => {
          const on = t.key === tab;
          const n = counts?.[t.key];
          return (
            <Link
              key={t.key}
              href={href(keep("tab"), { tab: t.key === "all" ? undefined : t.key })}
              scroll={false}
              aria-current={on ? "page" : undefined}
              data-testid={`exc-tab-${t.key}`}
              className={cn(
                "relative flex h-[49px] shrink-0 items-center whitespace-nowrap px-[14px] text-[14.5px] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-blue-500",
                on ? "font-semibold text-[#0b1838] dark:text-white" : "font-medium text-[#5d6982] hover:text-[#0b1838] dark:text-slate-400 dark:hover:text-slate-100",
              )}
            >
              {t.label}
              {n !== undefined && n !== null ? ` (${n.toLocaleString()})` : ""}
              {on && <span className="absolute inset-x-0 bottom-0 h-[3px] rounded-full bg-[#0b2d63] dark:bg-blue-400" />}
            </Link>
          );
        })}
      </nav>
      <div className="flex items-center gap-[15px] pb-3 @min-[67.5rem]:pb-0">
        <Form action={BASE} scroll={false} role="search" className="relative min-w-0 flex-1 @min-[67.5rem]:w-[326px] @min-[67.5rem]:flex-none">
          {Object.entries(keep("q")).map(([k, v]) => (
            <input key={k} type="hidden" name={k} value={v} />
          ))}
          <Search aria-hidden className="pointer-events-none absolute left-[12px] top-1/2 h-[16px] w-[16px] -translate-y-1/2 text-[#6b7690]" />
          <LiveSearchInput
            name="q"
            defaultValue={query.q ?? ""}
            aria-label="Search exceptions"
            placeholder="Search exceptions, entities, or reference…"
            className="h-[33px] w-full rounded-[7px] border border-[#e6ebf2] bg-[#f5f8fc] pl-[36px] pr-3 text-[13px] text-[#0b1838] outline-none placeholder:text-[#6b7690] focus:border-blue-400 focus:bg-white focus:ring-2 focus:ring-blue-500/20 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
          />
        </Form>
        <FiltersMenu action={BASE} hidden={panelHidden} fields={fields} count={filterCount(query)} clearHref={clearHref} />
      </div>
    </div>
  );
}
