// The five KPI cards of the mock (each 120px tall). Every card links to the
// rows it counts; a figure whose source could not be read shows "—".

import Link from "next/link";
import { CalendarDays, CircleCheck, LockKeyhole, ShieldCheck, TriangleAlert, type LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import { SOON_DAYS, href, unreadWords, type Causes, type Kpis, type Unread } from "@/lib/roles-access";
import { CARD, INK, MUTED, TILE, WORD } from "@/components/admin/delegations/console/palette";

type Card = {
  key: string;
  label: string;
  value: number | null;
  word: string;
  helper: string;
  tone: keyof typeof TILE;
  /** The status word's colour, when it differs from the tile's (a clear alert reads green). */
  wordTone?: keyof typeof WORD;
  icon: LucideIcon;
  link: string;
  title: string;
  /** Why value is null: the reader's role was refused, or the source did not answer. */
  cause?: Unread | null;
};

const RESET = { q: undefined, entity: undefined, risk: undefined, state: undefined, type: undefined, posture: undefined, role: undefined, page: undefined, id: undefined, pane: undefined };

export function RolesKpis({ k, can, cause }: { k: Kpis; can: { roles: boolean; assignments: boolean; sod: boolean; reviews: boolean }; cause: Causes }) {
  const cards: Card[] = [
    {
      key: "roles",
      label: "Active roles",
      value: can.roles ? k.activeRoles : null,
      cause: cause.roles,
      word: "Scoped roles",
      helper: k.retiredRoles ? `${k.retiredRoles} retired` : "tenant- and entity-bound",
      tone: "blue",
      icon: ShieldCheck,
      link: href({}, { ...RESET, tab: undefined, state: undefined }),
      title: "Roles that can grant access today. Retired roles grant nothing and are counted apart.",
    },
    {
      key: "privileged",
      label: "Privileged assignments",
      value: can.assignments ? k.privileged : null,
      cause: cause.assignments,
      word: "Elevated access",
      helper: k.pendingPrivileged ? `${k.pendingPrivileged} awaiting approval` : "subject to monitoring",
      tone: "amber",
      icon: LockKeyhole,
      link: href({}, { ...RESET, tab: "privileged" }),
      title: "Live grants of a High or Critical role: the access an attacker or a mistake would hurt most with.",
    },
    {
      key: "sod",
      label: "Segregation-of-duties alerts",
      value: can.sod ? k.sodAlerts : null,
      cause: cause.sod,
      word: k.sodAlerts ? "Investigate" : "Clear",
      wordTone: k.sodAlerts ? "red" : "green",
      helper: k.sodAlerts ? `${k.sodPeople} ${k.sodPeople === 1 ? "person holds" : "people hold"} both halves` : "conflicting capability pairs",
      tone: "red",
      icon: TriangleAlert,
      link: "/admin/authorization?tab=sod",
      title: "Duty pairs (e.g. create payment + release payment) that somebody holds both halves of, with no approved exception. Opens the conflict register.",
    },
    {
      key: "reviews",
      label: "Access reviews due",
      value: can.reviews ? k.reviewsDue : null,
      cause: cause.reviews,
      word: k.reviewsOverdue ? `${k.reviewsOverdue} overdue` : `Next ${SOON_DAYS} days`,
      helper: "certification actions",
      tone: "amber",
      icon: CalendarDays,
      link: href({}, { ...RESET, tab: "reviews", state: "due" }),
      title: `Undecided access-review items whose campaign is due within ${SOON_DAYS} days, or already overdue.`,
    },
    {
      key: "assignments",
      label: "Active assignments",
      value: can.assignments ? k.liveAssignments : null,
      cause: cause.assignments,
      word: "Policy-controlled",
      helper: can.assignments ? `${k.people.toLocaleString()} ${k.people === 1 ? "person" : "people"}` : "with decision evidence",
      tone: "green",
      icon: CircleCheck,
      link: href({}, { ...RESET, tab: "assignments" }),
      title: "Grants in force now: approved, started, not suspended and not ended.",
    },
  ];

  return (
    <div className="grid grid-cols-1 gap-[13px] @min-[40rem]:grid-cols-2 @min-[64rem]:grid-cols-3 @min-[80rem]:grid-cols-5">
      {cards.map((c) => {
        const Icon = c.icon;
        return (
          <Link
            key={c.key}
            href={c.link}
            scroll={false}
            title={c.title}
            data-testid={`ra-kpi-${c.key}`}
            className={cn(
              CARD,
              "group block h-[120px] px-[15px] pt-[15px] transition-shadow hover:shadow-[0_4px_14px_rgba(16,24,40,0.08)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1b4b7a]/40",
            )}
          >
            <div className="flex items-center gap-[10px]">
              <span className={cn("flex h-[32px] w-[32px] shrink-0 items-center justify-center rounded-[8px]", TILE[c.tone])}>
                <Icon className="h-[18px] w-[18px]" strokeWidth={1.8} aria-hidden />
              </span>
              <span className="truncate text-[12px] font-semibold text-[#3c4655] dark:text-slate-300">{c.label}</span>
            </div>
            <p className={cn("mt-[11px] text-[29px] font-bold leading-[32px] tracking-[-0.02em] tabular-nums", INK)}>
              {c.value === null ? "—" : c.value.toLocaleString()}
            </p>
            <p className="mt-[7px] truncate text-[11px] leading-[14px]">
              <span className={cn("font-semibold", WORD[c.wordTone ?? c.tone])}>{c.value === null ? unreadWords(c.cause ?? null).word : c.word}</span>
              <span className={cn("ml-[7px]", MUTED)}>{c.value === null ? unreadWords(c.cause ?? null).helper : c.helper}</span>
            </p>
          </Link>
        );
      })}
    </div>
  );
}
