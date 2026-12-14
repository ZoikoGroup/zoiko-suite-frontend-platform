// "Selected role & effective permissions": the right-hand card of the register
// (337px in the mock). Sub-tabs are links (?pane=), so a pane can be shared;
// the footer holds "View matrix" and the one gold command, "Propose change".

import Link from "next/link";
import type { ReactNode } from "react";
import { ArrowRight, LayoutGrid, LockKeyhole, ShieldCheck, X } from "lucide-react";
import { cn } from "@/lib/utils";
import {
  ASSIGNMENT_STATE_HINT,
  ASSIGNMENT_STATE_LABEL,
  PANES,
  RISK_HINT,
  RISK_LABEL,
  ROLE_STATE_HINT,
  ROLE_STATE_LABEL,
  approvalModel,
  boundaryOf,
  boundaryPreview,
  href,
  roleEvents,
  roleScopeLabel,
  type AssignmentState,
  type Boundary,
  type Model,
  type Names,
  type PaneKey,
  type Query,
  type RoleView,
} from "@/lib/roles-access";
import { CHIP, INK, LINK, MUTED, OUTLINE, type Tone } from "@/components/admin/delegations/console/palette";
import { RISK_TONE, ROLE_STATE_TONE } from "./register";

const fmt = (v: string | null | undefined, time = false) =>
  v
    ? new Intl.DateTimeFormat("en-GB", { day: "2-digit", month: "short", year: "numeric", ...(time ? { hour: "2-digit", minute: "2-digit" } : {}) }).format(new Date(v))
    : "—";

const EFFECT: Record<Boundary["effect"], [string, Tone]> = { allow: ["Allow", "green"], conditional: ["Conditional", "amber"], denied: ["Denied", "red"] };
const ASSIGNMENT_TONE: Record<AssignmentState, Tone> = { active: "green", scheduled: "blue", ending: "amber", pending: "amber", refused: "slate", suspended: "red", inactive: "red" };

function Facts({ rows }: { rows: [string, ReactNode, string?][] }) {
  return (
    <dl className="divide-y divide-[#eef1f5] border-t border-[#eef1f5] dark:divide-slate-800 dark:border-slate-800">
      {rows.map(([k, v, title]) => (
        <div key={k} className="flex h-[26px] items-center justify-between gap-3" title={title}>
          <dt className={cn("shrink-0 text-[10px]", MUTED)}>{k}</dt>
          <dd className={cn("min-w-0 truncate text-right text-[10px] font-semibold", INK)}>{v}</dd>
        </div>
      ))}
    </dl>
  );
}

function Kicker({ children }: { children: ReactNode }) {
  return <p className={cn("mb-[2px] mt-[18px] text-[9px] font-semibold uppercase tracking-[0.08em]", MUTED)}>{children}</p>;
}

function BoundaryRows({ rows, risk = false }: { rows: Boundary[]; risk?: boolean }) {
  return (
    <ul className="divide-y divide-[#eef1f5] dark:divide-slate-800">
      {rows.map((b) => {
        const [label, tone] = EFFECT[b.effect];
        return (
          <li key={`${b.effect}-${b.action}`} className="flex h-[38px] items-center justify-between gap-3" title={`${b.action} — ${b.note}`}>
            <span className="min-w-0">
              <span className="block truncate text-[11px] text-[#2b3445] dark:text-slate-200">{b.label}</span>
              {risk && <span className={cn("block truncate font-mono text-[9px]", MUTED)}>{b.action}</span>}
            </span>
            <span className="flex shrink-0 items-center gap-[5px]">
              {risk && b.risk !== "standard" && b.risk !== "none" && (
                <span className={cn("inline-flex h-[20px] items-center rounded-[5px] px-[6px] text-[9.5px] font-semibold", CHIP[RISK_TONE[b.risk]])}>{RISK_LABEL[b.risk]}</span>
              )}
              <span className={cn("inline-flex h-[22px] items-center rounded-[5px] px-[8px] text-[10px] font-semibold", CHIP[tone])}>{label}</span>
            </span>
          </li>
        );
      })}
    </ul>
  );
}

export function RoleDrawer({
  role,
  model,
  names,
  query,
  pane,
  closeHref,
  change,
}: {
  role: RoleView;
  model: Model;
  names: Names;
  query: Query;
  pane: PaneKey;
  closeHref: string;
  /** The "Propose change" command (a client dialog), or null when this role cannot be changed here. */
  change: ReactNode;
}) {
  const boundary = boundaryOf(role, model);
  const scopeChips = [
    role.scope === "TENANT" ? "Tenant-scoped" : "Entity-bound",
    role.templateCode ? "Template-managed" : role.source === "platform" ? "Platform role" : "Custom role",
    `${role.actions.length} permission${role.actions.length === 1 ? "" : "s"}`,
  ];

  let body: ReactNode;
  if (pane === "overview") {
    body = (
      <>
        <Facts
          rows={[
            ["Effective scope", roleScopeLabel(role, names), role.scope === "TENANT" ? "Applies across the whole tenant." : "Applies in the legal entity each person is assigned in."],
            ["Role owner", names.person(role.createdBy), "Who defined the role."],
            ["Assigned subjects", String(role.holders), "People holding it now."],
            ["Risk classification", role.risk === "none" ? "None" : RISK_LABEL[role.risk], RISK_HINT[role.risk]],
            ["Approval model", approvalModel(role.risk), "Who must approve when someone asks for this role."],
            ["Policy version", role.templateCode ? `${role.templateCode} · v${role.templateVersion ?? "—"}` : `${role.code} · v${role.version}`],
          ]}
        />
        <Kicker>Capability boundary</Kicker>
        {boundary.length === 0 ? (
          <p className={cn("py-[10px] text-[11px]", MUTED)}>
            {role.bundlesRead === false ? (
              <Link href={href(query, { id: role.id })} scroll={false} className={LINK}>
                Load this role&apos;s permissions
              </Link>
            ) : (
              "No permission is attached, so this role grants nothing yet."
            )}
          </p>
        ) : (
          <>
            <BoundaryRows rows={boundaryPreview(boundary)} />
            {boundary.length > 4 && (
              <Link href={href(query, { pane: "permissions" })} scroll={false} className={cn("mt-[4px] inline-flex items-center gap-1 text-[10.5px] font-semibold", LINK)}>
                All {boundary.length} <ArrowRight className="h-3 w-3" aria-hidden />
              </Link>
            )}
          </>
        )}
        <div className="mt-[12px] flex flex-wrap gap-[6px]">
          {scopeChips.map((s) => (
            <span key={s} className="inline-flex h-[24px] items-center rounded-[5px] bg-[#eef4fb] px-[8px] text-[10px] font-medium text-[#2b5a8a] dark:bg-blue-500/10 dark:text-blue-300">
              {s}
            </span>
          ))}
        </div>
        <div className="mt-[12px] rounded-[8px] border border-[#f1dfb8] bg-[#fdf8ec] px-[12px] py-[9px] dark:border-amber-500/30 dark:bg-amber-500/10">
          <p className="flex items-center gap-1.5 text-[11px] font-semibold text-[#8a5f14] dark:text-amber-300">
            <LockKeyhole className="h-[12px] w-[12px]" aria-hidden /> Change-control gate enforced
          </p>
          <p className="mt-[3px] pl-[18px] text-[10px] leading-[14px] text-[#8a6a2a] dark:text-amber-200/80">
            Every change reaches the authorization service first. If it cannot be confirmed there, nothing changes here either.
          </p>
        </div>
      </>
    );
  } else if (pane === "permissions") {
    body = (
      <>
        <p className={cn("text-[10.5px] leading-[15px]", MUTED)}>
          <b className="font-semibold text-[#1c8250] dark:text-emerald-300">Allow</b> the role grants it.{" "}
          <b className="font-semibold text-[#a8711c] dark:text-amber-300">Conditional</b> granted, but a rule can take it away.{" "}
          <b className="font-semibold text-[#c23b50] dark:text-rose-300">Denied</b> refused for anyone who also holds this role (separation of duties).
        </p>
        {boundary.length ? (
          <div className="mt-[8px]">
            <BoundaryRows rows={boundary} risk />
          </div>
        ) : (
          <p className={cn("py-[12px] text-[11px]", MUTED)}>No permission is attached.</p>
        )}
        <Kicker>Permission sets</Kicker>
        {role.bundles.length === 0 ? (
          <p className={cn("text-[11px]", MUTED)}>None.</p>
        ) : (
          <ul className="divide-y divide-[#eef1f5] dark:divide-slate-800">
            {role.bundles.map((b) => (
              <li key={b.id} className="flex h-[30px] items-center justify-between gap-2 text-[10.5px]">
                <span className="truncate font-mono text-[#2b3445] dark:text-slate-200">{b.code}</span>
                <span className={cn("shrink-0", MUTED)}>
                  {b.active ? `${b.actions.length} permission${b.actions.length === 1 ? "" : "s"}` : "Removed"}
                  {b.template ? " · template" : ""}
                </span>
              </li>
            ))}
          </ul>
        )}
      </>
    );
  } else if (pane === "assignments") {
    const holders = model.assignments.filter((a) => a.roleId === role.id);
    body = (
      <>
        {holders.length === 0 ? (
          <p className={cn("py-[12px] text-[11px]", MUTED)}>Nobody holds this role.</p>
        ) : (
          <ul className="divide-y divide-[#eef1f5] dark:divide-slate-800">
            {holders.slice(0, 12).map((a) => (
              <li key={a.id} className="flex h-[40px] items-center justify-between gap-2" title={a.why || undefined}>
                <span className="min-w-0">
                  <span className={cn("block truncate text-[11px] font-semibold", INK)}>{names.person(a.principal)}</span>
                  <span className={cn("block truncate text-[9.5px]", MUTED)}>
                    {names.entity(a.entity)} · {a.to ? `until ${fmt(a.to)}` : "no end date"}
                  </span>
                </span>
                <span title={ASSIGNMENT_STATE_HINT[a.state]} className={cn("inline-flex h-[22px] shrink-0 items-center rounded-[5px] px-[8px] text-[10px] font-semibold", CHIP[ASSIGNMENT_TONE[a.state]])}>
                  {ASSIGNMENT_STATE_LABEL[a.state]}
                </span>
              </li>
            ))}
          </ul>
        )}
        <div className="mt-[10px] flex flex-col gap-[6px] text-[10.5px]">
          {holders.length > 0 && (
            <Link href={href({}, { tab: "assignments", role: role.id, id: role.id })} scroll={false} className={cn("inline-flex items-center gap-1 font-semibold", LINK)}>
              {holders.length > 12 ? `All ${holders.length} in User assignments` : "Open in User assignments"} <ArrowRight className="h-3 w-3" aria-hidden />
            </Link>
          )}
          <Link href="/admin/authorization?tab=grants" className={cn("inline-flex items-center gap-1 font-semibold", LINK)}>
            Grant or revoke on Authorization <ArrowRight className="h-3 w-3" aria-hidden />
          </Link>
        </div>
      </>
    );
  } else {
    const events = roleEvents(role, model);
    body = (
      <ol className="relative ml-[6px] border-l border-[#e3e8ef] pl-[16px] dark:border-slate-700">
        {events.map((e) => (
          <li key={e.key} className="relative pb-[13px] last:pb-0">
            <span className="absolute -left-[21px] top-[3px] h-[9px] w-[9px] rounded-full border-2 border-white bg-[#1b4b7a] dark:border-slate-900 dark:bg-blue-400" />
            <p className={cn("text-[11px] font-semibold", INK)}>{e.label}</p>
            <p className={cn("text-[9.5px]", MUTED)}>
              {fmt(e.at, true)}
              {e.actor ? ` · ${names.person(e.actor)}` : ""}
            </p>
            {e.detail && <p className="mt-[1px] text-[10px] text-[#2b3445] dark:text-slate-300">{e.detail}</p>}
          </li>
        ))}
        <li className={cn("pt-[10px] text-[9.5px] leading-[13px]", MUTED)}>
          Every change is also an event in the{" "}
          <Link href="/admin/audit-events" className={LINK}>
            audit event store
          </Link>
          .
        </li>
      </ol>
    );
  }

  return (
    <aside data-testid="ra-drawer" aria-label={`Role ${role.name}`} className="flex h-full min-h-0 flex-col">
      <div className="flex h-[40px] shrink-0 items-center justify-between border-b border-[#edf0f4] bg-[#f8f9fc] px-[13px] dark:border-slate-800 dark:bg-slate-800/40">
        <h2 className={cn("truncate text-[11.5px] font-semibold", INK)}>Selected role &amp; effective permissions</h2>
        <Link href={closeHref} scroll={false} aria-label="Close details" className="rounded p-0.5 text-[#8a93a0] hover:bg-slate-200/60 hover:text-[#3c4655] dark:hover:bg-slate-700">
          <X className="h-[14px] w-[14px]" />
        </Link>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto px-[13px] pb-[12px] scrollbar-thin">
        <div className="flex items-start gap-[11px] pt-[16px]">
          <span className="flex h-[38px] w-[38px] shrink-0 items-center justify-center rounded-[9px] bg-[#e9f2fc] text-[#2a6cb0] dark:bg-blue-500/15 dark:text-blue-300">
            <ShieldCheck className="h-[19px] w-[19px]" strokeWidth={1.8} aria-hidden />
          </span>
          <div className="min-w-0 flex-1 pt-[1px]">
            <p className={cn("truncate text-[13px] font-semibold leading-[18px]", INK)} title={role.name}>
              {role.name}
            </p>
            <p className={cn("truncate text-[9.5px] leading-[14px]", MUTED)} title={role.id}>
              {role.code} · {role.category}
            </p>
          </div>
          <span title={ROLE_STATE_HINT[role.state]} className={cn("inline-flex h-[22px] shrink-0 items-center rounded-[5px] px-[8px] text-[10px] font-semibold", CHIP[ROLE_STATE_TONE[role.state]])}>
            {ROLE_STATE_LABEL[role.state]}
          </span>
        </div>

        <nav aria-label="Details sections" className="mt-[14px] flex gap-[17px] border-b border-[#edf0f4] dark:border-slate-800">
          {PANES.map((p) => {
            const on = p.key === pane;
            return (
              <Link
                key={p.key}
                href={href(query, { pane: p.key })}
                scroll={false}
                aria-current={on ? "page" : undefined}
                data-testid={`ra-pane-${p.key}`}
                className={cn(
                  "relative -mb-px whitespace-nowrap pb-[9px] text-[10.5px]",
                  on ? "font-semibold text-[#173f6e] dark:text-white" : "text-[#8a93a0] hover:text-[#0d1f3c] dark:text-slate-400",
                )}
              >
                {p.label}
                {on && <span className="absolute inset-x-0 bottom-0 h-[2px] rounded-full bg-[#c69751]" />}
              </Link>
            );
          })}
        </nav>

        <div className={pane === "overview" ? "pt-[6px]" : "pt-[12px]"}>{body}</div>
      </div>

      <div className="flex shrink-0 gap-[8px] border-t border-[#edf0f4] px-[12px] py-[10px] dark:border-slate-800">
        <Link
          href={href({}, { tab: "matrix", role: role.id, id: role.id })}
          scroll={false}
          data-testid="ra-view-matrix"
          className={cn("inline-flex h-[33px] flex-1 items-center justify-center gap-[8px] rounded-[7px] text-[11.5px] font-semibold", OUTLINE)}
        >
          <LayoutGrid className="h-[13px] w-[13px]" aria-hidden /> View matrix
        </Link>
        {change ?? (
          <span
            className="inline-flex h-[33px] flex-1 cursor-default items-center justify-center rounded-[7px] bg-[#f1f4f8] px-2 text-center text-[10.5px] font-medium text-[#727b87] dark:bg-slate-800 dark:text-slate-400"
            title="Platform roles are defined in the authorization service and are read-only here."
          >
            Read-only role
          </span>
        )}
      </div>
    </aside>
  );
}
