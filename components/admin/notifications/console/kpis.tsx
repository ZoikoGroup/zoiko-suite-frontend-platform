// The five KPI cards of the mock (127px tall, 46px icon tile). Each card is a
// link to the rows it counts.

import Link from "next/link";
import { CircleCheck, Clock3, Mail, Repeat2, TriangleAlert, type LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import { HEALTH_WINDOW_DAYS, channelLabel, href, type Kpis } from "@/lib/notification-inbox";
import { CARD, FAINT, INK, TILE } from "./palette";

type Card = {
  key: string;
  label: string;
  value: number | null;
  helper: string;
  tone: keyof typeof TILE;
  icon: LucideIcon;
  link: string;
  title: string;
};

export function InboxKpis({ kpis, unread, deliveriesKnown }: { kpis: Kpis; unread: boolean; deliveriesKnown: boolean }) {
  const ex = kpis.exceptions;
  const exParts = [ex.retrying && `${ex.retrying} retrying`, ex.failed && `${ex.failed} failed`, ex.unknown && `${ex.unknown} unknown`].filter(Boolean);
  const names = kpis.channels.map(channelLabel);
  const cards: Card[] = [
    {
      key: "unread",
      label: "Unread Messages",
      value: unread ? null : kpis.unread,
      helper: unread ? "Your notices could not be read" : "In-app notices you have not opened",
      tone: "blue",
      icon: Mail,
      link: href({}, { unread: "1" }),
      title: "Show only the notices you have not opened.",
    },
    {
      key: "action",
      label: "Action Required",
      value: unread ? null : kpis.action,
      // Unread inbox: unknown, not "nothing waits" (17 Dec 2026).
      helper: unread ? "Your notices could not be read" : kpis.action ? `${kpis.actionNew} arrived in the last 24 hours` : "Nothing waits on you",
      tone: "amber",
      icon: Clock3,
      link: href({}, { tab: "action" }),
      title: "Requests for your decision or for changes that you have not opened yet.",
    },
    {
      key: "critical",
      label: "Critical Alerts",
      value: unread ? null : kpis.critical,
      helper: unread ? "Your notices could not be read" : "Unread security & escalations",
      tone: "red",
      icon: TriangleAlert,
      link: href({}, { priority: "critical", unread: "1" }),
      title: "Critical notices you have not opened. Review each one.",
    },
    {
      key: "exceptions",
      label: "Delivery Exceptions",
      value: deliveriesKnown ? ex.total : null,
      helper: !deliveriesKnown ? "Delivery register not readable" : ex.total ? exParts.join(" · ") : `None in the last ${HEALTH_WINDOW_DAYS} days`,
      tone: "violet",
      icon: Repeat2,
      link: "/admin/notifications/deliveries",
      title: `Deliveries in the last ${HEALTH_WINDOW_DAYS} days that failed, are being retried, or whose outcome is unknown. Opens the delivery register.`,
    },
    {
      key: "channels",
      label: "Active Channels",
      value: deliveriesKnown ? kpis.channels.length : null,
      helper: !deliveriesKnown ? "Delivery register not readable" : names.length ? names.join(", ") : `None used in ${HEALTH_WINDOW_DAYS} days`,
      tone: "green",
      icon: CircleCheck,
      link: "/admin/notifications/deliveries",
      title: `Channels that delivered at least one notice in the last ${HEALTH_WINDOW_DAYS} days.`,
    },
  ];

  return (
    <div className="grid grid-cols-1 gap-[18px] @min-[40rem]:grid-cols-2 @min-[64rem]:grid-cols-3 @min-[80rem]:grid-cols-5">
      {cards.map((c) => {
        const Icon = c.icon;
        return (
          <Link
            key={c.key}
            href={c.link}
            scroll={false}
            title={c.title}
            data-testid={`nt-kpi-${c.key}`}
            className={cn(
              CARD,
              "group flex h-[127px] gap-[17px] px-[20px] pt-[18px] transition-shadow hover:shadow-[0_4px_14px_rgba(16,24,40,0.08)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#245b92]/40",
            )}
          >
            <span className={cn("mt-[2px] flex h-[46px] w-[46px] shrink-0 items-center justify-center rounded-[10px]", TILE[c.tone])}>
              <Icon className="h-[18px] w-[18px]" strokeWidth={1.9} aria-hidden />
            </span>
            <span className="min-w-0">
              <span className={cn("block truncate text-[13.5px] font-semibold leading-[19px]", INK)}>{c.label}</span>
              <span className={cn("mt-[7px] block text-[36px] font-bold leading-[40px] tracking-[-0.02em] tabular-nums", INK)} data-testid={`nt-kpi-${c.key}-value`}>
                {c.value === null ? "—" : c.value.toLocaleString()}
              </span>
              <span className={cn("mt-[6px] block truncate text-[12.5px] leading-[16px]", FAINT)}>{c.helper}</span>
            </span>
          </Link>
        );
      })}
    </div>
  );
}
