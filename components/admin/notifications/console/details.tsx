// The right column of the mock: the "Notification details" card (822px) and
// the "Delivery & channel health" card (309px) under it.

import Link from "next/link";
import type { ReactNode } from "react";
import { ArrowRight, ArrowUpRight, Check, Download, Lock, Minus, X } from "lucide-react";
import { cn } from "@/lib/utils";
import {
  CATEGORY_LABEL,
  HEALTH_WINDOW_DAYS,
  PRIORITY_LABEL,
  PRIORITY_RULE,
  channelLabel,
  deliveryOf,
  guidanceOf,
  href,
  isUnreadCopy,
  linkOf,
  readStateOf,
  stepsOf,
  timelineOf,
  utcTime,
  type AttemptsByCopy,
  type ChannelHealth,
  type Message,
  type Query,
} from "@/lib/notification-inbox";
import { MarkReadButton } from "./client";
import { Chip } from "./inbox";
import { CARD, CATEGORY_TONE, CHIP, DIVIDE, DOT, FAINT, INK, LINK, MUTED, NAVY, OUTLINE, PRIORITY_TONE, TILE, WORD } from "./palette";

export const PANES = [
  { key: "overview", label: "Overview" },
  { key: "routing", label: "Routing & delivery" },
  { key: "audit", label: "Audit history" },
] as const;
export type PaneKey = (typeof PANES)[number]["key"];

export function paneOf(q: Query): PaneKey {
  return PANES.some((p) => p.key === q.pane) ? (q.pane as PaneKey) : "overview";
}

const CALLOUT = {
  blue: "border-[#e3e9f2] bg-[#f7f9fc] dark:border-slate-700 dark:bg-slate-800/50",
  amber: "border-[#f3e3c3] bg-[#fffaf0] dark:border-amber-500/30 dark:bg-amber-500/10",
  red: "border-[#f6d7da] bg-[#fff7f7] dark:border-rose-500/30 dark:bg-rose-500/10",
} as const;

const TILE_OF = { critical: TILE.red, high: TILE.amber, normal: TILE.blue } as const;
const GLYPH = { critical: "!", high: "!", normal: "i" } as const;

function Fact({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex h-[30px] items-center gap-3">
      <dt className={cn("w-[141px] shrink-0 truncate text-[13px]", MUTED)}>{label}</dt>
      <dd className={cn("min-w-0 truncate text-[13.5px] font-semibold", INK)}>{children}</dd>
    </div>
  );
}

function CardHeader({ title, closeHref }: { title: string; closeHref?: string }) {
  return (
    <div className={cn("flex h-[60px] shrink-0 items-start justify-between border-b px-[21px] pt-[16px]", DIVIDE)}>
      <h2 className={cn("text-[22px] font-bold leading-[28px] tracking-[-0.01em]", INK)}>{title}</h2>
      {closeHref && (
        <Link href={closeHref} scroll={false} aria-label="Close details" className="mt-[3px] rounded-md p-1 text-[#9aa2ad] hover:bg-slate-100 hover:text-slate-600 dark:hover:bg-slate-800" data-testid="nt-details-close">
          <X className="h-[15px] w-[15px]" aria-hidden />
        </Link>
      )}
    </div>
  );
}

export function EmptyDetails({ text }: { text: string }) {
  return (
    <section aria-label="Notification details" className={cn(CARD, "flex flex-col @min-[80rem]:min-h-[822px]")} data-testid="nt-details">
      <CardHeader title="Notification details" />
      <div className={cn("flex flex-1 items-center justify-center px-8 py-16 text-center text-[13.5px]", MUTED)}>{text}</div>
    </section>
  );
}

export function DetailsCard({
  m,
  query,
  pane,
  entityName,
  closeHref,
  receiptHref,
  attempts = {},
  now,
}: {
  m: Message;
  query: Query;
  pane: PaneKey;
  entityName: (id: string) => string;
  closeHref: string;
  receiptHref: string;
  /** Delivery attempts per copy, when the reader may read them (data.ts loadAttempts). */
  attempts?: AttemptsByCopy;
  now: number;
}) {
  const guide = guidanceOf(m, now);
  const link = linkOf(m);
  const primary = deliveryOf(m.primary, now);
  const steps = stepsOf(m, now);
  const unreadIds = m.copies.filter(isUnreadCopy).map((c) => c.notification_id);
  const read = readStateOf(m);

  return (
    <section aria-label="Notification details" className={cn(CARD, "flex flex-col @min-[80rem]:min-h-[822px]")} data-testid="nt-details">
      <CardHeader title="Notification details" closeHref={closeHref} />
      <div className="flex flex-1 flex-col px-[21px] pt-[19px]">
        <p className={cn("truncate text-[12.5px] font-semibold leading-[16px]", FAINT)} data-testid="nt-details-ref">
          {m.ref} · {m.primary.source_event_type || "direct send"}
        </p>
        <div className="mt-[9px] flex items-center gap-[12px]">
          <span className={cn("flex h-[46px] w-[46px] shrink-0 items-center justify-center rounded-[10px] text-[22px] font-black", TILE_OF[m.priority])} aria-hidden>
            {GLYPH[m.priority]}
          </span>
          <h3 className={cn("line-clamp-2 text-[19px] font-bold leading-[25px]", INK)} data-testid="nt-details-title">
            {m.subject}
          </h3>
        </div>
        <div className="mt-[10px] flex flex-wrap gap-[8px]">
          <Chip tone={PRIORITY_TONE[m.priority]} title={PRIORITY_RULE} className="h-[22px]">
            {PRIORITY_LABEL[m.priority]} priority
          </Chip>
          <Chip tone={CATEGORY_TONE[m.category]} className="h-[22px]">
            {CATEGORY_LABEL[m.category]}
          </Chip>
          {m.unread && (
            <Chip tone="blue" className="h-[22px]">
              Unread
            </Chip>
          )}
        </div>
        <p className={cn("mt-[12px] line-clamp-2 whitespace-pre-line text-[15px] leading-[23px]", MUTED)} title={m.body}>
          {m.body || "This notice has no message text."}
        </p>

        <div className={cn("mt-[16px] min-h-[91px] rounded-[9px] border px-[16px] pb-[10px] pt-[15px]", CALLOUT[guide.tone])} data-testid="nt-guidance">
          <p className={cn("text-[15px] font-semibold leading-[20px]", INK)}>{guide.title}</p>
          <p className={cn("mt-[5px] line-clamp-2 text-[13.5px] leading-[19px]", MUTED)}>{guide.text}</p>
        </div>

        <nav aria-label="Detail views" className={cn("mt-[20px] flex h-[40px] gap-[16px] border-b", DIVIDE)}>
          {PANES.map((p) => {
            const on = p.key === pane;
            return (
              <Link
                key={p.key}
                href={href(query, { pane: p.key === "overview" ? undefined : p.key })}
                scroll={false}
                aria-current={on ? "page" : undefined}
                data-testid={`nt-pane-${p.key}`}
                className={cn(
                  "relative flex items-center pb-[7px] text-[13.5px] whitespace-nowrap",
                  on ? "font-semibold text-[#0b1b3a] dark:text-white" : "font-medium text-[#8b93a0] hover:text-[#0b1b3a] dark:text-slate-400 dark:hover:text-slate-100",
                )}
              >
                {p.label}
                {on && <span className="absolute inset-x-0 bottom-[-1px] h-[2.5px] rounded-full bg-[#c69a4f]" />}
              </Link>
            );
          })}
        </nav>

        <div className="h-[268px] overflow-y-auto pt-[11px] scrollbar-thin" data-testid={`nt-pane-body-${pane}`}>
          {pane === "overview" && (
            <dl>
              <Fact label="Entity / tenant">{entityName(m.entityId)}</Fact>
              <Fact label="Priority">{PRIORITY_LABEL[m.priority]}</Fact>
              <Fact label="Received">{utcTime(m.createdAt)}</Fact>
              <Fact label="Read">{m.readAt ? utcTime(m.readAt) : read === "unread" ? "Not yet" : read === "not_delivered" ? "Not delivered in-app" : "Not tracked for email"}</Fact>
              <Fact label="Source event">{m.primary.source_event_type || "—"}</Fact>
              <Fact label="Linked record">{m.primary.source_reference || "—"}</Fact>
              <Fact label="Correlation ID">
                <span title={m.primary.correlation_id}>{m.primary.correlation_id || "—"}</span>
              </Fact>
              <Fact label="Delivery status">
                <span title={primary.hint} className={cn("inline-flex h-[24px] items-center gap-[4px] rounded-[6px] px-[8px] text-[12px] font-semibold", CHIP[primary.tone])}>
                  {primary.tone === "green" && <Check className="h-[12px] w-[12px]" strokeWidth={2.8} aria-hidden />}
                  {primary.label}
                </span>
              </Fact>
            </dl>
          )}

          {pane === "routing" && (
            <ul className="space-y-[10px]">
              {m.copies.map((c) => {
                const d = deliveryOf(c, now);
                return (
                  <li key={c.notification_id} className={cn("rounded-[9px] border px-[13px] py-[10px]", DIVIDE)}>
                    <div className="flex items-center justify-between gap-2">
                      <span className={cn("text-[13.5px] font-semibold", INK)}>{channelLabel(c.channel)}</span>
                      <span title={d.hint} className={cn("inline-flex h-[22px] items-center rounded-[6px] px-[8px] text-[11.5px] font-semibold", CHIP[d.tone])}>
                        {d.label}
                      </span>
                    </div>
                    <dl className="mt-[6px] space-y-[3px] text-[12.5px]">
                      <div className="flex gap-2">
                        <dt className={cn("w-[96px] shrink-0", MUTED)}>Sent to</dt>
                        <dd className={cn("min-w-0 truncate", INK)}>
                          {c.recipient_address || (c.channel === "IN_APP" ? "Your in-app inbox" : "—")}
                          {c.recipient_address_source && (
                            <span className={FAINT}> · {c.recipient_address_source === "IDENTITY_CONTEXT" ? "from your identity record" : "given by the sender"}</span>
                          )}
                        </dd>
                      </div>
                      <div className="flex gap-2">
                        <dt className={cn("w-[96px] shrink-0", MUTED)}>Attempts</dt>
                        <dd className={INK}>{c.delivery_attempts ?? 0}</dd>
                      </div>
                      {c.provider_response && (
                        <div className="flex gap-2">
                          <dt className={cn("w-[96px] shrink-0", MUTED)}>Provider note</dt>
                          <dd className={cn("min-w-0 truncate", INK)} title={`${c.provider_response} — acceptance only, not proof it was read`}>
                            {c.provider_response}
                          </dd>
                        </div>
                      )}
                      {c.failure_reason && (
                        <div className="flex gap-2">
                          <dt className={cn("w-[96px] shrink-0", MUTED)}>Last problem</dt>
                          <dd className="min-w-0 text-[#c23b50] dark:text-rose-300">{c.failure_reason}</dd>
                        </div>
                      )}
                    </dl>
                  </li>
                );
              })}
            </ul>
          )}

          {pane === "audit" && (
            <ol className="relative ml-[5px] border-l border-[#e4e9f0] dark:border-slate-700" data-testid="nt-timeline">
              {timelineOf(m, attempts).map((e, i) => (
                <li key={i} className="relative pb-[11px] pl-[16px]">
                  <span className={cn("absolute -left-[5px] top-[5px] h-[9px] w-[9px] rounded-full ring-2 ring-white dark:ring-slate-900", DOT[e.tone])} aria-hidden />
                  <p className={cn("text-[13px] font-semibold leading-[18px]", INK)}>{e.what}</p>
                  <p className={cn("text-[12px] leading-[16px]", FAINT)}>
                    {utcTime(e.at)}
                    {e.detail ? ` · ${e.detail}` : ""}
                  </p>
                </li>
              ))}
            </ol>
          )}
        </div>

        <ol className={cn("grid grid-cols-4 border-t pt-[16px]", DIVIDE)} aria-label="Progress" data-testid="nt-steps">
          {steps.map((s, i) => (
            <li key={s.label} className="flex flex-col items-center" title={s.note}>
              <span
                className={cn(
                  "flex h-[26px] w-[26px] items-center justify-center rounded-full text-[12px] font-semibold",
                  s.state === "done" && "bg-[#e2f5ea] text-[#2f9a6b] dark:bg-emerald-500/15 dark:text-emerald-300",
                  s.state === "current" && "bg-[#fdf0dc] text-[#a8792f] dark:bg-amber-500/15 dark:text-amber-300",
                  s.state === "failed" && "bg-[#ffecec] text-[#c23b50] dark:bg-rose-500/15 dark:text-rose-300",
                  s.state === "na" && "bg-[#e8edf5] text-[#8a94a6] dark:bg-slate-800 dark:text-slate-400",
                )}
              >
                {s.state === "done" ? (
                  <Check className="h-[13px] w-[13px]" strokeWidth={2.8} aria-hidden />
                ) : s.state === "failed" ? (
                  <X className="h-[13px] w-[13px]" strokeWidth={2.8} aria-hidden />
                ) : s.state === "na" ? (
                  <Minus className="h-[13px] w-[13px]" strokeWidth={2.8} aria-hidden />
                ) : (
                  i + 1
                )}
              </span>
              <span className={cn("mt-[6px] text-[12.5px] leading-[16px]", MUTED)}>{s.label}</span>
              <span className="sr-only">{s.note}</span>
            </li>
          ))}
        </ol>

        <div className="mb-[19px] mt-[17px] grid grid-cols-2 gap-[11px]">
          {link ? (
            <Link href={link.href} className={cn("inline-flex h-[44px] items-center justify-center gap-[7px] rounded-[9px] text-[14px] font-semibold", NAVY)} data-testid="nt-open-linked">
              <ArrowUpRight className="h-[15px] w-[15px]" aria-hidden /> {link.label}
            </Link>
          ) : (
            <a href={receiptHref} download className={cn("inline-flex h-[44px] items-center justify-center gap-[7px] rounded-[9px] text-[14px] font-semibold", NAVY)} data-testid="nt-receipt">
              <Download className="h-[15px] w-[15px]" aria-hidden /> Download receipt
            </a>
          )}
          {unreadIds.length > 0 ? (
            <MarkReadButton ids={unreadIds} testId="nt-mark-read" className={cn("inline-flex h-[44px] w-full items-center justify-center rounded-[9px] text-[14px] font-semibold", OUTLINE)}>
              Mark as read
            </MarkReadButton>
          ) : (
            <span
              className={cn("inline-flex h-[44px] items-center justify-center gap-[6px] rounded-[9px] border border-dashed border-[#dfe4ec] text-[13px] font-medium dark:border-slate-700", MUTED)}
              data-testid="nt-read-state"
              title={
                m.readAt ? `Opened ${utcTime(m.readAt)}` : read === "not_delivered" ? "The in-app copy was not delivered, so there is nothing to mark." : "Email cannot report whether it was opened."
              }
            >
              {m.readAt ? (
                <>
                  <Check className="h-[14px] w-[14px] text-[#2f9a6b]" strokeWidth={2.6} aria-hidden /> Read
                </>
              ) : read === "not_delivered" ? (
                "Not delivered in-app"
              ) : (
                "No read status for email"
              )}
            </span>
          )}
        </div>
      </div>
    </section>
  );
}

export function HealthCard({ rows, scope }: { rows: ChannelHealth[]; scope: string }) {
  return (
    <section aria-label="Delivery and channel health" className={cn(CARD, "px-[20px] pb-[17px] pt-[15px]")} data-testid="nt-health">
      <div className="flex items-start justify-between gap-3">
        <h2 className={cn("text-[16.5px] font-bold leading-[22px]", INK)}>Delivery &amp; channel health</h2>
        <Link href="/admin/notifications/deliveries" className={cn("mt-[1px] inline-flex shrink-0 items-center gap-[4px] text-[13.5px] font-semibold", LINK)} data-testid="nt-register-link">
          Open register <ArrowRight className="h-[13px] w-[13px]" strokeWidth={2.4} aria-hidden />
        </Link>
      </div>
      <ul className="mt-[11px]">
        {rows.map((r) => (
          <li
            key={r.channel}
            className={cn("flex h-[37px] items-center justify-between gap-3 border-b text-[13.5px]", DIVIDE)}
            data-testid={`nt-health-${r.channel}`}
            title={r.rate === null ? undefined : `${r.sent} delivered, ${r.failed} failed in the last ${HEALTH_WINDOW_DAYS} days`}
          >
            <span className="flex items-center gap-[10px] text-[#3c4655] dark:text-slate-300">
              <span className={cn("h-[8px] w-[8px] rounded-full", DOT[r.tone])} aria-hidden />
              {r.label}
            </span>
            <span className={cn("font-bold", WORD[r.tone])}>{r.text}</span>
          </li>
        ))}
      </ul>
      <p className="mt-[14px] min-h-[81px] rounded-[9px] border border-[#f3e3c3] bg-[#fffaf0] px-[15px] py-[11px] text-[13px] leading-[19px] text-[#8a6a35] dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200">
        <Lock className="mb-[3px] mr-[5px] inline h-[13px] w-[13px]" aria-hidden />
        Security and other mandatory notices cannot be muted or held back by anyone&rsquo;s preferences. Figures cover {scope}, last {HEALTH_WINDOW_DAYS} days.
      </p>
    </section>
  );
}
