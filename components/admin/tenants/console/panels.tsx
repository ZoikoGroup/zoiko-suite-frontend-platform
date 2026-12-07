// The three panels under the KPI row (255px tall; 519 / 524 / 378 wide in the
// mock): tenant isolation by region, the legal-entity hierarchy, and what
// needs a person. Each heading link opens the matching register view, and
// every box opens its record in the details card.

import Link from "next/link";
import type { ReactNode } from "react";
import { ArrowRight, ArrowUpRight, Building2, Check, Clock3, Copy, Link2, LockKeyhole, MapPinOff, TriangleAlert } from "lucide-react";
import { cn } from "@/lib/utils";
import { href, type Attention, type Query, type RegionBox, type Tree } from "@/lib/tenants-console";
import { CARD, INK, LINK, MUTED } from "@/components/admin/delegations/console/palette";

function Panel({
  title,
  sub,
  link,
  linkLabel,
  external,
  children,
  testId,
  top = 14,
}: {
  title: string;
  sub: string;
  link: string;
  linkLabel: string;
  external?: boolean;
  children: ReactNode;
  testId: string;
  /** Space between the subtitle and the body (mock px). */
  top?: number;
}) {
  return (
    <section data-testid={testId} className={cn(CARD, "flex flex-col px-[17px] pb-[12px] pt-[14px] @min-[80rem]:h-[258px]")}>
      <div className="flex items-baseline justify-between gap-3">
        <h2 className={cn("truncate text-[15px] font-semibold leading-[20px]", INK)}>{title}</h2>
        <Link href={link} scroll={false} className={cn("inline-flex shrink-0 items-center gap-[3px] text-[11px] font-semibold", LINK)}>
          {linkLabel}
          {external ? <ArrowUpRight className="h-[12px] w-[12px]" aria-hidden /> : <ArrowRight className="h-[12px] w-[12px]" aria-hidden />}
        </Link>
      </div>
      <p className={cn("mt-[6px] truncate text-[11px] leading-[14px]", MUTED)}>{sub}</p>
      <div className="flex min-h-0 flex-1 flex-col" style={{ marginTop: top }}>
        {children}
      </div>
    </section>
  );
}

// ── tenant isolation ─────────────────────────────────────────────────────────

export function IsolationPanel({ boxes, more, gap, home, query }: { boxes: RegionBox[]; more: number; gap: number; home: string | null; query: Query }) {
  const checks: { label: string; ok: boolean; title: string }[] = [
    { label: "Tenant-scoped roles", ok: true, title: "Every role grant is evaluated inside one tenant; nothing grants across tenants." },
    { label: "Audit segregation", ok: true, title: "Each tenant's audit trail is written and read under its own tenant id." },
    {
      label: gap ? `Region policies (${gap} missing)` : "Region policies",
      ok: gap === 0,
      title: gap ? `${gap} active ${gap === 1 ? "entity has" : "entities have"} a residency policy with no region.` : "Every active entity's data is pinned to a region.",
    },
  ];
  return (
    <Panel
      testId="te-isolation"
      title="Tenant isolation overview"
      sub="Security boundaries are separate from the legal-entity hierarchy"
      link={href({}, { tab: "boundaries" })}
      linkLabel="View architecture"
      external
    >
      {boxes.length === 0 ? (
        <p className={cn("flex h-[109px] items-center justify-center rounded-[8px] border border-dashed border-[#e3e8ef] text-[11.5px] dark:border-slate-700", MUTED)}>
          Your tenant could not be read.
        </p>
      ) : (
        <div className="grid grid-cols-1 gap-[9px] @min-[40rem]:grid-cols-3">
          {boxes.map((b) => {
            const missing = b.code === null;
            const filter = href({}, { tab: "entities", region: b.code ?? "none", rows: query.rows });
            return (
              <Link
                key={b.key}
                href={filter}
                scroll={false}
                data-testid="te-region-box"
                title={b.names.length ? `${b.names.slice(0, 6).join(", ")}${b.names.length > 6 ? "…" : ""}` : undefined}
                className={cn(
                  "relative block h-[109px] min-w-0 rounded-[7px] border px-[10px] pt-[10px] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1b4b7a]/40",
                  missing
                    ? "border-[#f1dfb8] bg-[#fffaf0] hover:bg-[#fdf4e2] dark:border-amber-500/30 dark:bg-amber-500/10"
                    : "border-[#e3e8ef] bg-white hover:bg-[#f8fafc] dark:border-slate-700 dark:bg-slate-900 dark:hover:bg-slate-800/60",
                )}
              >
                <span aria-hidden className={cn("absolute left-[7px] top-0 h-[3px] w-[28px] rounded-b-[2px]", missing ? "bg-[#e0a43a]" : "bg-[#c69751]")} />
                <p className={cn("truncate text-[10.5px] font-semibold uppercase leading-[13px] tracking-[0.02em]", missing ? "text-[#9a6a17] dark:text-amber-300" : "text-[#1d2a40] dark:text-slate-200")}>
                  {missing ? "No region" : `${b.code} region`}
                  {!missing && b.code === home ? <span className={cn("ml-[5px] font-medium normal-case tracking-normal", MUTED)}>· home</span> : null}
                </p>
                <p className={cn("mt-[10px] truncate text-[11.5px] font-bold leading-[15px]", INK)}>{b.title}</p>
                <p className={cn("mt-[11px] truncate text-[10px] leading-[13px]", MUTED)}>
                  {b.entities} linked {b.entities === 1 ? "entity" : "entities"}
                  {b.workspaces ? ` · ${b.workspaces} ws` : ""}
                </p>
                <p className={cn("mt-[12px] flex items-center gap-[5px] truncate text-[10px] leading-[13px]", missing ? "text-[#9a6a17] dark:text-amber-300" : "text-[#3c4655] dark:text-slate-300")}>
                  {missing ? <MapPinOff className="h-[11px] w-[11px] shrink-0" aria-hidden /> : <LockKeyhole className="h-[11px] w-[11px] shrink-0 text-[#1f9a5c]" aria-hidden />}
                  {missing ? "Pin a region" : "Scoped identity & data"}
                </p>
              </Link>
            );
          })}
          {Array.from({ length: Math.max(0, 3 - boxes.length) }).map((_, n) => (
            <div key={`empty-${n}`} aria-hidden className="h-[109px] rounded-[7px] border border-dashed border-[#e8ecf1] dark:border-slate-800" />
          ))}
        </div>
      )}
      {more > 0 && <p className={cn("mt-[6px] text-[10px]", MUTED)}>+{more} more {more === 1 ? "region" : "regions"} in Access boundaries</p>}
      <ul className="mt-[28px] flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
        {checks.map((c) => (
          <li key={c.label} title={c.title} className={cn("flex items-center gap-[6px] text-[10.5px]", c.ok ? "text-[#3c4655] dark:text-slate-300" : "text-[#9a6a17] dark:text-amber-300")}>
            {c.ok ? <Check className="h-[13px] w-[13px] text-[#1f9a5c]" strokeWidth={2.4} aria-hidden /> : <TriangleAlert className="h-[12px] w-[12px]" aria-hidden />}
            {c.label}
          </li>
        ))}
      </ul>
    </Panel>
  );
}

// ── legal entity hierarchy ───────────────────────────────────────────────────

export function HierarchyPanel({ tree, query }: { tree: Tree | null; query: Query }) {
  const open = (key: string, tab: "tenants" | "entities") => href({ rows: query.rows }, { tab, id: key });
  const n = tree?.children.length ?? 0;
  return (
    <Panel
      testId="te-hierarchy"
      title="Legal entity hierarchy"
      sub={tree?.linked === false ? "No parent/subsidiary links recorded yet: entities shown under the tenant" : "Parent / subsidiary relationships within this tenant"}
      link={href({}, { tab: "entities" })}
      linkLabel="Open explorer"
      top={12}
      external
    >
      {!tree ? (
        <p className={cn("flex h-[150px] items-center justify-center rounded-[8px] border border-dashed border-[#e3e8ef] text-[11.5px] dark:border-slate-700", MUTED)}>
          No legal entities could be read.
        </p>
      ) : (
        <div className="flex flex-col items-stretch">
          <Link
            href={open(tree.root.key, tree.root.tenant ? "tenants" : "entities")}
            scroll={false}
            data-testid="te-tree-root"
            className="mx-auto flex h-[58px] w-[190px] max-w-full flex-col items-center justify-center rounded-[6px] bg-[#0f2a4d] px-3 text-center shadow-[0_2px_6px_rgba(15,42,77,0.25)] hover:bg-[#15355e] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#c69751] dark:bg-[#163a66]"
          >
            <span className="w-full truncate text-[11.5px] font-bold leading-[15px] text-white">{tree.root.name}</span>
            <span className="mt-[3px] w-full truncate text-[9.5px] leading-[12px] text-[#c5d3e6]">{tree.root.sub}</span>
          </Link>
          {n > 0 ? (
            <div className="relative mt-[37px]">
              {/* connectors: root → rail → each child */}
              <span aria-hidden className="absolute left-1/2 top-[-37px] h-[37px] w-px bg-[#9fb3cc] dark:bg-slate-600" />
              {n > 1 && (
                <span aria-hidden className="absolute top-[-8px] h-px bg-[#9fb3cc] dark:bg-slate-600" style={{ left: `${50 / n}%`, right: `${50 / n}%` }} />
              )}
              <div className="grid gap-[10px]" style={{ gridTemplateColumns: `repeat(${n}, minmax(0, 1fr))` }}>
                {tree.children.map((c) => (
                  <Link
                    key={c.key}
                    href={open(c.key, "entities")}
                    scroll={false}
                    data-testid="te-tree-child"
                    className="relative flex h-[56px] min-w-0 flex-col items-center justify-center rounded-[6px] border border-[#e3e8ef] bg-white px-2 text-center hover:bg-[#f8fafc] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1b4b7a]/40 dark:border-slate-700 dark:bg-slate-900 dark:hover:bg-slate-800/60"
                  >
                    <span aria-hidden className="absolute left-1/2 top-[-9px] h-[9px] w-px bg-[#9fb3cc] dark:bg-slate-600" />
                    <span className={cn("w-full truncate text-[11px] font-semibold leading-[14px]", INK)}>{c.name}</span>
                    <span className={cn("mt-[3px] w-full truncate text-[9.5px] leading-[12px]", MUTED)}>{c.sub}</span>
                  </Link>
                ))}
              </div>
            </div>
          ) : (
            <p className={cn("mt-[37px] flex h-[56px] items-center justify-center rounded-[6px] border border-dashed border-[#e3e8ef] text-[11px] dark:border-slate-700", MUTED)}>
              No legal entity yet. Add one with “Add tenant / entity”.
            </p>
          )}
        </div>
      )}
      <p className={cn("mt-[14px] flex items-center gap-[6px] text-[10.5px]", MUTED)}>
        <Link2 className="h-[13px] w-[13px] text-[#c69751]" aria-hidden />
        Entity links do not automatically confer cross-tenant access.
        {tree && tree.more > 0 ? (
          <Link href={href({}, { tab: "entities" })} scroll={false} className={cn("ml-auto shrink-0 font-semibold", LINK)}>
            +{tree.more} more
          </Link>
        ) : null}
      </p>
    </Panel>
  );
}

// ── attention required ───────────────────────────────────────────────────────

const ICON: Record<Attention["kind"], { icon: typeof Clock3; cls: string }> = {
  approval: { icon: Clock3, cls: "bg-[#fdf1dc] text-[#c98a2b] dark:bg-amber-500/15 dark:text-amber-300" },
  conflict: { icon: Copy, cls: "bg-[#ffedef] text-[#d6404f] dark:bg-rose-500/15 dark:text-rose-300" },
  region: { icon: TriangleAlert, cls: "bg-[#ffedef] text-[#d6404f] dark:bg-rose-500/15 dark:text-rose-300" },
  activate: { icon: Building2, cls: "bg-[#e9f3fd] text-[#2a6cb0] dark:bg-blue-500/15 dark:text-blue-300" },
};

const TAG: Record<string, string> = {
  red: "text-[#cc3d4f] dark:text-rose-300",
  amber: "text-[#b07a22] dark:text-amber-300",
  blue: "text-[#1f5c99] dark:text-blue-300",
  green: "text-[#1c8a55] dark:text-emerald-300",
  slate: "text-[#5b6472] dark:text-slate-300",
};

export function AttentionPanel({ items, readable, query }: { items: Attention[]; readable: boolean; query: Query }) {
  const shown = items.slice(0, 3);
  return (
    <Panel
      testId="te-attention"
      title="Attention required"
      sub="Time-sensitive approvals and governance checks"
      link={href({}, { tab: "history", status: "open" })}
      linkLabel="View queue"
      top={2}
    >
      {shown.length === 0 ? (
        <div className={cn("flex flex-1 flex-col items-center justify-center rounded-[8px] border border-dashed border-[#e3e8ef] px-4 text-center text-[11.5px] dark:border-slate-700", MUTED)}>
          <Check className="mb-1 h-[18px] w-[18px] text-[#1f9a5c]" aria-hidden />
          {readable ? "Nothing needs a decision right now." : "The registry could not be read, so nothing is listed."}
        </div>
      ) : (
        <ul>
          {shown.map((a) => {
            const { icon: Icon, cls } = ICON[a.kind];
            const to = a.open ? href({ rows: query.rows }, { tab: a.tab, id: a.open }) : href({}, { tab: "history", status: "open" });
            return (
              <li key={a.key} className="border-b border-[#eef1f5] last:border-b-0 dark:border-slate-800">
                <Link href={to} scroll={false} data-testid="te-attention-item" className="flex h-[47px] items-center gap-[11px] rounded-[6px] px-[2px] hover:bg-[#f8fafc] dark:hover:bg-slate-800/50">
                  <span className={cn("flex h-[26px] w-[26px] shrink-0 items-center justify-center rounded-full", cls)}>
                    <Icon className="h-[13px] w-[13px]" aria-hidden />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className={cn("block truncate text-[11px] font-semibold leading-[15px]", INK)}>{a.title}</span>
                    <span className={cn("block truncate text-[9.5px] leading-[13px]", MUTED)}>{a.sub}</span>
                  </span>
                  <span className={cn("shrink-0 self-start pt-[9px] text-[9.5px] font-bold", TAG[a.tone])}>{a.tag}</span>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
      {items.length > 3 && (
        <Link href={href({}, { tab: "history", status: "open" })} scroll={false} className={cn("mt-auto pt-[4px] text-[10.5px] font-semibold", LINK)}>
          +{items.length - 3} more waiting
        </Link>
      )}
    </Panel>
  );
}
