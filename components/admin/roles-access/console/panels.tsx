// The three panels under the KPI row (242px tall; 457 / 509 / 476 wide in the
// mock): least-privilege posture (a donut over live grants), the duty
// conflicts people hold, and access certification (open review campaigns).
// Every row links to the register rows it counts.

import Link from "next/link";
import type { ReactNode } from "react";
import { ArrowRight, Clock3, ShieldCheck, TriangleAlert } from "lucide-react";
import { cn } from "@/lib/utils";
import {
  POSTURE_HINT,
  POSTURE_LABEL,
  SEVERITY_LABEL,
  href,
  type Certification,
  type Conflict,
  type Posture,
  type Query,
  type Unread,
} from "@/lib/roles-access";
import { CARD, CHIP, INK, LINK, MUTED } from "@/components/admin/delegations/console/palette";

function Panel({
  title,
  sub,
  link,
  linkLabel,
  children,
  testId,
  className,
}: {
  title: string;
  sub: string;
  link: string;
  linkLabel: string;
  children: ReactNode;
  testId: string;
  className?: string;
}) {
  return (
    <section data-testid={testId} className={cn(CARD, "flex flex-col px-[16px] pb-[12px] pt-[15px] @min-[80rem]:h-[242px]", className)}>
      <div className="flex items-baseline justify-between gap-3">
        <h2 className={cn("truncate text-[14.5px] font-semibold leading-[20px]", INK)}>{title}</h2>
        <Link href={link} scroll={false} className={cn("inline-flex shrink-0 items-center gap-1 text-[11px] font-semibold", LINK)}>
          {linkLabel} <ArrowRight className="h-[12px] w-[12px]" aria-hidden />
        </Link>
      </div>
      <p className={cn("mt-[1px] truncate text-[11px] leading-[16px]", MUTED)}>{sub}</p>
      <div className="mt-[10px] min-h-0 flex-1">{children}</div>
    </section>
  );
}

function Empty({ children }: { children: ReactNode }) {
  return (
    <div className={cn("flex h-full min-h-[110px] items-center justify-center rounded-[8px] border border-dashed border-[#e3e8ef] px-4 text-center text-[12px] leading-[17px] dark:border-slate-700", MUTED)}>
      {children}
    </div>
  );
}

// ── least-privilege posture ──────────────────────────────────────────────────

const POSTURE_COLOR: Record<Posture, string> = { aligned: "#22916c", review: "#e5a540", excess: "#d9545f" };

function Donut({ parts, total }: { parts: [Posture, number][]; total: number }) {
  const R = 54;
  const C = 2 * Math.PI * R;
  let offset = 0;
  return (
    <svg viewBox="0 0 124 124" className="h-[124px] w-[124px] -rotate-90" aria-hidden>
      <circle cx="62" cy="62" r={R} fill="none" strokeWidth="15" className="stroke-[#edf1f5] dark:stroke-slate-800" />
      {total > 0 &&
        parts.map(([k, n]) => {
          if (!n) return null;
          const len = (n / total) * C;
          const el = <circle key={k} cx="62" cy="62" r={R} fill="none" stroke={POSTURE_COLOR[k]} strokeWidth="15" strokeDasharray={`${len} ${C - len}`} strokeDashoffset={-offset} />;
          offset += len;
          return el;
        })}
    </svg>
  );
}

export function PosturePanel({ posture, readable, cause, query }: { posture: Record<Posture, number> & { total: number }; readable: boolean; cause?: Unread | null; query: Query }) {
  const parts: [Posture, number][] = [
    ["aligned", posture.aligned],
    ["review", posture.review],
    ["excess", posture.excess],
  ];
  const pct = posture.total ? Math.round((posture.aligned / posture.total) * 100) : null;
  const to = (p?: Posture) => href({}, { tab: "assignments", posture: p, id: query.id });
  return (
    <Panel
      testId="ra-posture"
      title="Least-privilege posture"
      sub="Live role assignments checked against the access rules"
      link={href({}, { tab: "matrix", id: query.id })}
      linkLabel="Inspect permissions"
    >
      {!readable ? (
        <Empty>
          {cause === "denied"
            ? "Role assignments are not visible to your role, so posture cannot be worked out."
            : "Role assignments could not be read just now, so posture cannot be worked out. The reason is under “Partial data” above."}
        </Empty>
      ) : posture.total === 0 ? (
        <Empty>Nobody holds a role yet, so there is nothing to check.</Empty>
      ) : (
        <div className="flex h-full flex-col">
          <div className="flex items-center gap-[18px] pl-[2px]">
            <div className="relative shrink-0">
              <Donut parts={parts} total={posture.total} />
              <Link href={to("aligned")} scroll={false} className="absolute inset-[18px] flex flex-col items-center justify-center rounded-full" title="Share of live grants with nothing to look at">
                <span className={cn("text-[25px] font-bold leading-[28px] tracking-[-0.02em] tabular-nums", INK)}>{pct}%</span>
                <span className={cn("text-[10px]", MUTED)}>Aligned</span>
              </Link>
            </div>
            <ul className="min-w-0 flex-1">
              {parts.map(([k, n]) => (
                <li key={k}>
                  <Link
                    href={to(k)}
                    scroll={false}
                    title={POSTURE_HINT[k]}
                    data-testid={`ra-posture-${k}`}
                    className="flex h-[25px] items-center gap-[8px] rounded-[5px] px-[2px] text-[11px] hover:bg-[#f7f9fc] dark:hover:bg-slate-800/50"
                  >
                    <span className="h-[8px] w-[8px] shrink-0 rounded-full" style={{ background: POSTURE_COLOR[k] }} />
                    <span className="min-w-0 flex-1 truncate text-[#3c4655] dark:text-slate-300">{POSTURE_LABEL[k]}</span>
                    <span className={cn("font-semibold tabular-nums", INK)}>{n.toLocaleString()}</span>
                  </Link>
                </li>
              ))}
            </ul>
          </div>
          <p className={cn("mt-auto truncate border-t border-[#eef1f5] pt-[9px] text-[9.5px] dark:border-slate-800", MUTED)} title="Excess privilege: holder no longer active, or holds a conflicting duty pair. Review required: High or Critical with no end date, or waiting in an access review.">
            Scope: {posture.total.toLocaleString()} live assignments · default-deny outside the granted tenant, entity and role
          </p>
        </div>
      )}
    </Panel>
  );
}

// ── separation-of-duties conflicts ───────────────────────────────────────────

const SEV_CHIP = { critical: CHIP.red, high: CHIP.amber, medium: CHIP.blue } as const;
const SEV_TILE = {
  critical: "bg-[#ffedef] text-[#d6404f] dark:bg-rose-500/15 dark:text-rose-300",
  high: "bg-[#fbf1da] text-[#c98a2b] dark:bg-amber-500/15 dark:text-amber-300",
  medium: "bg-[#e9f3fd] text-[#2a6cb0] dark:bg-blue-500/15 dark:text-blue-300",
} as const;

export function ConflictsPanel({ conflicts, readable, cause, watched }: { conflicts: Conflict[]; readable: boolean; cause?: Unread | null; watched: number }) {
  const held = conflicts.filter((c) => c.people.length > 0);
  return (
    <Panel
      testId="ra-conflicts"
      title="Separation-of-duties conflicts"
      sub="Duty pairs one person should not hold together"
      link="/admin/authorization?tab=sod"
      linkLabel="Open conflict register"
    >
      {!readable ? (
        <Empty>
          {cause === "denied"
            ? "Duty rules or assignments are not visible to your role."
            : "Duty rules or assignments could not be read just now. The reason is under “Partial data” above."}
        </Empty>
      ) : held.length === 0 ? (
        <Empty>
          Nobody holds both halves of a duty pair.
          <br />
          {watched} rule{watched === 1 ? " is" : "s are"} being watched.
        </Empty>
      ) : (
        <ul className="-mt-[3px] max-h-full divide-y divide-[#eef1f5] overflow-y-auto scrollbar-thin dark:divide-slate-800">
          {held.map((c) => (
            <li key={c.rule.id}>
              <Link
                href={`/admin/authorization?tab=sod&id=${c.rule.id}`}
                title={`${c.rule.a} + ${c.rule.b}${c.covered ? ` · ${c.covered} more under an approved exception` : ""}`}
                className="flex h-[52px] items-center gap-[11px] rounded-[6px] px-[2px] hover:bg-[#f7f9fc] dark:hover:bg-slate-800/50"
              >
                <span className={cn("flex h-[32px] w-[32px] shrink-0 items-center justify-center rounded-[8px]", SEV_TILE[c.severity])}>
                  {c.severity === "medium" ? <ShieldCheck className="h-[16px] w-[16px]" aria-hidden /> : <TriangleAlert className="h-[16px] w-[16px]" aria-hidden />}
                </span>
                <span className="min-w-0 flex-1">
                  <span className={cn("block truncate text-[12px] font-semibold leading-[16px]", INK)}>{c.label}</span>
                  <span className={cn("mt-[2px] block truncate text-[10px] leading-[13px]", MUTED)}>
                    {c.domain} · {c.people.length} {c.people.length === 1 ? "person holds" : "people hold"} both
                  </span>
                </span>
                <span className={cn("inline-flex h-[22px] shrink-0 items-center rounded-[5px] px-[8px] text-[10px] font-semibold", SEV_CHIP[c.severity])}>{SEVERITY_LABEL[c.severity]}</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}

// ── access certification ─────────────────────────────────────────────────────

function Bar({ label, value, shown, pct, color, link, title }: { label: string; value: string; shown: number; pct: number; color: string; link: string; title: string }) {
  return (
    <Link href={link} scroll={false} title={title} className="grid h-[26px] grid-cols-[112px_minmax(0,1fr)_40px] items-center gap-[12px] rounded-[5px] hover:bg-[#f7f9fc] dark:hover:bg-slate-800/50">
      <span className="truncate text-[11px] font-medium text-[#3c4655] dark:text-slate-300">{label}</span>
      <span className="h-[7px] overflow-hidden rounded-full bg-[#edf1f5] dark:bg-slate-800">
        <span className="block h-full rounded-full" style={{ width: `${Math.max(shown > 0 ? 3 : 0, Math.min(100, pct))}%`, background: color }} />
      </span>
      <span className={cn("text-right text-[11px] font-semibold tabular-nums", INK)}>{value}</span>
    </Link>
  );
}

export function CertificationPanel({ c, readable, query }: { c: Certification; readable: boolean; query: Query }) {
  const fmt = (v: string) => new Intl.DateTimeFormat("en-GB", { day: "2-digit", month: "short", year: "numeric" }).format(new Date(v));
  const to = (state?: string) => href({}, { tab: "reviews", state, id: query.id });
  return (
    <Panel testId="ra-certification" title="Access certification" sub="Open access reviews: people confirming who should keep their access" link={to()} linkLabel="Review worklist">
      {!readable ? (
        <Empty>Access reviews could not be read. The reason is under “Partial data” above.</Empty>
      ) : c.certifiedPct === null ? (
        <Empty>
          No access review is running.
          <br />
          Start one from the Access reviews tab.
        </Empty>
      ) : (
        <div className="flex h-full flex-col">
          <Bar
            label="Certified"
            value={`${c.certifiedPct}%`}
            shown={c.decided}
            pct={c.certifiedPct}
            color="#22916c"
            link={to("decided")}
            title={`${c.decided} of ${c.total} review items decided across ${c.campaigns} open campaign${c.campaigns === 1 ? "" : "s"}.`}
          />
          <Bar label="Awaiting owner" value={String(c.awaiting)} shown={c.awaiting} pct={c.total ? (c.awaiting / c.total) * 100 : 0} color="#e5a540" link={to()} title="Items still waiting for their reviewer's decision." />
          <Bar label="Past due" value={String(c.pastDue)} shown={c.pastDue} pct={c.total ? (c.pastDue / c.total) * 100 : 0} color="#d9545f" link={to("overdue")} title="Undecided items whose campaign due date has passed." />
          {c.nextDue && (
            <p
              className={cn(
                "mt-[14px] flex h-[36px] items-center gap-[8px] rounded-[8px] border px-[12px] text-[10.5px]",
                c.nextOverdue
                  ? "border-[#f3cfd4] bg-[#fdf2f3] text-[#9b2c3c] dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-200"
                  : "border-[#f1dfb8] bg-[#fdf8ec] text-[#7a5a1c] dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200",
              )}
              data-testid="ra-next-due"
            >
              <Clock3 className="h-[14px] w-[14px] shrink-0" aria-hidden />
              <span className="truncate">
                {c.nextOverdue ? "Certification overdue since" : "Next owner certification deadline"} · {fmt(c.nextDue)}
              </span>
            </p>
          )}
        </div>
      )}
    </Panel>
  );
}
