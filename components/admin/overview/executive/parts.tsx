// Building blocks of the Executive Dashboard, sized in the mock's own pixels
// (the mock is a 1536-wide screen at 1:1, so a length here is a length there).

import Link from "next/link";
import type { ReactNode } from "react";
import { CloudOff } from "lucide-react";
import { Card } from "@/components/ui";
import { cn } from "@/lib/utils";
import type { ApiError } from "@/lib/api/client";
import { describeReadError } from "@/components/admin/my-work/RegisterCard";

/** Status chips of the mock: soft pill, tinted text. */
const CHIP = {
  success: "bg-[#dcf5e6] text-[#17804a] dark:bg-emerald-500/15 dark:text-emerald-300",
  warning: "bg-[#fdeed2] text-[#b4690e] dark:bg-amber-500/15 dark:text-amber-300",
  danger: "bg-[#fde4e4] text-[#c53b3b] dark:bg-rose-500/15 dark:text-rose-300",
  info: "bg-[#e3edfc] text-[#1d5bd6] dark:bg-blue-500/15 dark:text-blue-300",
  neutral: "bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300",
} as const;

export type ChipTone = keyof typeof CHIP;

export function Chip({ tone, children, className, title }: { tone: ChipTone; children: ReactNode; className?: string; title?: string }) {
  return (
    <span
      title={title}
      className={cn("inline-flex h-[22px] items-center justify-center rounded-full px-3 text-[12px] font-medium leading-none whitespace-nowrap", CHIP[tone], className)}
    >
      {children}
    </span>
  );
}

/** Tinted icon squares of the mock (KPI tiles, work and activity rows). */
export const TILE = {
  navy: "bg-[#e8eef7] text-[#0d3b72] dark:bg-navy-500/15 dark:text-navy-200",
  amber: "bg-[#fcefd6] text-[#b0701a] dark:bg-amber-500/15 dark:text-amber-300",
  green: "bg-[#dff5e8] text-[#1c8a4e] dark:bg-emerald-500/15 dark:text-emerald-300",
  red: "bg-[#fde5e5] text-[#d03b3b] dark:bg-rose-500/15 dark:text-rose-300",
  blue: "bg-[#e3edfc] text-[#1d5bd6] dark:bg-blue-500/15 dark:text-blue-300",
} as const;

export type TileTone = keyof typeof TILE;

export function ViewAll({ href, label = "View all" }: { href: string; label?: string }) {
  return (
    <Link
      href={href}
      className="rounded text-[13px] font-medium text-[#1d5bd6] hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 dark:text-blue-400"
    >
      {label}
    </Link>
  );
}

/** A card with the mock's header: title, optional muted line, and a control on the right. */
export function Panel({
  title,
  subtitle,
  action,
  className,
  bodyClassName,
  children,
}: {
  title: string;
  subtitle?: ReactNode;
  action?: ReactNode;
  className?: string;
  bodyClassName?: string;
  children: ReactNode;
}) {
  return (
    <Card className={cn("flex min-w-0 flex-col overflow-hidden hover:shadow-[0_1px_2px_rgba(16,24,40,0.04)]", className)}>
      <div className="flex shrink-0 items-start justify-between gap-3 px-[21px] pt-[17px]">
        <div className="min-w-0">
          <h2 className="truncate text-[16px] font-semibold leading-6 tracking-[-0.01em] text-[#0b1838] dark:text-slate-100">{title}</h2>
          {subtitle && <p className="mt-[1px] truncate text-[13px] leading-5 text-slate-500 dark:text-slate-400">{subtitle}</p>}
        </div>
        {action && <div className="shrink-0">{action}</div>}
      </div>
      <div className={cn("min-h-0 flex-1", bodyClassName)}>{children}</div>
    </Card>
  );
}

/** Why a card has no figures: which service, and what it said. Never a zero. */
export function Unavailable({ service, error, className }: { service: string; error: ApiError | string; className?: string }) {
  const why =
    typeof error === "string"
      ? { label: `${service} could not be read`, hint: error }
      : describeReadError(service, error);
  return (
    <div className={cn("flex h-full flex-col items-center justify-center gap-1.5 px-6 text-center", className)}>
      <span className="flex h-9 w-9 items-center justify-center rounded-full bg-amber-50 text-amber-600 dark:bg-amber-500/10 dark:text-amber-400">
        <CloudOff className="h-4.5 w-4.5" />
      </span>
      <p className="text-[13px] font-medium text-slate-700 dark:text-slate-200">{why.label}</p>
      <p className="line-clamp-2 max-w-sm text-[12px] text-slate-500 dark:text-slate-400" title={why.hint}>
        {why.hint}
      </p>
    </div>
  );
}

export function Empty({ icon, label, hint }: { icon: ReactNode; label: string; hint?: string }) {
  return (
    <div className="flex h-full flex-col items-center justify-center gap-1.5 px-6 text-center">
      <span className="flex h-9 w-9 items-center justify-center rounded-full bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400">{icon}</span>
      <p className="text-[13px] font-medium text-slate-700 dark:text-slate-200">{label}</p>
      {hint && <p className="max-w-sm text-[12px] text-slate-500 dark:text-slate-400">{hint}</p>}
    </div>
  );
}

/**
 * The KPI cards' trend: a thin line over a fill that fades downward. The
 * floor sits at most half-way up the range, so a wobble of 40 → 44 reads as
 * a wobble, not as a swing across the whole card.
 */
export function Sparkline({ id, values, color }: { id: string; values: number[]; color: string }) {
  const w = 185;
  const h = 32;
  if (values.length < 2) return null;
  const max = Math.max(1, ...values);
  const min = Math.min(...values, max * 0.5);
  const span = Math.max(1e-9, max - min);
  const step = w / (values.length - 1);
  const pts = values.map((v, i) => [i * step, h - 2 - ((v - min) / span) * (h - 6)] as const);
  const line = pts.map(([x, y], i) => `${i ? "L" : "M"}${x.toFixed(1)},${y.toFixed(1)}`).join(" ");
  const fill = `exec-spark-${id}`;
  return (
    <svg viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none" className="h-full w-full overflow-visible" aria-hidden>
      <defs>
        <linearGradient id={fill} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={color} stopOpacity={0.28} />
          <stop offset="100%" stopColor={color} stopOpacity={0.02} />
        </linearGradient>
      </defs>
      <path d={`${line} L${w},${h} L0,${h} Z`} fill={`url(#${fill})`} />
      <path d={line} fill="none" stroke={color} strokeWidth={1.5} strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
    </svg>
  );
}
