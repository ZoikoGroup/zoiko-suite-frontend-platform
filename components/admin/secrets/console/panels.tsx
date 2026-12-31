// The three panels of the Secret Vault mock (325px): rotation events against
// refused requests (14 days), the zero-trust posture checklist, and the access
// pathway of the secret open in the details card.

import Link from "next/link";
import type { ReactNode } from "react";
import { ArrowUpRight, Check, ChevronRight, Dot, Info, TriangleAlert, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { CHART_DAYS, WINDOW_DAYS, href, pathwayOf, type ChartDay, type PostureRow, type Query, type Secret, type Step } from "@/lib/secret-vault-console";
import { CARD, CHIP, INK, MUTED } from "@/components/admin/delegations/console/palette";

function Panel({ title, sub, meta, children, testId }: { title: string; sub: string; meta?: ReactNode; children: ReactNode; testId: string }) {
  return (
    <section aria-label={title} data-testid={testId} className={cn(CARD, "flex min-h-[325px] min-w-0 flex-col px-[20px] pb-[14px] pt-[19px]")}>
      <div className="flex items-start justify-between gap-3">
        <h2 className={cn("text-[15px] font-semibold leading-[20px]", INK)}>{title}</h2>
        {meta}
      </div>
      <p className={cn("mt-[6px] text-[12px] leading-[18px]", MUTED)}>{sub}</p>
      {children}
    </section>
  );
}

const META = cn("inline-flex shrink-0 items-center gap-[3px] whitespace-nowrap pt-[2px] text-[11px]", MUTED, "hover:text-[#1b4b7a] dark:hover:text-blue-300");

// ── rotation events & refused requests ───────────────────────────────────────

const ROT = "bg-[#2f7bd0] dark:bg-[#5aa2ea]";
const REF = "bg-[#d9a046] dark:bg-[#c98a2b]";

export function EventsPanel({ days }: { days: ChartDay[] | null }) {
  const max = days ? Math.max(1, ...days.flatMap((d) => [d.rotations, d.refused])) : 1;
  const step = Math.max(1, Math.ceil(max / 4));
  const top = step * 4;
  const total = days ? days.reduce((a, d) => a + d.rotations + d.refused, 0) : 0;
  const fmt = (iso: string) => new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", timeZone: "UTC" }).format(new Date(`${iso}T00:00:00Z`));
  // Axis: the day number, with the month on the first day shown and on the 1st.
  const tick = (iso: string, i: number) => (i === 0 || iso.endsWith("-01") ? fmt(iso) : String(Number(iso.slice(8))));
  return (
    <Panel
      testId="sv-panel-events"
      title="Rotation events & refused requests"
      sub="Rotations completed versus access requests the vault refused, per day."
      meta={
        <Link href={href({}, { tab: "audit" })} scroll={false} className={META} data-testid="sv-events-audit-link">
          {CHART_DAYS} days · UTC <ArrowUpRight className="h-[11px] w-[11px]" aria-hidden />
        </Link>
      }
    >
      {!days ? (
        <p className={cn("m-auto max-w-[260px] text-center text-[12px]", MUTED)}>The access audit log could not be read, so there is nothing to chart.</p>
      ) : (
        <>
          <div className="relative mt-[16px] h-[170px] pl-[22px]">
            {[0, 1, 2, 3, 4].map((g) => (
              <div key={g} className="absolute inset-x-0 flex items-center" style={{ bottom: `${(g / 4) * 100}%` }}>
                <span className="w-[18px] -translate-y-[0.5px] text-right text-[9px] tabular-nums text-[#9aa2ad]">{g * step}</span>
                <span className="ml-[4px] h-px flex-1 bg-[#eef1f5] dark:bg-slate-800" />
              </div>
            ))}
            <div className="absolute inset-y-0 left-[26px] right-0 flex items-end justify-between gap-[3px]">
              {days.map((d) => (
                <div key={d.day} tabIndex={0} className="group relative flex h-full flex-1 items-end justify-center gap-[2px] outline-none" aria-label={`${fmt(d.day)}: ${d.rotations} rotations, ${d.refused} refused`}>
                  <span className={cn("w-[38%] max-w-[12px] rounded-t-[3px]", ROT)} style={{ height: `${(d.rotations / top) * 100}%`, minHeight: d.rotations ? 2 : 0 }} />
                  <span className={cn("w-[24%] max-w-[8px] rounded-t-[3px]", REF)} style={{ height: `${(d.refused / top) * 100}%`, minHeight: d.refused ? 2 : 0 }} />
                  <span className="pointer-events-none absolute bottom-[calc(100%+4px)] left-1/2 z-10 hidden -translate-x-1/2 whitespace-nowrap rounded-md bg-[#0d1f3c] px-2 py-1 text-[10.5px] leading-[15px] text-white shadow-lg group-hover:block group-focus-visible:block dark:bg-slate-700">
                    <b className="font-semibold">{fmt(d.day)}</b>
                    <br />
                    {d.rotations} rotation{d.rotations === 1 ? "" : "s"} · {d.refused} refused
                  </span>
                </div>
              ))}
            </div>
          </div>
          <div className="mt-[6px] flex justify-between gap-[3px] pl-[26px]">
            {days.map((d, i) => (
              <span key={d.day} className="flex-1 whitespace-nowrap text-center text-[9.5px] tabular-nums text-[#8a93a0]">
                {tick(d.day, i)}
              </span>
            ))}
          </div>
          <div className={cn("mt-auto flex items-center justify-center gap-[22px] pt-[10px] text-[11px]", MUTED)}>
            <span className="inline-flex items-center gap-[6px]">
              <span className={cn("h-[9px] w-[9px] rounded-[2px]", ROT)} /> Rotations completed
            </span>
            <span className="inline-flex items-center gap-[6px]">
              <span className={cn("h-[9px] w-[9px] rounded-[2px]", REF)} /> Refused requests
            </span>
            {total === 0 && <span className="text-[#9aa2ad]">· none in {CHART_DAYS} days</span>}
          </div>
        </>
      )}
    </Panel>
  );
}

// ── zero-trust posture ───────────────────────────────────────────────────────

function Row({ link, testId, children }: { link: string | null; testId: string; children: ReactNode }) {
  const cls = "group flex items-center gap-[13px] py-[11px]";
  return link ? (
    <Link href={link} scroll={false} className={cls} data-testid={testId}>
      {children}
    </Link>
  ) : (
    <div className={cls} data-testid={testId}>
      {children}
    </div>
  );
}

export function PosturePanel({ rows }: { rows: PostureRow[] }) {
  return (
    <Panel
      testId="sv-panel-posture"
      title="Zero-trust secrets posture"
      sub="Keep values out of sight and give access only to named workloads."
      meta={
        <Link href={href({}, { tab: "locked" })} scroll={false} className={META} data-testid="sv-posture-locked-link">
          Locked secrets <ArrowUpRight className="h-[11px] w-[11px]" aria-hidden />
        </Link>
      }
    >
      <ul className="mt-[10px] divide-y divide-[#eef1f5] dark:divide-slate-800">
        {rows.map((r) => (
          <li key={r.key}>
            <Row link={r.link} testId={`sv-posture-${r.key}`}>
              <span
                className={cn(
                  "flex h-[32px] w-[32px] shrink-0 items-center justify-center rounded-[8px]",
                  r.ok ? "bg-[#e3f5ea] text-[#1c8a55] dark:bg-emerald-500/15 dark:text-emerald-300" : r.tone === "slate" ? "bg-[#eef1f5] text-[#5b6472] dark:bg-slate-800 dark:text-slate-300" : r.tone === "red" ? "bg-[#fde8ea] text-[#d23f52] dark:bg-rose-500/15 dark:text-rose-300" : "bg-[#fcf1dc] text-[#c3841f] dark:bg-amber-500/15 dark:text-amber-300",
                )}
              >
                {r.ok ? <Check className="h-[16px] w-[16px]" strokeWidth={2.4} aria-hidden /> : r.tone === "slate" ? <Info className="h-[15px] w-[15px]" aria-hidden /> : <TriangleAlert className="h-[15px] w-[15px]" strokeWidth={2.2} aria-hidden />}
              </span>
              <span className="min-w-0 flex-1">
                <span className={cn("block truncate text-[13px] font-semibold leading-[18px]", r.link && "group-hover:underline", INK)}>{r.title}</span>
                <span className={cn("block truncate text-[11.5px] leading-[16px]", MUTED)} title={r.body}>
                  {r.body}
                </span>
              </span>
              <span className={cn("inline-flex h-[24px] shrink-0 items-center rounded-[6px] px-[9px] text-[11px] font-semibold", CHIP[r.tone])}>{r.chip}</span>
            </Row>
          </li>
        ))}
      </ul>
    </Panel>
  );
}

// ── access pathway of one secret ─────────────────────────────────────────────

const STEP_BOX: Record<Step["state"], string> = {
  ok: "border-[#cfe8d9] bg-[#f1faf4] text-[#1c8a55] dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-300",
  warn: "border-[#f1d9ad] bg-[#fdf5e6] text-[#b07a22] dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-300",
  bad: "border-[#f4c7cd] bg-[#fdeff1] text-[#c23b50] dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-300",
  idle: "border-[#e3e8ef] bg-[#f7f9fc] text-[#5b6472] dark:border-slate-700 dark:bg-slate-800/60 dark:text-slate-300",
};

function StepIcon({ state }: { state: Step["state"] }) {
  if (state === "ok") return <Check className="h-[13px] w-[13px]" strokeWidth={2.6} aria-hidden />;
  if (state === "bad") return <X className="h-[13px] w-[13px]" strokeWidth={2.6} aria-hidden />;
  if (state === "warn") return <span className="text-[13px] font-bold leading-[13px]">!</span>;
  return <Dot className="h-[16px] w-[16px]" strokeWidth={4} aria-hidden />;
}

export function PathwayPanel({ secret, query, requests, refused }: { secret: Secret | null; query: Query; requests: number | null; refused: number | null }) {
  const p = secret ? pathwayOf(secret) : null;
  const callout = {
    amber: "border-[#f1d9ad] bg-[#fdf6e9] text-[#7a5418] dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200",
    red: "border-[#f4c7cd] bg-[#fdeff1] text-[#8f2636] dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-200",
    green: "border-[#cfe8d9] bg-[#f1faf4] text-[#1d5c3d] dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-200",
  };
  const lead = { amber: "text-[#a8711c] dark:text-amber-300", red: "text-[#c23b50] dark:text-rose-300", green: "text-[#1c8250] dark:text-emerald-300" };
  return (
    <Panel
      testId="sv-panel-pathway"
      title="Secret access pathway"
      sub="The checks a secret passes before a workload can use it."
      meta={
        secret ? (
          <Link href={href(query, { id: secret.id, pane: "access" })} scroll={false} className={META} title={secret.path}>
            Secret: {secret.ref} <ArrowUpRight className="h-[11px] w-[11px]" aria-hidden />
          </Link>
        ) : undefined
      }
    >
      {!secret || !p ? (
        <p className={cn("m-auto max-w-[260px] text-center text-[12px]", MUTED)}>Open a secret in the register to see its pathway.</p>
      ) : (
        <>
          <p className={cn("mt-[10px] truncate text-[12px] font-semibold", INK)} title={secret.path}>
            {secret.path}
          </p>
          <ol className="mt-[8px] flex items-stretch gap-[4px]">
            {p.steps.map((s, i) => (
              <li key={s.key} className="flex min-w-0 flex-1 items-center gap-[4px]">
                <span title={s.hint} className={cn("flex h-[60px] min-w-0 flex-1 flex-col items-center justify-center gap-[6px] rounded-[7px] border px-1", STEP_BOX[s.state])}>
                  <StepIcon state={s.state} />
                  <span className="max-w-full truncate text-[10.5px] font-medium">{s.label}</span>
                  <span className="sr-only">: {s.hint}</span>
                </span>
                {i < p.steps.length - 1 && <ChevronRight className="h-[12px] w-[12px] shrink-0 text-[#b3bac4]" aria-hidden />}
              </li>
            ))}
          </ol>
          <div className={cn("mt-[12px] rounded-[8px] border px-[13px] py-[10px] text-[12px] leading-[18px]", callout[p.callout.tone])} role="status">
            <b className={cn("font-semibold", lead[p.callout.tone])}>{p.callout.lead}</b> {p.callout.text}
          </div>
          <dl className="mt-auto grid grid-cols-3 gap-[8px] pt-[12px] text-center">
            {[
              ["Requests", requests === null ? "—" : requests.toLocaleString()],
              ["Refused", refused === null ? "—" : refused.toLocaleString()],
              ["Live leases", secret.liveLeases.length.toLocaleString()],
            ].map(([k, v]) => (
              <div key={k} className="rounded-[7px] bg-[#f6f8fb] py-[6px] dark:bg-slate-800/60">
                <dt className={cn("text-[10px] uppercase tracking-[0.05em]", MUTED)}>{k}</dt>
                <dd className={cn("text-[15px] font-bold tabular-nums", INK)}>{v}</dd>
              </div>
            ))}
          </dl>
          <p className={cn("mt-[6px] text-center text-[10px]", MUTED)}>Requests and refusals: last {WINDOW_DAYS} days.</p>
        </>
      )}
    </Panel>
  );
}
