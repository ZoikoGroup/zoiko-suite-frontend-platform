// The details card beside the register (307px in the mock): a title bar, the
// record's identity box with its status chip, sub-tabs (?pane=), a short list
// of plain facts, one callout that says whether anything needs doing, and two
// buttons: the registry tools page, and the one gold "Request change".

import Link from "next/link";
import type { ReactNode } from "react";
import { ArrowUpRight, Building, CircleCheck, Clock3, FolderKanban, Info, ShieldCheck, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { person } from "@/lib/directory";
import { isBillableClassification } from "@/lib/api/tenants";
import type { ApprovalRequest } from "@/lib/api/tenants-org";
import { PANES, commandLabel, conflictLabel, href, modeLabel, titleCase, type Input, type Kind, type Model, type Query, type Tone } from "@/lib/tenants-console";
import { CHIP, INK, LINK, MUTED, OUTLINE } from "@/components/admin/delegations/console/palette";
import { DecideApproval, EntityChange, TenantChange, WorkspaceChange } from "./actions-client";

const fmt = (v: string | null | undefined) => (v ? new Intl.DateTimeFormat("en-GB", { day: "2-digit", month: "short", year: "numeric" }).format(new Date(v)) : "—");

function Facts({ rows }: { rows: [string, ReactNode][] }) {
  return (
    <dl className="divide-y divide-[#eef1f5] dark:divide-slate-800">
      {rows.map(([k, v]) => (
        <div key={k} className="flex h-[28px] items-center justify-between gap-3">
          <dt className={cn("shrink-0 text-[10.5px]", MUTED)}>{k}</dt>
          <dd className={cn("min-w-0 truncate text-right text-[10.5px] font-semibold", INK)}>{v}</dd>
        </div>
      ))}
    </dl>
  );
}

function Callout({ ok, title, body }: { ok: boolean; title: string; body: ReactNode }) {
  return (
    <div
      data-testid="te-callout"
      className={cn(
        "mt-[14px] rounded-[8px] border px-[12px] py-[10px]",
        ok ? "border-[#cfe7d9] bg-[#ecf7ef] dark:border-emerald-500/30 dark:bg-emerald-500/10" : "border-[#f1dfb8] bg-[#fdf6e7] dark:border-amber-500/30 dark:bg-amber-500/10",
      )}
    >
      <p className={cn("flex items-center gap-[7px] text-[11px] font-semibold", ok ? "text-[#1f7a4c] dark:text-emerald-300" : "text-[#9a6a17] dark:text-amber-300")}>
        {ok ? <CircleCheck className="h-[14px] w-[14px] shrink-0" aria-hidden /> : <Info className="h-[14px] w-[14px] shrink-0" aria-hidden />}
        {title}
      </p>
      <div className={cn("mt-[3px] pl-[21px] text-[9.5px] leading-[13px]", ok ? "text-[#3d7a5a] dark:text-emerald-200/80" : "text-[#8a6a2a] dark:text-amber-200/80")}>{body}</div>
    </div>
  );
}

function ListRows({ rows, empty }: { rows: { key: string; title: ReactNode; sub?: ReactNode; right?: ReactNode; to?: string }[]; empty: string }) {
  if (!rows.length) return <p className={cn("rounded-[8px] bg-[#f6f8fb] px-3 py-3 text-[11px] dark:bg-slate-800/60", MUTED)}>{empty}</p>;
  return (
    <ul className="divide-y divide-[#eef1f5] dark:divide-slate-800">
      {rows.map((r) => {
        const body = (
          <>
            <span className="min-w-0 flex-1">
              <span className={cn("block truncate text-[11px] font-semibold", r.to ? "text-[#1b4b7a] dark:text-blue-300" : INK)}>{r.title}</span>
              {r.sub && <span className={cn("block truncate text-[9.5px]", MUTED)}>{r.sub}</span>}
            </span>
            {r.right}
          </>
        );
        return (
          <li key={r.key}>
            {r.to ? (
              <Link href={r.to} scroll={false} className="flex min-h-[38px] items-center gap-2 py-[5px] hover:bg-[#f8fafc] dark:hover:bg-slate-800/40">
                {body}
              </Link>
            ) : (
              <div className="flex min-h-[38px] items-center gap-2 py-[5px]">{body}</div>
            )}
          </li>
        );
      })}
    </ul>
  );
}

function StatusChip({ tone, label, title }: { tone: Tone; label: string; title?: string }) {
  return (
    <span title={title} className={cn("inline-flex h-[21px] shrink-0 items-center rounded-[5px] px-[9px] text-[10px] font-semibold", CHIP[tone])}>
      {label}
    </span>
  );
}

/** The tenant mark of the mock: a navy frame holding four navy/gold squares, on a white 36px tile. */
function TenantMark() {
  return (
    <span className="flex h-[37px] w-[37px] shrink-0 items-center justify-center rounded-[8px] border border-[#e6e9ef] bg-white dark:border-slate-700 dark:bg-slate-900" aria-hidden>
      <span className="grid h-[25px] w-[25px] grid-cols-2 gap-[2px] rounded-[4px] border-2 border-[#173f6e] p-[3px] dark:border-blue-300">
        <span className="rounded-[1px] bg-[#173f6e] dark:bg-blue-300" />
        <span className="rounded-[1px] bg-[#c69751]" />
        <span className="rounded-[1px] bg-[#c69751]" />
        <span className="rounded-[1px] bg-[#173f6e] dark:bg-blue-300" />
      </span>
    </span>
  );
}

function IconTile({ children }: { children: ReactNode }) {
  return (
    <span className="flex h-[37px] w-[37px] shrink-0 items-center justify-center rounded-[8px] border border-[#e6e9ef] bg-white text-[#1b4b7a] dark:border-slate-700 dark:bg-slate-900 dark:text-blue-300" aria-hidden>
      {children}
    </span>
  );
}

function Pending({ list, me, model }: { list: ApprovalRequest[]; me: string; model: Model }) {
  if (!list.length) return null;
  return (
    <div className="mt-[12px] space-y-[8px]" data-testid="te-pending">
      {list.map((a) => (
        <div key={a.approval_request_id} className="rounded-[8px] border border-[#f1dfb8] bg-[#fdf6e7] px-[11px] py-[9px] dark:border-amber-500/30 dark:bg-amber-500/10">
          <p className="flex items-center gap-[6px] text-[11px] font-semibold text-[#9a6a17] dark:text-amber-300">
            <Clock3 className="h-[13px] w-[13px]" aria-hidden /> {commandLabel(a.command_name)} is waiting for approval
          </p>
          <p className="mt-[2px] pl-[19px] text-[9.5px] leading-[13px] text-[#8a6a2a] dark:text-amber-200/80">
            Asked by {person(a.requested_by_principal_id).name} on {fmt(a.requested_at)} · expires {fmt(a.expires_at)}
          </p>
          <div className="mt-[7px] pl-[19px]">
            {a.requested_by_principal_id === me ? (
              <p className="text-[9.5px] text-[#8a6a2a] dark:text-amber-200/80">You asked for this, so someone else must decide it.</p>
            ) : (
              <DecideApproval a={{ id: a.approval_request_id, fingerprint: a.payload_fingerprint, label: commandLabel(a.command_name), key: `${a.approval_request_id}:${model.events.length}` }} />
            )}
          </div>
        </div>
      ))}
    </div>
  );
}

export function DetailCard({
  kind,
  id,
  model,
  input,
  query,
  pane,
  me,
  closeHref,
  keys,
}: {
  kind: Kind;
  id: string;
  model: Model;
  input: Input;
  query: Query;
  pane: string;
  me: string;
  closeHref: string;
  keys: { change: string };
}) {
  const open = (key: string, tab: "tenants" | "entities") => href({ rows: query.rows }, { tab, id: key });
  let title = "";
  let icon: ReactNode = null;
  let name = "";
  let sub = "";
  let chip: ReactNode = null;
  let body: ReactNode = null;
  let change: ReactNode = null;
  let pending: ApprovalRequest[] = [];
  let tools = "/admin/tenants/registry";

  if (kind === "tenant" && model.tenant && input.tenant) {
    const t = input.tenant;
    const row = model.tenant;
    title = "Tenant details";
    icon = <TenantMark />;
    name = row.name;
    sub = `${row.ref} · Your tenant`;
    chip = <StatusChip tone={row.status.tone} label={row.status.label} title={row.status.hint} />;
    pending = model.pendingApprovals.filter((a) => a.subject_id === t.tenant_id);
    const policy = input.policies.get(t.default_data_residency_policy_id);
    const hosts = (input.hosts ?? []).filter((h) => h.active_flag);
    const missing = [!model.homeRegion && "no hosting region is set", input.hosts && hosts.length === 0 && "no hostname is bound"].filter(Boolean) as string[];
    if (pane === "entities") {
      body = (
        <ListRows
          empty="No legal entity yet."
          rows={model.entities.map((e) => ({
            key: e.key,
            title: e.name,
            sub: `${e.ref} · ${e.type}${e.jurisdiction ? ` · ${e.jurisdiction.code}` : ""}`,
            right: <StatusChip tone={e.status.tone} label={e.status.label} />,
            to: open(e.key, "entities"),
          }))}
        />
      );
    } else if (pane === "access") {
      body = (
        <>
          <Facts
            rows={[
              ["Who can see it", "Only this tenant's people"],
              ["Role scope", "Tenant-specific roles"],
              ["Cross-tenant access", "Never (row-level security)"],
              ["Data residency rule", policy ? modeLabel(policy.mode) : "—"],
              ["If a request breaks it", policy ? conflictLabel(policy.conflict) : "—"],
            ]}
          />
          <p className={cn("mb-[6px] mt-[14px] text-[9.5px] font-semibold uppercase tracking-[0.06em]", MUTED)}>Hostnames bound to this tenant</p>
          <ListRows
            empty={input.hosts ? "No hostname is bound yet. Requests are matched to the tenant by sign-in only." : "Hostnames could not be read."}
            rows={hosts.map((h) => ({ key: h.host_binding_id, title: h.hostname, sub: `Added ${fmt(h.created_at)}`, right: h.is_primary ? <StatusChip tone="blue" label="Primary" /> : undefined }))}
          />
        </>
      );
    } else if (pane === "history") {
      const events = [...(input.lifecycle ?? [])].sort((a, b) => Date.parse(b.occurred_at) - Date.parse(a.occurred_at));
      body = events.length ? (
        <ol className="relative ml-[6px] border-l border-[#e3e8ef] pl-[16px] dark:border-slate-700">
          {events.map((e) => (
            <li key={e.lifecycle_event_id} className="relative pb-[12px] last:pb-0">
              <span className="absolute -left-[21px] top-[3px] h-[9px] w-[9px] rounded-full border-2 border-white bg-[#1b4b7a] dark:border-slate-900 dark:bg-blue-400" />
              <p className={cn("text-[11px] font-semibold", INK)}>{commandLabel(e.command_name)}</p>
              <p className={cn("text-[9.5px]", MUTED)}>
                {fmt(e.occurred_at)} · {person(e.actor_principal_id).name}
                {e.approved_by_principal_id ? ` · approved by ${person(e.approved_by_principal_id).name}` : ""}
              </p>
              {e.reason && <p className="mt-[2px] text-[10px] text-[#2b3445] dark:text-slate-300">{e.reason}</p>}
            </li>
          ))}
        </ol>
      ) : (
        <ListRows rows={[]} empty={input.lifecycle ? "No lifecycle changes recorded yet." : "The lifecycle history could not be read."} />
      );
    } else {
      body = (
        <>
          <Facts
            rows={[
              ["Primary region", model.homeRegion?.name ?? "Not set"],
              ["Legal entities linked", String(model.entities.length)],
              ["Active users", input.people ? `${input.people.count}${input.people.more ? "+" : ""}` : "—"],
              ["Workspaces", String(model.tenants.length - 1)],
              ["Role scope", "Tenant-specific roles"],
              ["Data residency rule", policy ? `${modeLabel(policy.mode)}` : "—"],
              ["Last changed", fmt(t.updated_at)],
            ]}
          />
          <Callout
            ok={missing.length === 0}
            title={missing.length === 0 ? "Boundary configuration in scope" : "Boundary not complete"}
            body={
              missing.length === 0
                ? "Verify against deployed enforcement before production approval."
                : `This tenant has ${missing.join(" and ")}. Set it in the registry tools.`
            }
          />
        </>
      );
    }
    change = <TenantChange t={{ id: t.tenant_id, state: t.lifecycle_state, version: t.record_version ?? 0, locale: t.primary_locale, timezone: t.primary_timezone, key: keys.change }} />;
  } else if (kind === "workspace") {
    const w = input.workspaces.find((x) => x.workspace_id === id);
    const row = model.tenants.find((r) => r.kind === "workspace" && r.id === id);
    if (w && row) {
      title = "Workspace details";
      icon = (
        <IconTile>
          <FolderKanban className="h-[16px] w-[16px]" />
        </IconTile>
      );
      name = w.name;
      sub = `${row.ref} · ${row.env}`;
      chip = <StatusChip tone={row.status.tone} label={row.status.label} title={row.status.hint} />;
      const billable = isBillableClassification(w.billing_classification);
      const entity = w.legal_entity_id ? model.byEntity.get(w.legal_entity_id) : undefined;
      body = (
        <>
          <Facts
            rows={[
              ["Environment", row.env],
              ["Can be charged", billable ? "Yes" : "Never"],
              [
                "Legal entity",
                entity ? (
                  <Link key="e" href={open(entity.key, "entities")} scroll={false} className={LINK}>
                    {entity.name}
                  </Link>
                ) : (
                  "Whole tenant"
                ),
              ],
              ["Business unit", w.business_unit || "—"],
              ["Data region", row.region?.name ?? "Not set"],
              ["Created", fmt(w.created_at)],
              ["Last changed", fmt(w.updated_at)],
            ]}
          />
          <Callout
            ok={!billable}
            title={billable ? "Live charges possible" : "Never charged"}
            body={billable ? "This is a commercial workspace, so usage here can be billed." : "Sandbox, demo, pilot, internal and QA workspaces can never produce a charge."}
          />
        </>
      );
      change = <WorkspaceChange w={{ id: w.workspace_id, name: w.name, env: w.billing_classification, businessUnit: w.business_unit ?? "", version: w.record_version ?? 0, key: keys.change }} />;
    }
  } else if (kind === "entity") {
    const e = model.byEntity.get(id);
    if (e) {
      title = "Entity details";
      icon = (
        <IconTile>
          <Building className="h-[16px] w-[16px]" />
        </IconTile>
      );
      name = e.name;
      sub = `${e.ref} · ${e.type}`;
      chip = <StatusChip tone={e.status.tone} label={e.status.label} title={e.status.hint} />;
      pending = model.pendingApprovals.filter((a) => a.subject_id === e.id);
      tools = "/admin/tenants/registry#entities";
      if (pane === "jurisdictions") {
        const list = input.assignments?.get(e.id);
        body = (
          <ListRows
            empty={list ? "Only its primary jurisdiction is recorded." : "Its jurisdiction assignments were not read."}
            rows={(list ?? []).map((a) => {
              const j = input.jurisdictions.get(a.jurisdiction_id);
              const ended = !!a.effective_to && Date.parse(a.effective_to) <= input.now;
              return {
                key: a.assignment_id,
                title: j ? `${j.code} · ${j.name}` : `${a.jurisdiction_id.slice(0, 8)}…`,
                sub: `${titleCase(a.assignment_type)} · from ${fmt(a.effective_from)}${a.effective_to ? ` to ${fmt(a.effective_to)}` : ""}`,
                right: <StatusChip tone={ended ? "slate" : "green"} label={ended ? "Ended" : "In force"} />,
              };
            })}
          />
        );
      } else if (pane === "hierarchy") {
        const children = model.links.filter((l) => l.parent === e.id).map((l) => ({ link: l, row: model.byEntity.get(l.child) }));
        const parents = model.links.filter((l) => l.child === e.id).map((l) => ({ link: l, row: model.byEntity.get(l.parent) }));
        body = (
          <>
            <p className={cn("mb-[6px] text-[9.5px] font-semibold uppercase tracking-[0.06em]", MUTED)}>Parent</p>
            <ListRows
              empty="No parent recorded: it sits directly under the tenant."
              rows={parents.filter((p) => p.row).map((p) => ({ key: p.row!.key, title: p.row!.name, sub: titleCase(p.link.type), to: open(p.row!.key, "entities") }))}
            />
            <p className={cn("mb-[6px] mt-[14px] text-[9.5px] font-semibold uppercase tracking-[0.06em]", MUTED)}>Subsidiaries</p>
            <ListRows
              empty="No subsidiaries recorded."
              rows={children.filter((c) => c.row).map((c) => ({ key: c.row!.key, title: c.row!.name, sub: `${titleCase(c.link.type)} · ${c.row!.type}`, to: open(c.row!.key, "entities") }))}
            />
          </>
        );
      } else {
        body = (
          <>
            <Facts
              rows={[
                ["Registered in", e.jurisdiction ? `${e.jurisdiction.name} (${e.jurisdiction.code})` : "—"],
                ["Data region", e.region?.name ?? "Not set"],
                [
                  "Parent entity",
                  e.parent ? (
                    <Link key="p" href={open(e.parent.key, "entities")} scroll={false} className={LINK}>
                      {e.parent.name}
                    </Link>
                  ) : (
                    "None (top level)"
                  ),
                ],
                ["Company number", e.entity.registration_number || "—"],
                ["Currency", e.entity.default_currency_code],
                ["Incorporated", fmt(e.entity.incorporation_date)],
                ["Last changed", fmt(e.entity.updated_at)],
              ]}
            />
            <Callout
              ok={e.review.length === 0}
              title={e.review.length === 0 ? "Registry record complete" : "Review due"}
              body={e.review.length === 0 ? "Registered jurisdiction, data region and status are all recorded. Changes keep their history." : e.review.join(" ")}
            />
          </>
        );
      }
      change =
        e.entity.entity_status === "DISSOLVED" ? null : (
          <EntityChange e={{ id: e.id, status: e.entity.entity_status, version: e.entity.record_version ?? 0, tradingName: e.entity.trading_name ?? "", key: keys.change }} />
        );
    }
  } else if (kind === "policy") {
    const b = model.boundaries.find((x) => x.id === id);
    if (b) {
      title = "Boundary details";
      icon = (
        <IconTile>
          <ShieldCheck className="h-[16px] w-[16px]" />
        </IconTile>
      );
      name = b.name;
      sub = `${b.ref}${b.isDefault ? " · Tenant default" : ""}`;
      chip = <StatusChip tone={b.status.tone} label={b.status.label} title={b.status.hint} />;
      tools = "/admin/tenants/registry#residency";
      body =
        pane === "entities" ? (
          <ListRows
            empty="No entity uses this policy."
            rows={b.entities.map((e) => ({ key: e.key, title: e.name, sub: `${e.ref} · ${e.type}`, right: <StatusChip tone={e.status.tone} label={e.status.label} />, to: open(e.key, "entities") }))}
          />
        ) : (
          <>
            <Facts
              rows={[
                ["Data rule", b.mode],
                ["Region", b.region?.name ?? "Not set"],
                ["If a request breaks it", b.conflict],
                ["Entities using it", String(b.entities.length)],
                ["Tenant default", b.isDefault ? "Yes" : "No"],
              ]}
            />
            <Callout
              ok={b.status.key === "active"}
              title={b.status.key === "active" ? "Boundary enforced" : b.status.key === "review" ? "No region pinned" : "Not enforced"}
              body={
                b.status.key === "active"
                  ? `Data under this policy stays in ${b.region?.name}.`
                  : b.status.key === "review"
                    ? "Nothing pins where this data lives until a region is set on the policy."
                    : "This policy is inactive."
              }
            />
          </>
        );
    }
  }

  if (!title) return null;
  const panes = PANES[kind];
  return (
    <aside data-testid="te-drawer" aria-label={title} className="flex h-full min-h-0 flex-col bg-[#f8f9fd] dark:bg-slate-900/60">
      <div className="flex h-[43px] shrink-0 items-center justify-between border-b border-[#eceef3] px-[17px] dark:border-slate-800">
        <h2 className={cn("truncate text-[13px] font-semibold", INK)}>{title}</h2>
        <Link href={closeHref} scroll={false} aria-label="Close details" className="rounded p-0.5 text-[#8a93a0] hover:bg-slate-200/60 hover:text-[#3c4655] dark:hover:bg-slate-700">
          <X className="h-[14px] w-[14px]" />
        </Link>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto px-[16px] pb-[12px] scrollbar-thin">
        <div className="flex items-center gap-[13px] pt-[15px]">
          {icon}
          <div className="min-w-0 flex-1">
            <p className={cn("truncate text-[13px] font-bold leading-[17px]", INK)} title={name}>
              {name}
            </p>
            <p className={cn("mt-[3px] truncate text-[10px] leading-[13px]", MUTED)}>{sub}</p>
          </div>
          {chip}
        </div>

        <Pending list={pending} me={me} model={model} />
        {panes.length > 1 && (
          <nav aria-label="Details sections" className="mt-[13px] flex gap-[17px] border-b border-[#e6e9ef] dark:border-slate-800">
            {panes.map((p) => {
              const on = p.key === pane;
              return (
                <Link
                  key={p.key}
                  href={href(query, { pane: p.key })}
                  scroll={false}
                  aria-current={on ? "page" : undefined}
                  className={cn("relative -mb-px whitespace-nowrap pb-[13px] pt-[5px] text-[11px] leading-[14px]", on ? "font-semibold text-[#0d1f3c] dark:text-white" : "text-[#727b87] hover:text-[#0d1f3c] dark:text-slate-400")}
                >
                  {p.label}
                  {on && <span className="absolute inset-x-0 bottom-0 h-[2px] rounded-full bg-[#c69751]" />}
                </Link>
              );
            })}
          </nav>
        )}

        <div>{body}</div>
      </div>

      <div className="flex shrink-0 gap-[8px] border-t border-[#e6e9ef] px-[14px] py-[12px] dark:border-slate-800">
        <Link href={tools} className={cn("inline-flex h-[35px] flex-1 items-center justify-center gap-[6px] rounded-[7px] text-[11.5px] font-semibold", OUTLINE)} data-testid="te-view-details">
          View details <ArrowUpRight className="h-[12px] w-[12px]" aria-hidden />
        </Link>
        {change ?? (
          <Link href={href({ rows: query.rows }, { tab: "entities", region: kind === "policy" ? (model.boundaries.find((x) => x.id === id)?.region?.code ?? "none") : undefined })} scroll={false} className={cn("inline-flex h-[35px] flex-1 items-center justify-center gap-[6px] rounded-[7px] text-[11.5px] font-semibold", OUTLINE)}>
            Show entities
          </Link>
        )}
      </div>
    </aside>
  );
}
