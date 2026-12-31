// The five KPI cards of the Secret Vault mock (144px: label, tinted icon tile,
// big number, helper, sparkline). Every card links to the rows it counts.
// Sparklines are the last 30 days, rebuilt from the same rows (see kpisOf).

import Link from "next/link";
import { Activity, CircleAlert, KeyRound, ShieldCheck, Waypoints, type LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import { BASE, WINDOW_DAYS, href, type Kpis } from "@/lib/secret-vault-console";
import { CARD, INK, MUTED } from "@/components/admin/delegations/console/palette";
import { FocusLink } from "./focus";

const TONES = {
  blue: { tile: "bg-[#e6f0fb] text-[#2563b0] dark:bg-blue-500/15 dark:text-blue-300", line: "#3b7fd0" },
  green: { tile: "bg-[#e3f5ea] text-[#1c8a55] dark:bg-emerald-500/15 dark:text-emerald-300", line: "#2f9e66" },
  red: { tile: "bg-[#fde8ea] text-[#d23f52] dark:bg-rose-500/15 dark:text-rose-300", line: "#d0596a" },
  amber: { tile: "bg-[#fcf1dc] text-[#c3841f] dark:bg-amber-500/15 dark:text-amber-300", line: "#d39a3d" },
  violet: { tile: "bg-[#f0ebfd] text-[#7a52d6] dark:bg-violet-500/15 dark:text-violet-300", line: "#8a63e0" },
} as const;

function Sparkline({ values, color, label }: { values: number[]; color: string; label: string }) {
  if (values.length < 2) return null;
  const w = 124;
  const h = 34;
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = max - min || 1;
  const pts = values.map((v, i) => `${((i / (values.length - 1)) * w).toFixed(1)},${(h - 3 - ((v - min) / span) * (h - 6)).toFixed(1)}`).join(" ");
  return (
    <svg viewBox={`0 0 ${w} ${h}`} width={w} height={h} role="img" aria-label={label} className="absolute bottom-[12px] right-[16px] overflow-visible">
      <title>{label}</title>
      <polyline points={pts} fill="none" stroke={color} strokeWidth={1.7} strokeLinejoin="round" strokeLinecap="round" />
    </svg>
  );
}

type Card = {
  key: string;
  label: string;
  value: string;
  helper: string;
  tone: keyof typeof TONES;
  icon: LucideIcon;
  link: string;
  title: string;
  spark?: number[];
  sparkLabel?: string;
};

export function VaultKpis({ k }: { k: Kpis }) {
  const n = (v: number | null) => (v === null ? "—" : v.toLocaleString());
  const h = k.health;
  const cards: Card[] = [
    {
      key: "managed",
      label: "Managed secrets",
      value: n(k.managed),
      helper: k.managed === null ? "Could not be read" : `${k.envs.production} production · ${k.envs.other} other`,
      tone: "blue",
      icon: KeyRound,
      link: href({}),
      title: "Secrets with a switched-on access rule in your tenant (or for every tenant).",
      spark: k.spark.managed,
      sparkLabel: `Managed secrets over the last ${WINDOW_DAYS} days`,
    },
    {
      key: "compliance",
      label: "Rotation compliance",
      value: k.compliance === null ? "—" : `${k.compliance}%`,
      helper: k.compliance === null ? "No usable secret to measure" : `${k.tracked - (k.overdue ?? 0)} of ${k.tracked} within target`,
      tone: "green",
      icon: ShieldCheck,
      link: href({}, { tab: "healthy" }),
      title: "Share of usable (not locked) secrets rotated within their rotation target.",
      spark: k.spark.compliance,
      sparkLabel: `Rotation compliance over the last ${WINDOW_DAYS} days`,
    },
    {
      key: "overdue",
      label: "Overdue rotations",
      value: n(k.overdue),
      helper: k.overdue === null ? "Could not be read" : k.overdue ? `${k.overdueProd} production · ${k.overdue - k.overdueProd} other` : "Nothing past its target",
      tone: "red",
      icon: CircleAlert,
      link: href({}, { tab: "overdue" }),
      title: "Usable secrets past their rotation target. Rotating replaces the value and ends live leases.",
      spark: k.spark.overdue,
      sparkLabel: `Overdue rotations over the last ${WINDOW_DAYS} days`,
    },
    {
      key: "requests",
      label: `Access requests · ${WINDOW_DAYS} days`,
      value: n(k.requests),
      helper: k.requests === null ? "Audit log could not be read" : `${k.refused} refused · ${k.liveLeases ?? "—"} live now`,
      tone: "amber",
      icon: Waypoints,
      link: href({}, { tab: "requests" }),
      title: `Requests for a lease the vault decided in the last ${WINDOW_DAYS} days, granted or refused.`,
      spark: k.spark.requests,
      sparkLabel: `Access requests per day over the last ${WINDOW_DAYS} days`,
    },
    {
      key: "health",
      label: "Vault service health",
      value: h.state === "ready" ? "Online" : h.state === "not-ready" ? "Not ready" : "Offline",
      helper:
        h.state === "ready"
          ? `Ready · answered in ${h.latencyMs} ms`
          : h.state === "not-ready"
            ? `Running, but not ready${h.httpStatus ? ` (HTTP ${h.httpStatus})` : ""}`
            : "No answer within 1.5 s",
      tone: "violet",
      icon: Activity,
      link: "/admin/overview/domain-health",
      title: "Live readiness of secret-vault-integration-svc (it checks its own database). Opens Domain Health.",
    },
  ];

  return (
    <div className="grid grid-cols-1 gap-[16px] @min-[40rem]:grid-cols-2 @min-[64rem]:grid-cols-3 @min-[90rem]:grid-cols-5">
      {cards.map((c) => {
        const Icon = c.icon;
        const t = TONES[c.tone];
        const bad = c.key === "health" && h.state !== "ready";
        const cls = cn(CARD, "relative block h-[144px] overflow-hidden px-[20px] pt-[19px] transition-shadow hover:shadow-[0_4px_14px_rgba(16,24,40,0.08)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1b4b7a]/40");
        const body = (
          <>
            <p className="text-[13px] font-semibold leading-[18px] text-[#2b3445] dark:text-slate-200">{c.label}</p>
            <span className={cn("absolute right-[20px] top-[18px] flex h-[40px] w-[40px] items-center justify-center rounded-[10px]", t.tile)}>
              <Icon className="h-[19px] w-[19px]" strokeWidth={2} aria-hidden />
            </span>
            <p className={cn("mt-[12px] text-[34px] font-bold leading-[40px] tracking-[-0.02em] tabular-nums", bad ? "text-[#c23b50] dark:text-rose-300" : INK)}>{c.value}</p>
            <p className={cn("relative z-[1] mt-[14px] max-w-[60%] truncate text-[11.5px] leading-[16px]", MUTED)}>{c.helper}</p>
            {c.spark && <Sparkline values={c.spark} color={t.line} label={c.sparkLabel ?? c.label} />}
          </>
        );
        // Cards that open a register tab scroll down to it; the health card opens another page.
        return c.link.startsWith(BASE) ? (
          <FocusLink key={c.key} href={c.link} target="register" title={c.title} data-testid={`sv-kpi-${c.key}`} className={cls}>
            {body}
          </FocusLink>
        ) : (
          <Link key={c.key} href={c.link} title={c.title} data-testid={`sv-kpi-${c.key}`} className={cls}>
            {body}
          </Link>
        );
      })}
    </div>
  );
}
