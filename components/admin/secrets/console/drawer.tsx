// The "Secret details" card of the mock (415px, beside the register): the
// secret's name and health, sub-tabs (Details, Access, Rotation, Audit,
// Emergency), the "values are never shown" callout, and two commands: Request
// access and Rotate now. Everything shown is metadata; the one exception is a
// governed emergency retrieval, which shows the value once in its own dialog.

import Link from "next/link";
import type { ReactNode } from "react";
import { Check, Diamond, KeyRound, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { principalLabel } from "@/lib/directory";
import type { SecretAuditEntry } from "@/lib/api/secret-vault";
import { PANES, SCOPE_LABEL, STATUS_LABEL, STATUS_TONE, WINDOW_DAYS, duration, envLabel, href, openException, type PaneKey, type Query, type Request, type Secret } from "@/lib/secret-vault-console";
import { CARD, CHIP, INK, MUTED } from "@/components/admin/delegations/console/palette";
import { EmergencyRetrievalButton, EndLeaseButton, OpenExceptionButton, RequestAccessButton, RevokeExceptionButton, RotateButton } from "./actions-client";
import { fmtDate, fmtTime } from "./register";

function Fact({ k, children, tone }: { k: string; children: ReactNode; tone?: "red" | "green" }) {
  return (
    <div className="flex min-h-[36px] items-center justify-between gap-4 border-b border-[#eef1f5] py-[6px] dark:border-slate-800">
      <dt className={cn("shrink-0 text-[12px]", MUTED)}>{k}</dt>
      <dd
        className={cn(
          "min-w-0 truncate text-right text-[12px] font-semibold",
          tone === "red" ? "text-[#c23b50] dark:text-rose-300" : tone === "green" ? "text-[#1c8250] dark:text-emerald-300" : INK,
        )}
      >
        {children}
      </dd>
    </div>
  );
}

const EVENT: Record<string, { label: string; tone: keyof typeof CHIP }> = {
  REQUESTED: { label: "Asked", tone: "slate" },
  GRANTED: { label: "Granted", tone: "green" },
  DENIED: { label: "Refused", tone: "red" },
  REVOKED: { label: "Ended early", tone: "amber" },
  ROTATED: { label: "Rotated", tone: "blue" },
  EMERGENCY_RETRIEVAL: { label: "Break-glass", tone: "red" },
};

function EventList({ rows, empty }: { rows: SecretAuditEntry[]; empty: string }) {
  if (!rows.length) return <p className={cn("py-6 text-center text-[12px]", MUTED)}>{empty}</p>;
  return (
    <ul className="divide-y divide-[#eef1f5] dark:divide-slate-800">
      {rows.map((e) => {
        const ev = EVENT[e.event_type] ?? { label: e.event_type, tone: "slate" as const };
        const actor = principalLabel(e.acted_by_principal_id ?? e.requested_by_principal_id);
        return (
          <li key={e.audit_log_id} className="flex items-start gap-[10px] py-[8px]">
            <span className={cn("mt-[1px] inline-flex h-[20px] w-[78px] shrink-0 items-center justify-center rounded-[5px] text-[10.5px] font-semibold", CHIP[ev.tone])}>{ev.label}</span>
            <span className="min-w-0 flex-1">
              <span className={cn("block truncate text-[12px] font-medium", INK)}>{actor}</span>
              <span className={cn("block truncate text-[11px]", MUTED)} title={e.outcome_detail}>
                {fmtTime(e.recorded_at)}
                {e.outcome_detail ? ` · ${e.outcome_detail}` : ""}
              </span>
            </span>
          </li>
        );
      })}
    </ul>
  );
}

export function DetailCard({
  s,
  query,
  pane,
  closeHref,
  events,
  rotations,
  requests,
  now,
  keys,
  me,
}: {
  s: Secret;
  query: Query;
  pane: PaneKey;
  closeHref: string;
  /** Audit entries for this secret's path, newest first. */
  events: SecretAuditEntry[] | null;
  /** ROTATED entries for this path, newest first. */
  rotations: SecretAuditEntry[] | null;
  /** Decided requests for this path in the window. */
  requests: Request[] | null;
  now: number;
  keys: { access: string; rotate: string };
  /** The reader: the person who opened a break-glass window may not use it. */
  me: string;
}) {
  const open = openException(s.exceptions, now);
  const granted = requests?.filter((r) => r.outcome === "granted").length ?? 0;
  const refused = requests?.filter((r) => r.outcome === "refused").length ?? 0;
  return (
    <aside aria-label="Secret details" data-testid="sv-drawer" className={cn(CARD, "flex h-full min-h-0 flex-col")}>
      <div className="flex h-[56px] shrink-0 items-center justify-between border-b border-[#eef1f5] px-[20px] dark:border-slate-800">
        <h2 className={cn("text-[15px] font-semibold", INK)}>Secret details</h2>
        <Link href={closeHref} scroll={false} aria-label="Close details" className="rounded-md p-1 text-[#8a93a0] hover:bg-slate-100 hover:text-[#0d1f3c] dark:hover:bg-slate-800">
          <X className="h-[16px] w-[16px]" aria-hidden />
        </Link>
      </div>

      <div className="flex shrink-0 items-start gap-[13px] px-[20px] pt-[16px]">
        <span className="flex h-[46px] w-[46px] shrink-0 items-center justify-center rounded-[10px] bg-[#fcf1dc] text-[#b98222] dark:bg-amber-500/15 dark:text-amber-300">
          <KeyRound className="h-[20px] w-[20px]" aria-hidden />
        </span>
        <div className="min-w-0 flex-1">
          <p className={cn("break-words text-[15px] font-bold leading-[20px]", INK)} data-testid="sv-drawer-path">
            {s.path.split("/").map((part, i) => (
              <span key={i}>
                {i > 0 && "/"}
                {i > 0 && <wbr />}
                {part}
              </span>
            ))}
          </p>
          <p className={cn("mt-[4px] text-[11.5px] leading-[16px]", MUTED)}>
            {s.ref} · checked {fmtDate(new Date(now).toISOString())}
          </p>
        </div>
        <span className={cn("inline-flex h-[24px] shrink-0 items-center rounded-[6px] px-[9px] text-[10.5px] font-bold uppercase tracking-[0.04em]", CHIP[STATUS_TONE[s.status]])}>{STATUS_LABEL[s.status]}</span>
      </div>

      <nav aria-label="Detail sections" className="mx-[20px] mt-[14px] flex h-[40px] shrink-0 items-end gap-[20px] border-b border-[#eef1f5] dark:border-slate-800">
        {PANES.map((p) => {
          const on = p.key === pane;
          return (
            <Link
              key={p.key}
              href={href(query, { id: s.id, pane: p.key })}
              scroll={false}
              aria-current={on ? "page" : undefined}
              data-testid={`sv-pane-${p.key}`}
              className={cn("relative flex h-full items-center px-[4px] text-[12.5px]", on ? "font-semibold text-[#173f6e] dark:text-white" : "text-[#5b6472] hover:text-[#0d1f3c] dark:text-slate-400")}
            >
              {p.label}
              {on && <span className="absolute inset-x-0 bottom-0 h-[2px] rounded-full bg-[#173f6e] dark:bg-blue-400" />}
            </Link>
          );
        })}
      </nav>

      <div className="min-h-0 flex-1 overflow-y-auto px-[20px] pt-[6px]">
        {pane === "details" && (
          <dl>
            <Fact k="Secret type">{s.type}</Fact>
            <Fact k="Applies to">{SCOPE_LABEL[s.scope]}</Fact>
            <Fact k="Environment">{envLabel(s.env)}</Fact>
            <Fact k="Set up by">
              <span title={s.owner}>{principalLabel(s.owner)}</span>
            </Fact>
            <Fact k="Active since">{fmtDate(s.activeSince)}</Fact>
            <Fact k="Who can use it">{s.workloads.length ? `${s.workloads.length} ${s.workloads.length === 1 ? "workload" : "workloads"}` : "Nobody (locked)"}</Fact>
            <Fact k="One lease lasts">{duration(s.maxLeaseSeconds)}</Fact>
            <Fact k="Last rotation">{s.lastRotated ? fmtDate(s.lastRotated) : "None recorded"}</Fact>
            <Fact k="Next rotation due" tone={s.status === "overdue" ? "red" : undefined}>
              {fmtDate(s.nextDue)}
            </Fact>
            <Fact k="Human access" tone="green">
              <Check className="mr-1 inline h-[12px] w-[12px]" strokeWidth={3} aria-hidden />
              Short lease only
            </Fact>
            <Fact k="Audit trail" tone="green">
              <Check className="mr-1 inline h-[12px] w-[12px]" strokeWidth={3} aria-hidden />
              Every request recorded
            </Fact>
          </dl>
        )}

        {pane === "access" && (
          <div className="space-y-4 py-2">
            <div>
              <p className={cn("text-[11px] font-semibold uppercase tracking-[0.05em]", MUTED)}>Allowed to ask for a lease</p>
              {s.workloads.length ? (
                <ul className="mt-2 flex flex-wrap gap-[6px]">
                  {s.workloads.map((w) => (
                    <li key={w} title={w} className={cn("max-w-full truncate rounded-[6px] px-[8px] py-[3px] font-mono text-[11px]", CHIP.blue)}>
                      {principalLabel(w)}
                    </li>
                  ))}
                </ul>
              ) : (
                <p className={cn("mt-2 text-[12px]", MUTED)}>Nobody. The vault refuses every request for this secret.</p>
              )}
            </div>
            <div>
              <p className={cn("text-[11px] font-semibold uppercase tracking-[0.05em]", MUTED)}>Live leases ({s.liveLeases.length})</p>
              {s.liveLeases.length ? (
                <ul className="mt-1 divide-y divide-[#eef1f5] dark:divide-slate-800">
                  {s.liveLeases.map((l) => (
                    <li key={l.lease_id} className="flex items-center justify-between gap-3 py-[8px]">
                      <span className="min-w-0">
                        <span className={cn("block truncate text-[12px] font-medium", INK)}>{principalLabel(l.requested_by_principal_id)}</span>
                        <span className={cn("block text-[11px]", MUTED)}>Ends {fmtTime(l.expires_at)}</span>
                      </span>
                      <EndLeaseButton leaseId={l.lease_id} path={s.path} version={l.record_version} />
                    </li>
                  ))}
                </ul>
              ) : (
                <p className={cn("mt-2 text-[12px]", MUTED)}>No lease is live right now.</p>
              )}
            </div>
            <p className={cn("text-[12px]", MUTED)}>
              {requests === null ? "Requests could not be read." : `Last ${WINDOW_DAYS} days: ${granted} granted, ${refused} refused.`}{" "}
              <Link href={href({ tab: "requests", q: s.path })} scroll={false} className="font-medium text-[#1b4b7a] hover:underline dark:text-blue-300">
                See requests
              </Link>
            </p>
          </div>
        )}

        {pane === "rotation" && (
          <div className="py-2">
            <dl>
              <Fact k={s.scheduled ? "Rotates automatically" : "Rotation target"}>Every {s.targetDays} days</Fact>
              <Fact k="Last rotation">{s.lastRotated ? fmtDate(s.lastRotated) : "None recorded"}</Fact>
              <Fact k="Next rotation due" tone={s.status === "overdue" ? "red" : undefined}>
                {fmtDate(s.nextDue)}
              </Fact>
            </dl>
            <p className={cn("mt-3 text-[11.5px] leading-[17px]", MUTED)}>
              {s.scheduled
                ? "The vault rotates this secret on its own schedule; the date above is when it will. "
                : `No automatic rotation is set, so the target is this console's rule for a ${s.type.toLowerCase()}. ${s.lastRotated ? "" : `With no rotation recorded, it counts from when the current rule took effect (${fmtDate(s.activeSince)}). `}`}
              Rotating makes the vault generate a new value and end every live lease.
            </p>
            <p className={cn("mt-4 text-[11px] font-semibold uppercase tracking-[0.05em]", MUTED)}>Rotation history</p>
            {rotations === null ? <p className={cn("py-4 text-[12px]", MUTED)}>Rotation history could not be read.</p> : <EventList rows={rotations.slice(0, 6)} empty="No rotation recorded yet." />}
          </div>
        )}

        {pane === "emergency" && (
          <div className="space-y-3 py-2" data-testid="sv-emergency">
            {s.exceptions === null ? (
              <p className={cn("py-4 text-[12px]", MUTED)}>Your role cannot see emergency access windows.</p>
            ) : (
              <>
                <p className={cn("text-[12px] leading-[17px]", MUTED)}>
                  Break-glass: one person opens a time-boxed window with a reason and an incident; a different person may then retrieve the value once. Every step is recorded.
                </p>
                {open ? (
                  open.approved_by_principal_id === me ? (
                    <p className="rounded-[8px] bg-amber-50 px-3 py-2 text-[12px] text-amber-800 dark:bg-amber-500/10 dark:text-amber-200" data-testid="sv-own-exception">
                      You opened the window that is open now, so someone else retrieves the value.
                    </p>
                  ) : (
                    <EmergencyRetrievalButton id={s.id} path={s.path} />
                  )
                ) : (
                  <OpenExceptionButton path={s.path} />
                )}
                <p className={cn("text-[11px] font-semibold uppercase tracking-[0.05em]", MUTED)}>Windows ({s.exceptions.length})</p>
                {s.exceptions.length === 0 ? (
                  <p className={cn("text-[12px]", MUTED)}>No emergency access has been opened for this secret.</p>
                ) : (
                  <ul className="divide-y divide-[#eef1f5] dark:divide-slate-800">
                    {s.exceptions.map((e) => {
                      const live = e.status === "ACTIVE" && Date.parse(e.expires_at) > now;
                      return (
                        <li key={e.exception_id} className="flex items-start justify-between gap-3 py-[8px]" data-testid="sv-exception-row">
                          <span className="min-w-0">
                            <span className={cn("block truncate text-[12px] font-medium", INK)} title={e.reason}>
                              {e.reason}
                            </span>
                            <span className={cn("block text-[11px]", MUTED)}>
                              {live ? "Open" : e.status === "ACTIVE" ? "Expired" : e.status === "REVOKED" ? "Closed" : e.status.toLowerCase()} · {e.evidence_reference} · by {principalLabel(e.approved_by_principal_id)} ·{" "}
                              {live ? `until ${fmtTime(e.expires_at)}` : fmtDate(e.revoked_at ?? e.expires_at)}
                            </span>
                          </span>
                          {live && <RevokeExceptionButton id={e.exception_id} version={e.record_version} path={s.path} />}
                        </li>
                      );
                    })}
                  </ul>
                )}
              </>
            )}
          </div>
        )}

        {pane === "audit" && (
          <div className="py-2">
            {events === null ? (
              <p className={cn("py-4 text-[12px]", MUTED)}>The access audit log could not be read.</p>
            ) : (
              <EventList rows={events.slice(0, 10)} empty={`Nothing recorded for this secret in the last ${WINDOW_DAYS} days.`} />
            )}
            <Link href="/admin/secrets/export" prefetch={false} className="mt-2 inline-block text-[12px] font-medium text-[#1b4b7a] hover:underline dark:text-blue-300">
              Download the full audit report (CSV)
            </Link>
          </div>
        )}
      </div>

      <div className="shrink-0 px-[20px] pb-[18px] pt-[14px]">
        <div className="rounded-[9px] border border-[#cfe0f3] bg-[#f2f7fd] px-[14px] py-[11px] dark:border-blue-500/30 dark:bg-blue-500/10">
          <p className="flex items-center gap-[7px] text-[13px] font-semibold text-[#173f6e] dark:text-blue-200">
            <Diamond className="h-[12px] w-[12px] fill-current" aria-hidden /> The secret value is never shown
          </p>
          <p className="mt-[4px] text-[11.5px] leading-[17px] text-[#4e5a6b] dark:text-slate-300">
            Not on this page, not in exports. Listed workloads receive it through a short lease that ends on its own.
          </p>
        </div>
        <div className="mt-[14px] flex gap-[10px]">
          <RequestAccessButton path={s.path} requestId={keys.access} />
          <RotateButton id={s.id} path={s.path} live={s.liveLeases.length} requestId={keys.rotate} />
        </div>
      </div>
    </aside>
  );
}
