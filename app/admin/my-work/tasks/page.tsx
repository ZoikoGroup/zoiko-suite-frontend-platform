import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight, KeyRound } from "lucide-react";
import { cn } from "@/lib/utils";
import { PageHeader } from "@/components/admin/shared";
import { ControlsFooter, RegisterCard, RegisterPager } from "@/components/admin/console";
import { SignInAgain } from "@/components/admin/authorization/kit";
import { currentSession } from "@/lib/authz-inbox";
import { explainWorkflowError } from "@/lib/api/workflow";
import { loadDetail } from "@/components/admin/workflow/console/data";
import { loadInbox } from "@/components/admin/my-work/tasks/data";
import { TaskKpis } from "@/components/admin/my-work/tasks/kpis";
import { TaskTable, TaskToolbar } from "@/components/admin/my-work/tasks/register";
import { TaskDrawer } from "@/components/admin/my-work/tasks/drawer";
import {
  BASE,
  PAGE_SIZE,
  TABS,
  businessHorizon,
  href,
  isFiltered,
  kpisOf,
  pageOf,
  rowsFor,
  tabOf,
  utcTime,
  type Query,
} from "@/lib/my-work-tasks";

export const metadata: Metadata = { title: "Tasks & Approvals | Zoiko Suite" };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function Notice({ tone = "amber", children }: { tone?: "amber" | "blue"; children: React.ReactNode }) {
  return (
    <div
      className={cn(
        "rounded-xl border px-4 py-3 text-[12.5px]",
        tone === "amber"
          ? "border-amber-200 bg-amber-50/70 text-amber-900 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200"
          : "border-blue-200 bg-blue-50/70 text-blue-900 dark:border-blue-500/30 dark:bg-blue-500/10 dark:text-blue-200",
      )}
    >
      {children}
    </div>
  );
}

export default async function TasksAndApprovalsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const query: Query = Object.fromEntries(Object.entries(params).map(([k, v]) => [k, Array.isArray(v) ? v[0] : v]));
  const tab = tabOf(query);
  query.tab = tab === "decide" ? undefined : tab;

  const current = await currentSession();
  if (!current) {
    return (
      <div className="mx-auto max-w-3xl rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
        <SignInAgain returnTo={BASE} />
      </div>
    );
  }
  const identity = current.identity;
  const me = identity.principalId;

  const inbox = await loadInbox(identity);
  const view = inbox[tab];
  const horizon = businessHorizon(inbox.now, inbox.horizonDays);

  const filtered = rowsFor(view.rows, query, tab);
  const pages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const page = Math.min(pageOf(query), pages);
  const visible = filtered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  // The mock opens with the first row in the drawer; a reader who closed it
  // (?drawer=closed) keeps it closed until they pick a row.
  const selectedId = query.id ?? (query.drawer !== "closed" ? visible[0]?.id : undefined);
  const detail = selectedId && UUID.test(selectedId) ? await loadDetail(selectedId, identity) : null;

  const kpis = kpisOf(inbox.decide.rows, inbox.requested.rows);
  const counts: Record<string, number | null> = {
    decide: inbox.decide.error ? null : inbox.decide.rows.length,
    requested: inbox.requested.error ? null : inbox.requested.rows.length,
    history: null,
  };
  const entities = [...new Map(view.rows.map((r) => [r.item.legal_entity_id, r.entity] as const)).entries()].sort((a, b) => a[1].localeCompare(b[1]));

  const drawer = detail ? (
    <TaskDrawer
      detail={detail}
      listed={view.rows.find((r) => r.id === selectedId)}
      tab={tab}
      query={query}
      dir={inbox.dir}
      names={inbox.names}
      me={me}
      now={inbox.now}
      horizon={horizon}
    />
  ) : null;

  const empty =
    tab === "decide" ? (
      <>
        <p className="text-[15px] font-semibold text-navy-950 dark:text-slate-100">Nothing requires your decision</p>
        <p className="mt-1">
          See{" "}
          <Link href="/admin/my-work/assigned-actions" className="font-medium text-blue-700 hover:underline dark:text-blue-300">
            Assigned Actions
          </Link>{" "}
          for work to carry out, or{" "}
          <Link href={href({ tab: "requested" })} scroll={false} className="font-medium text-blue-700 hover:underline dark:text-blue-300">
            Requested by me
          </Link>{" "}
          for your own requests.
        </p>
      </>
    ) : tab === "requested" ? (
      "You have not started a request yet."
    ) : (
      "You have not decided anything yet."
    );

  return (
    <div className="space-y-5">
      <PageHeader
        title="Tasks & Approvals"
        description="One authorised work inbox for decisions, tasks and deadlines."
        meta={
          <span className="rounded-full bg-blue-50 px-3 py-1 text-[12px] font-semibold text-blue-700 dark:bg-blue-500/15 dark:text-blue-300">
            workflow-svc · live data
          </span>
        }
        actions={
          <Link
            href="/admin/my-work/assigned-actions"
            className="inline-flex h-11 items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-5 text-[14px] font-semibold text-navy-950 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:hover:bg-slate-800"
          >
            Open Assigned Actions
          </Link>
        }
      />

      <TaskKpis kpis={kpis} readable={{ decide: !inbox.decide.error, requested: !inbox.requested.error }} horizonDays={inbox.horizonDays} query={query} />

      {inbox.accessWaiting !== null && inbox.accessWaiting > 0 && (
        <Notice tone="blue">
          <span className="flex flex-wrap items-center gap-2">
            <KeyRound aria-hidden className="h-4 w-4" />
            <span>
              <span className="font-semibold">
                {inbox.accessWaiting} access request{inbox.accessWaiting === 1 ? "" : "s"}
              </span>{" "}
              also wait{inbox.accessWaiting === 1 ? "s" : ""} on you. They are decided in Authorization.
            </span>
            <Link href="/admin/authorization" className="inline-flex items-center gap-1 font-semibold text-blue-700 hover:underline dark:text-blue-300">
              Open Authorization <ArrowRight aria-hidden className="h-3.5 w-3.5" />
            </Link>
          </span>
        </Notice>
      )}

      {/* Mock: the queue (≈70%) and the selected item's details (≈30%) side by
          side at xl; narrower, the details drop below the queue. */}
      <div className={cn("grid min-w-0 grid-cols-1 items-start gap-4", drawer && "xl:grid-cols-[minmax(0,1fr)_22rem]")}>
        <RegisterCard
          active={tab}
          tabs={TABS.map((t) => ({
            key: t.key,
            label: t.label,
            count: counts[t.key],
            href: href({}, { tab: t.key === "decide" ? undefined : t.key }),
          }))}
        >
          <TaskToolbar query={query} tab={tab} entities={entities} />
          {view.error ? (
            <div className="px-4 pb-6">
              <Notice>
                <span className="font-semibold">Your {tab === "decide" ? "decisions" : tab === "requested" ? "requests" : "decision history"} could not be read.</span>{" "}
                {explainWorkflowError(view.error.message)}
              </Notice>
            </div>
          ) : visible.length === 0 ? (
            <div className="px-5 py-14 text-center text-[13px] text-slate-500 dark:text-slate-400" data-testid="ta-empty">
              {isFiltered(query) ? (
                <>
                  Nothing matches these filters.{" "}
                  <Link href={href({ tab: query.tab })} scroll={false} className="font-medium text-blue-700 hover:underline dark:text-blue-300">
                    Clear filters
                  </Link>
                </>
              ) : (
                empty
              )}
            </div>
          ) : (
            <>
              <TaskTable rows={visible} tab={tab} query={query} selectedId={selectedId} names={inbox.names} now={inbox.now} />
              <RegisterPager
                page={page}
                pageSize={PAGE_SIZE}
                total={filtered.length}
                noun={filtered.length === 1 ? "item" : "items"}
                hrefFor={(p) => href(query, { page: String(p), id: undefined })}
                note={`Signed-in user scope only · as of ${utcTime(inbox.asOf)}${view.truncated ? " · latest 200" : ""}`}
              />
            </>
          )}
        </RegisterCard>
        {drawer}
      </div>

      <ControlsFooter right="workflow-svc · authorization-svc · governance-decision-log-svc">
        Required controls: you never decide your own request · nobody decides two stages · every decision is re-checked by workflow-svc and
        authorization-svc and recorded in the governance log · an approval is not execution. Role-routed stages are decided from Workflows &amp;
        Approvals; due dates skip weekends, not public holidays.
      </ControlsFooter>
    </div>
  );
}
