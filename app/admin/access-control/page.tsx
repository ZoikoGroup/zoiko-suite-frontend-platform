// Organization & Access → Roles & Access, laid out on the user's mock
// (1800×1295 at 1:1 CSS px): header, 5 KPI cards (120px), three panels (242px
// at 457/509/476fr), the register card (650px: 46px tabs over the toolbar —
// search, three filters, Filters and the pager — and ten 52px rows, beside the
// 337px role card), and the production-guardrails line.
//
// Everything is live with the reader's own session
// (components/admin/roles-access/console/data.ts) and computed in
// lib/roles-access.ts, so every figure is counted from the rows its link
// opens; a source that could not be read is named under "Partial data" and
// its figures show "—", never zero. All state is in the URL (?tab, ?q,
// filters, ?page, ?id, ?pane); changes go through dialogs to the service,
// which decides.

import type { Metadata } from "next";
import Link from "next/link";
import type { ReactNode } from "react";
import { redirect } from "next/navigation";
import { ChevronRight, CircleAlert, Download, History, ShieldCheck } from "lucide-react";
import { cn } from "@/lib/utils";
import { currentSession } from "@/lib/authz-inbox";
import {
  PAGE_SIZE,
  actionLabel,
  assignmentRows,
  href,
  isFiltered,
  kpisOf,
  matrixRows,
  pageOf,
  paneOf,
  reviewRows,
  roleRows,
  tabCounts,
  tabOf,
  type Query,
  type RoleView,
} from "@/lib/roles-access";
import { loadRolesAccess } from "@/components/admin/roles-access/console/data";
import { RolesKpis } from "@/components/admin/roles-access/console/kpis";
import { CertificationPanel, ConflictsPanel, PosturePanel } from "@/components/admin/roles-access/console/panels";
import { AssignmentTable, MatrixTable, RegisterTabs, ReviewTable, RoleTable, Toolbar, type PagerModel } from "@/components/admin/roles-access/console/register";
import { RoleDrawer } from "@/components/admin/roles-access/console/drawer";
import { DecideReview, ProposeChange, ProposeRole, StartReview, type PickPerm } from "@/components/admin/roles-access/console/actions-client";
import { CARD, INK, LINK, MUTED, OUTLINE } from "@/components/admin/delegations/console/palette";

export const metadata: Metadata = { title: "Roles & Access | Zoiko Suite" };

export default async function RolesAccessPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const current = await currentSession();
  if (!current) redirect("/login");
  const { identity } = current;
  const me = identity.principalId;

  const params = await searchParams;
  const query: Query = Object.fromEntries(Object.entries(params).map(([k, v]) => [k, Array.isArray(v) ? v[0] : v]));
  const tab = tabOf(query);
  query.tab = tab === "roles" ? undefined : tab;
  const pane = paneOf(query);

  const data = await loadRolesAccess(identity, query.id && query.id !== "none" ? query.id : undefined);
  const { model, names } = data;
  const kpis = kpisOf(model);
  const counts = tabCounts(model);

  // The rows of the current view, one page of ten.
  const roles = tab === "roles" ? roleRows(model, query, names) : [];
  const matrix = tab === "matrix" ? matrixRows(model, query, names) : [];
  const assignments = tab === "assignments" || tab === "privileged" ? assignmentRows(model, query, names, tab === "privileged") : [];
  const reviews = tab === "reviews" ? reviewRows(model, query, names) : [];
  const total = roles.length + matrix.length + assignments.length + reviews.length;
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const page = Math.min(pageOf(query), pages);
  const slice = <T,>(list: T[]) => list.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);
  const visible = { roles: slice(roles), matrix: slice(matrix), assignments: slice(assignments), reviews: slice(reviews) };

  // The role card: the role named in the URL, else the first row's role; ?id=none closes it.
  const firstRole =
    visible.roles[0]?.id ?? visible.matrix[0]?.roles[0]?.id ?? visible.assignments[0]?.roleId ?? visible.reviews[0]?.roleId ?? undefined;
  const selected: RoleView | undefined = query.id === "none" ? undefined : model.byRole.get(query.id ?? firstRole ?? "");
  const closeHref = href(query, { id: "none", pane: undefined });

  const at = (p: number) => href(query, { page: String(p) });
  const noun = tab === "roles" ? "roles" : tab === "matrix" ? "permissions" : tab === "reviews" ? "items" : "grants";
  const pager: PagerModel | null =
    total === 0
      ? null
      : { from: (page - 1) * PAGE_SIZE + 1, to: Math.min(total, page * PAGE_SIZE), total, noun, prevHref: page > 1 ? at(page - 1) : null, nextHref: page < pages ? at(page + 1) : null };

  const entityOptions = data.entities.map((e) => [e.legal_entity_id, e.trading_name || e.legal_name] as [string, string]).sort((a, b) => a[1].localeCompare(b[1]));
  const roleOptions = model.roles.map((r) => [r.id, r.name] as [string, string]).sort((a, b) => a[1].localeCompare(b[1]));
  const picker: PickPerm[] = [...model.perms.values()]
    .filter((p) => !p.protected)
    .map((p) => ({ action: p.action, label: actionLabel(p.action), risk: p.risk, description: p.description, protected: p.protected }));
  const templates = data.templates.map((t) => ({ code: t.template_code, name: t.template_name, intent: t.default_intent, count: t.latest_permitted_actions?.length ?? 0, scope: t.role_scope_type }));
  const exportHref = `/admin/access-control/export?${new URLSearchParams(
    Object.entries({ tab: query.tab, q: query.q, entity: query.entity, risk: query.risk, state: query.state, type: query.type, posture: query.posture, role: query.role }).filter(
      (e): e is [string, string] => !!e[1],
    ),
  ).toString()}`;

  // Empty states, in plain words.
  const clear = (
    <Link href={href({ tab: query.tab, id: query.id })} scroll={false} className={cn("font-medium", LINK)}>
      Clear them
    </Link>
  );
  const emptyBox = (body: ReactNode) => (
    <div className={cn("px-6 py-14 text-center text-[12.5px]", MUTED)} data-testid="ra-empty">
      {body}
    </div>
  );
  let empty: ReactNode;
  if (data.unread) empty = emptyBox("The role catalogue could not be read, so there is nothing to list. The reason is under “Partial data” above.");
  else if ((tab === "assignments" || tab === "privileged") && !data.can.assignments)
    empty = emptyBox(
      data.cause.assignments === "denied"
        ? "Role assignments are not visible to your role (they need the assignment-read permission)."
        : "Role assignments could not be read just now. The reason is under “Partial data” above.",
    );
  else if (tab === "reviews" && !data.can.reviews) empty = emptyBox("Access reviews could not be read. The reason is under “Partial data” above.");
  else if (isFiltered(query)) empty = emptyBox(<>Nothing matches this search or these filters. {clear}</>);
  else if (tab === "roles")
    empty = emptyBox(
      <>
        <p className={cn("text-[14px] font-semibold", INK)}>No roles yet</p>
        <p className="mt-1">Create the first one with “Propose new role”.</p>
      </>,
    );
  else if (tab === "matrix") empty = emptyBox("No active role grants any permission yet.");
  else if (tab === "privileged") empty = emptyBox("Nobody holds a High or Critical role.");
  else if (tab === "reviews") empty = emptyBox("No access-review item is waiting. Start a review to have people confirm who should keep their access.");
  else empty = emptyBox("Nobody holds a role yet. Roles are granted on the Authorization page.");

  const decide = (r: (typeof reviews)[number]) =>
    r.reviewer === me && r.principal !== me && (r.status === "OPEN" || r.status === "ESCALATED") ? (
      <DecideReview
        item={{ campaignId: r.campaignId, itemId: r.id, entity: r.campaign.entity }}
        label={`${names.person(r.principal)} holds ${r.role?.name ?? r.roleCode} in ${names.entity(r.entity ?? r.campaign.entity)}.`}
        correlationId={crypto.randomUUID()}
      />
    ) : null;

  const view =
    tab === "roles" ? (
      <RoleTable rows={visible.roles} names={names} query={query} selectedId={selected?.id} empty={empty} />
    ) : tab === "matrix" ? (
      <MatrixTable rows={visible.matrix} query={query} selectedId={selected?.id} empty={empty} />
    ) : tab === "reviews" ? (
      <ReviewTable rows={visible.reviews} names={names} query={query} me={me} selectedId={selected?.id} empty={empty} decide={decide} />
    ) : (
      <AssignmentTable rows={visible.assignments} names={names} query={query} selectedId={selected?.id} empty={empty} />
    );

  const change =
    selected && selected.source === "catalog" ? (
      <ProposeChange
        key={`${selected.id}:${selected.version}`}
        role={{
          id: selected.id,
          name: selected.name,
          code: selected.code,
          version: selected.version,
          active: selected.active,
          template: selected.templateCode,
          bundles: selected.bundles.filter((b) => b.active).map((b) => ({ id: b.id, code: b.code, actions: b.actions, version: b.version, template: b.template })),
        }}
        perms={picker}
        entities={entityOptions}
        defaultEntity={identity.legalEntityId || undefined}
      />
    ) : null;

  return (
    <div className="@container" data-testid="ra-page">
      {/* Breadcrumb + scope */}
      <div className="flex h-[16px] items-center justify-between gap-3">
        <p className="flex items-center gap-[6px] text-[12px]">
          <span className={MUTED}>Identity, Scope &amp; Foundation</span>
          <ChevronRight className="h-[12px] w-[12px] text-[#9aa2ad]" aria-hidden />
          <span className={cn("font-semibold", INK)}>Roles &amp; Access</span>
        </p>
        <div className="flex items-center gap-2">
          {data.problems.length > 0 && (
            <details className="relative" data-testid="ra-problems">
              <summary className="flex h-[22px] cursor-pointer list-none items-center gap-1 rounded-[5px] bg-amber-50 px-2 text-[10.5px] font-semibold text-amber-800 ring-1 ring-amber-200 hover:bg-amber-100 dark:bg-amber-500/10 dark:text-amber-200 dark:ring-amber-500/30 [&::-webkit-details-marker]:hidden">
                <CircleAlert aria-hidden className="h-3.5 w-3.5" /> Partial data
              </summary>
              <div className="absolute right-0 top-[calc(100%+6px)] z-40 w-[360px] rounded-xl border border-amber-200 bg-white p-3 text-[12px] leading-relaxed text-slate-700 shadow-xl dark:border-amber-500/30 dark:bg-slate-900 dark:text-slate-200">
                <p className="mb-1 font-semibold text-amber-800 dark:text-amber-200">Some figures could not be read:</p>
                <ul className="list-disc space-y-1 pl-4">
                  {data.problems.map((p) => (
                    <li key={p}>{p}</li>
                  ))}
                </ul>
              </div>
            </details>
          )}
          <span
            data-testid="ra-scope"
            title="Read live with your own access: the tenant's role catalogue, the grants you may read, and open access reviews."
            className="inline-flex h-[22px] items-center rounded-[5px] bg-[#e9edf2] px-[9px] text-[9.5px] font-semibold uppercase tracking-[0.06em] text-[#5b6472] dark:bg-slate-800 dark:text-slate-300"
          >
            {data.unread ? "Catalogue unavailable" : "Live · tenant role catalogue"}
          </span>
        </div>
      </div>

      {/* Title + commands */}
      <header className="mt-[14px] flex flex-wrap items-start justify-between gap-x-6 gap-y-3">
        <div className="min-w-0">
          <h1 className={cn("text-[29px] font-bold leading-[36px] tracking-[-0.02em]", INK)}>Roles &amp; Access</h1>
          <p className={cn("mt-[2px] text-[13.5px] leading-[18px]", MUTED)}>
            Govern least-privilege entitlements, scoped role assignments, privileged access and separation of duties.
          </p>
        </div>
        <div className="flex shrink-0 flex-wrap items-center gap-[10px] @min-[64rem]:mt-[9px]">
          <a href={exportHref} download className={cn("inline-flex h-[38px] items-center gap-[9px] rounded-[8px] px-[16px] text-[12.5px] font-semibold", OUTLINE)} data-testid="ra-export">
            <Download className="h-[15px] w-[15px]" aria-hidden /> Export register
          </a>
          <Link href={href({}, { tab: "reviews", id: query.id })} scroll={false} className={cn("inline-flex h-[38px] items-center gap-[9px] rounded-[8px] px-[16px] text-[12.5px] font-semibold", OUTLINE)} data-testid="ra-reviews">
            <History className="h-[15px] w-[15px]" aria-hidden /> Access reviews
            {counts.reviews ? <span className="rounded-full bg-[#fcf0da] px-[6px] text-[10px] font-bold leading-[16px] text-[#a8711c]">{counts.reviews}</span> : null}
          </Link>
          <ProposeRole perms={picker} templates={templates} entities={entityOptions} defaultEntity={identity.legalEntityId || undefined} correlationId={crypto.randomUUID()} />
        </div>
      </header>

      {/* KPI row */}
      <div className="mt-[15px]">
        <RolesKpis k={kpis} can={data.can} cause={data.cause} />
      </div>

      {/* Panels */}
      <div className="mt-[16px] grid grid-cols-1 gap-[14px] @min-[64rem]:grid-cols-2 @min-[80rem]:grid-cols-[minmax(0,457fr)_minmax(0,509fr)_minmax(0,476fr)]">
        <PosturePanel posture={model.posture} readable={data.can.assignments} cause={data.cause.assignments} query={query} />
        <ConflictsPanel conflicts={model.conflicts} readable={data.can.sod} cause={data.cause.sod} watched={model.rulesWatched} />
        <CertificationPanel c={model.certification} readable={data.can.reviews} query={query} />
      </div>

      {/* Register */}
      <section aria-label="Roles and access register" className={cn(CARD, "mt-[16px] flex flex-col overflow-hidden @min-[80rem]:min-h-[650px]")}>
        <RegisterTabs query={query} tab={tab} counts={counts} />
        <div className={cn("grid min-h-0 flex-1 grid-cols-1", selected && "@min-[80rem]:grid-cols-[minmax(0,1fr)_337px]")}>
          <div className="flex min-w-0 flex-col">
            <Toolbar
              query={query}
              tab={tab}
              entities={entityOptions}
              roles={roleOptions}
              pager={pager}
              extra={
                tab === "reviews" && data.can.reviews ? (
                  <StartReview
                    entities={entityOptions}
                    defaultEntity={identity.legalEntityId || undefined}
                    people={data.people}
                    me={me}
                    roles={model.roles.filter((r) => r.source === "catalog" && r.active).map((r) => [r.id, r.name] as [string, string]).sort((a, b) => a[1].localeCompare(b[1]))}
                    defaultRole={selected?.id}
                    correlationId={crypto.randomUUID()}
                  />
                ) : undefined
              }
            />
            {view}
          </div>
          {selected && (
            <div className="relative border-t border-[#edf0f4] @min-[80rem]:border-l @min-[80rem]:border-t-0 dark:border-slate-800">
              <div className="@min-[80rem]:absolute @min-[80rem]:inset-0">
                <RoleDrawer role={selected} model={model} names={names} query={{ ...query, id: selected.id }} pane={pane} closeHref={closeHref} change={change} />
              </div>
            </div>
          )}
        </div>
      </section>
      {query.id && query.id !== "none" && !selected && (
        <p role="status" className={cn("mt-3 text-[12px]", MUTED)}>
          That role is not in the catalogue you can see.{" "}
          <Link href={closeHref} scroll={false} className={LINK}>
            Dismiss
          </Link>
        </p>
      )}

      {/* Production guardrails */}
      <p className={cn("mt-[12px] flex items-center gap-[6px] text-[11px]", MUTED)}>
        <ShieldCheck className="h-[13px] w-[13px]" aria-hidden />
        Production guardrails: default-deny · least privilege · RBAC + ABAC · SoD enforcement · JIT elevation · recertification · immutable audit
      </p>
    </div>
  );
}
