// The three panels of the Secret Vault mock (325px): rotation events against
// refused requests (14 days), what needs someone to act (each row with the
// button that fixes it), and the refused requests grouped by caller and secret.

import type { ReactNode } from "react";
import { ArrowUpRight, CircleCheck } from "lucide-react";
import { cn } from "@/lib/utils";
import { principalLabel } from "@/lib/directory";
import {
  ATTENTION_SHOWN,
  CHART_DAYS,
  REFUSALS_SHOWN,
  WINDOW_DAYS,
  href,
  type Attention,
  type AttentionItem,
  type AttentionKind,
  type ChartDay,
  type Query,
  type RefusalGroup,
  type Tone,
} from "@/lib/secret-vault-console";
import { CARD, CHIP, INK, MUTED } from "@/components/admin/delegations/console/palette";
import { ChangeAccessButton, RevokeExceptionButton, RotateButton } from "./actions-client";
import { fmtDate, fmtTime } from "./register";
import { FocusLink } from "./focus";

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
        <FocusLink href={href({}, { tab: "audit" })} target="register" className={META} data-testid="sv-events-audit-link">
          {CHART_DAYS} days · UTC <ArrowUpRight className="h-[11px] w-[11px]" aria-hidden />
        </FocusLink>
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

// ── needs attention ──────────────────────────────────────────────────────────

// Each count opens the register tab that lists exactly those secrets.
const KIND: Record<AttentionKind, { label: string; tone: Tone; link: Query; title: string }> = {
  emergency: { label: "Emergency", tone: "red", link: { tab: "emergency" }, title: "Secrets with an open emergency (break-glass) window" },
  overdue: { label: "Overdue", tone: "red", link: { tab: "overdue" }, title: "Secrets past their rotation target" },
  due: { label: "Due soon", tone: "amber", link: { tab: "due" }, title: "Secrets that reach their rotation target in the next 14 days" },
  locked: { label: "Locked", tone: "slate", link: { tab: "locked" }, title: "Secrets no workload may use" },
};

/** The line under the path, in plain words. */
function noteOf(i: AttentionItem): string {
  const s = i.secret;
  if (i.kind === "emergency" && i.exception) return `Opened by ${principalLabel(i.exception.approved_by_principal_id)} · closes ${fmtTime(i.exception.expires_at)}`;
  if (i.kind === "overdue") return `Overdue since ${fmtDate(s.nextDue)} · ${s.type}`;
  if (i.kind === "due") return `Due ${fmtDate(s.nextDue)} · ${s.type}`;
  return "No workload may use it, so every request is refused";
}

function AttentionAction({ i }: { i: AttentionItem }) {
  const s = i.secret;
  if (i.kind === "emergency" && i.exception) return <RevokeExceptionButton id={i.exception.exception_id} version={i.exception.record_version} path={s.path} compact />;
  if (i.kind === "locked")
    return (
      <ChangeAccessButton
        s={{ id: s.id, path: s.path, workloads: s.workloads, maxLeaseSeconds: s.maxLeaseSeconds, scope: s.scope, legalEntityId: s.legalEntityId, rotationSeconds: s.rotationSeconds }}
        compact
      />
    );
  return <RotateButton id={s.id} path={s.path} live={s.liveLeases.length} requestId={crypto.randomUUID()} compact />;
}

export function AttentionPanel({ attention, readable, query }: { attention: Attention | null; readable: boolean; query: Query }) {
  const shown = attention?.items.slice(0, ATTENTION_SHOWN) ?? [];
  const pane: Record<AttentionKind, string> = { emergency: "emergency", overdue: "rotation", due: "rotation", locked: "access" };
  return (
    <Panel testId="sv-panel-attention" title="Needs attention" sub="The most urgent first. Fix each one from here, or open it for the details.">
      {!readable || !attention ? (
        <p className={cn("m-auto max-w-[260px] text-center text-[12px]", MUTED)}>The vault could not be read, so there is nothing to list.</p>
      ) : (
        <>
          <div className="mt-[12px] flex flex-wrap gap-[6px]">
            {(Object.keys(KIND) as AttentionKind[]).map((k) => {
              const n = attention.counts[k];
              const cls = cn("inline-flex h-[24px] items-center gap-[5px] rounded-[6px] px-[8px] text-[11px] font-semibold", n ? CHIP[KIND[k].tone] : CHIP.slate);
              const body = (
                <>
                  {KIND[k].label} <span className="tabular-nums">{n === null ? "—" : n.toLocaleString()}</span>
                </>
              );
              const title = n === null ? "The emergency-access register is not visible to your role" : KIND[k].title;
              return (
                <FocusLink key={k} href={href({}, KIND[k].link)} target="register" className={cn(cls, "hover:underline")} data-testid={`sv-attn-count-${k}`} title={title}>
                  {body}
                </FocusLink>
              );
            })}
          </div>
          {shown.length === 0 ? (
            <p className={cn("m-auto flex max-w-[280px] flex-col items-center gap-[8px] text-center text-[12px]", MUTED)} data-testid="sv-attn-empty">
              <CircleCheck className="h-[22px] w-[22px] text-[#1c8250] dark:text-emerald-300" aria-hidden />
              Nothing needs attention: no secret is overdue, due soon or locked, and no emergency window is open.
            </p>
          ) : (
            <ul className="mt-[8px] divide-y divide-[#eef1f5] dark:divide-slate-800">
              {shown.map((i) => (
                <li key={i.key} className="flex h-[50px] items-center gap-[10px]" data-testid="sv-attn-row" data-kind={i.kind}>
                  <span className={cn("inline-flex h-[20px] w-[74px] shrink-0 items-center justify-center rounded-[5px] text-[10.5px] font-semibold", CHIP[KIND[i.kind].tone])}>{KIND[i.kind].label}</span>
                  <span className="min-w-0 flex-1">
                    <FocusLink href={href(query, { id: i.secret.id, pane: pane[i.kind] })} target="details" className={cn("block truncate text-[12.5px] font-semibold leading-[17px] hover:underline", INK)} title={i.secret.path}>
                      {i.secret.path}
                    </FocusLink>
                    <span className={cn("block truncate text-[11px] leading-[15px]", MUTED)}>{noteOf(i)}</span>
                  </span>
                  <AttentionAction i={i} />
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </Panel>
  );
}

// ── refused requests ─────────────────────────────────────────────────────────

export function RefusedPanel({ groups, total }: { groups: RefusalGroup[] | null; total: number }) {
  const shown = groups?.slice(0, REFUSALS_SHOWN) ?? [];
  return (
    <Panel
      testId="sv-panel-refused"
      title="Refused requests"
      sub={`Who the vault turned away in the last ${WINDOW_DAYS} days, newest first, by caller and secret.`}
      meta={
        <FocusLink href={href({}, { tab: "requests", outcome: "refused" })} target="register" className={META} data-testid="sv-refused-link">
          All refused <ArrowUpRight className="h-[11px] w-[11px]" aria-hidden />
        </FocusLink>
      }
    >
      {!groups ? (
        <p className={cn("m-auto max-w-[260px] text-center text-[12px]", MUTED)}>The access audit log could not be read, so refused requests cannot be listed.</p>
      ) : shown.length === 0 ? (
        <p className={cn("m-auto flex max-w-[260px] flex-col items-center gap-[8px] text-center text-[12px]", MUTED)} data-testid="sv-refused-empty">
          <CircleCheck className="h-[22px] w-[22px] text-[#1c8250] dark:text-emerald-300" aria-hidden />
          No request was refused in the last {WINDOW_DAYS} days.
        </p>
      ) : (
        <>
          <ul className="mt-[10px] divide-y divide-[#eef1f5] dark:divide-slate-800">
            {shown.map((g) => {
              const link = href({}, { tab: "requests", outcome: "refused", q: g.path, id: g.secretId ?? undefined, pane: g.secretId ? "access" : undefined });
              return (
                <li key={g.key}>
                  <FocusLink href={link} target={g.secretId ? "details" : "register"} className="group flex h-[44px] items-center gap-[10px]" data-testid="sv-refused-row">
                    <span className={cn("inline-flex h-[22px] min-w-[36px] shrink-0 items-center justify-center rounded-[5px] px-[6px] text-[11px] font-bold tabular-nums", CHIP.red)}>{g.count}×</span>
                    <span className="min-w-0 flex-1">
                      <span className={cn("block truncate text-[12.5px] leading-[17px]", INK)} title={`${g.who} → ${g.path}`}>
                        <b className="font-semibold group-hover:underline">{principalLabel(g.who)}</b>
                        <span className={MUTED}> → {g.path}</span>
                      </span>
                      <span className={cn("block truncate text-[11px] leading-[15px]", MUTED)}>
                        {g.reason} · last {fmtTime(g.lastAt)}
                      </span>
                    </span>
                  </FocusLink>
                </li>
              );
            })}
          </ul>
          <p className={cn("mt-auto pt-[8px] text-center text-[10.5px]", MUTED)} data-testid="sv-refused-summary">
            {total.toLocaleString()} refused · {groups.length.toLocaleString()} caller–secret {groups.length === 1 ? "pair" : "pairs"}
            {groups.length > shown.length ? ` · showing the newest ${shown.length}` : ""}
          </p>
        </>
      )}
    </Panel>
  );
}
