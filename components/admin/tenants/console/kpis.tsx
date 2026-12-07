// The five KPI cards of the mock (281×135px: icon tile, big number, label,
// helper). Every card is a link to the rows it counts.

import Link from "next/link";
import { Building, Clock3, Globe2, Layers, MoreHorizontal, TriangleAlert, type LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import { href, type Kpis } from "@/lib/tenants-console";
import { CARD, INK, MUTED, TILE } from "@/components/admin/delegations/console/palette";

type Card = { key: string; label: string; value: number | null; helper: string; tone: keyof typeof TILE; icon: LucideIcon; link: string; title: string };

export function TenantsKpis({ k }: { k: Kpis }) {
  const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
  const cards: Card[] = [
    {
      key: "tenants",
      label: "Tenants & workspaces",
      value: k.tenants,
      helper: k.tenants === null ? "Tenant could not be read" : `1 tenant · ${plural(k.workspaces, "isolated workspace", "isolated workspaces")}`,
      tone: "blue",
      icon: Layers,
      link: href({}),
      title: "Your tenant and the workspaces registered under it. Row-level security keeps every other tenant out of view.",
    },
    {
      key: "entities",
      label: "Legal entities",
      value: k.entities,
      helper: k.entities === null ? "Entities could not be read" : `${k.activeEntities} active in this tenant`,
      tone: "green",
      icon: Building,
      link: href({}, { tab: "entities" }),
      title: "Every legal entity registered under this tenant.",
    },
    {
      key: "jurisdictions",
      label: "Jurisdictions",
      value: k.jurisdictions,
      helper: k.jurisdictionsPartial ? "Mapped to applicable rules (partial)" : "Mapped to applicable rules",
      tone: "blue",
      icon: Globe2,
      link: "/admin/jurisdictions",
      title: "Distinct jurisdictions your entities are assigned to (primary and additional). Opens Jurisdictions & Rules.",
    },
    {
      key: "pending",
      label: "Change requests",
      value: k.pending,
      helper: k.pending === null ? "Could not be read" : k.pending ? "Waiting for a second approver" : "Nothing waiting for approval",
      tone: "amber",
      icon: Clock3,
      link: href({}, { tab: "history", status: "open" }),
      title: "Governed changes (for example terminating the tenant or renaming an entity) that apply only after an independent approver says yes.",
    },
    {
      key: "flags",
      label: "Review flags",
      value: k.flags,
      helper: "Ownership or boundary review due",
      tone: "red",
      icon: TriangleAlert,
      link: href({}, { tab: "entities", status: "review" }),
      title: "Entities with a held duplicate registry number, a change waiting for approval, or no data region pinned.",
    },
  ];

  return (
    <div className="grid grid-cols-1 gap-[14px] @min-[40rem]:grid-cols-2 @min-[64rem]:grid-cols-3 @min-[80rem]:grid-cols-5 @min-[80rem]:gap-[12px]">
      {cards.map((c) => {
        const Icon = c.icon;
        return (
          <Link
            key={c.key}
            href={c.link}
            scroll={false}
            title={c.title}
            data-testid={`te-kpi-${c.key}`}
            className={cn(
              CARD,
              "group relative block h-[135px] px-[17px] pt-[15px] transition-shadow hover:shadow-[0_4px_14px_rgba(16,24,40,0.08)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1b4b7a]/40",
            )}
          >
            <span className={cn("flex h-[32px] w-[32px] items-center justify-center rounded-[8px]", TILE[c.tone])}>
              <Icon className="h-[18px] w-[18px]" strokeWidth={1.8} aria-hidden />
            </span>
            <MoreHorizontal aria-hidden className="absolute right-[19px] top-[23px] h-[16px] w-[16px] text-[#a3abb6] transition-colors group-hover:text-[#5b6472]" />
            <p className={cn("mt-[2px] text-[28px] font-bold leading-[32px] tracking-[-0.02em] tabular-nums", INK)}>{c.value === null ? "—" : c.value.toLocaleString()}</p>
            <p className="mt-[3px] truncate text-[12.5px] font-semibold leading-[16px] text-[#1d2a40] dark:text-slate-200">{c.label}</p>
            <p className={cn("mt-[5px] truncate text-[10.5px] leading-[14px]", MUTED)}>{c.helper}</p>
          </Link>
        );
      })}
    </div>
  );
}
