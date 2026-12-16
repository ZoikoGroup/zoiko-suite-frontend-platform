"use client";

import { useDeferredValue, useEffect, useMemo, useRef, useState, useTransition } from "react";
import { Search, X } from "lucide-react";
import { Badge } from "@/components/ui";
import {
  ACTION_STATE_LABEL,
  ACTION_STATE_MARK,
  CATEGORY_LABEL,
  countByCategory,
  filterRegister,
  type ActionCategory,
  type ActionState,
  type RegisterRow,
} from "@/lib/hr-console";
import { formatDate } from "@/lib/format";
import { HrActionControls } from "@/components/admin/hr/HrActionControls";
import { syncRegisterAction } from "@/app/admin/hr/workforce-actions";
import type { WorkforceHandoff } from "@/lib/api/workforce";
import { CHECK_MARK, CHECK_TONE } from "@/components/admin/hr/checklist-style";
import { HrLeavePreview } from "@/components/admin/hr/HrLeavePreview";
import { canPreviewLeave } from "@/lib/hr-leave-preview";
import { handoffChecklistItem } from "@/lib/hr-handoff";

const PAGE_SIZE = 8;

const STATE_TONE: Record<
  ActionState,
  "info" | "warning" | "danger" | "success" | "neutral"
> = {
  OPEN: "neutral",
  IN_PROGRESS: "info",
  WAITING_REVIEW: "warning",
  BLOCKED: "danger",
  COMPLETED: "success",
  CANCELLED: "neutral",
};

const CATEGORY_TABS: { key: ActionCategory | "all"; label: string }[] = [
  { key: "all", label: "All actions" },
  { key: "onboarding", label: CATEGORY_LABEL.onboarding },
  { key: "leave", label: CATEGORY_LABEL.leave },
  { key: "eligibility", label: CATEGORY_LABEL.eligibility },
  { key: "case", label: "HR cases" },
];

/** Status text and mark together, never colour alone (F12, AT-18). */
export function StateBadge({ state }: { state: ActionState }) {
  return (
    <Badge tone={STATE_TONE[state]}>
      <span aria-hidden="true" className="mr-1">
        {ACTION_STATE_MARK[state]}
      </span>
      {ACTION_STATE_LABEL[state]}
    </Badge>
  );
}

/** Spec regions F and G: the workforce action register and its detail drawer. */
export function HrActionRegister({
  rows,
  onOpenWork,
  incomplete = false,
  registerReadable = true,
  principalId = "",
  timeZone = "UTC",
}: {
  rows: RegisterRow[];
  /** False when workforce-console-svc could not be read: states are then only derived. */
  registerReadable?: boolean;
  principalId?: string;
  timeZone?: string;
  /** True when an owning service could not be read, so the list may be partial. */
  incomplete?: boolean;
  onOpenWork: (tab: RegisterRow["workTab"]) => void;
}) {
  const [category, setCategory] = useState<ActionCategory | "all">("all");
  const [entityId, setEntityId] = useState("all");
  const [state, setState] = useState<ActionState | "all">("all");
  const [owner, setOwner] = useState("all");
  const [q, setQ] = useState("");
  const [page, setPage] = useState(1);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  // What the service holds for each handoff the drawer has read.
  const [handoffs, setHandoffs] = useState<
    Record<string, WorkforceHandoff | null>
  >({});
  const [syncing, startSync] = useTransition();
  const [syncNotice, setSyncNotice] = useState<{
    ok: boolean;
    message: string;
  } | null>(null);
  const unregistered = rows.filter((r) => !r.registered).length;
  const lastRow = useRef<HTMLElement | null>(null);
  const closeBtn = useRef<HTMLButtonElement>(null);

  const entities = useMemo(
    () => [...new Set(rows.map((r) => r.entityId))],
    [rows],
  );
  const owners = useMemo(
    () => [...new Set(rows.map((r) => r.owner))].sort(),
    [rows],
  );
  const counts = countByCategory(rows);
  // Filter on a deferred copy: the box updates on every key, the list
  // re-filters when React has time, so typing never stutters on a long list.
  const deferredQ = useDeferredValue(q);
  const filtered = filterRegister(rows, {
    category,
    entityId,
    state,
    owner,
    q: deferredQ,
  });
  const pageCount = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const current = Math.min(page, pageCount);
  const pageRows = filtered.slice(
    (current - 1) * PAGE_SIZE,
    current * PAGE_SIZE,
  );
  const selected = rows.find((r) => r.id === selectedId) ?? null;

  // F12 / AT-19: move focus into the drawer on open and back to the row on close.
  useEffect(() => {
    if (selected) closeBtn.current?.focus();
  }, [selected]);
  const close = () => {
    setSelectedId(null);
    lastRow.current?.focus();
  };
  const reset =
    <T,>(set: (v: T) => void) =>
    (v: T) => {
      set(v);
      setPage(1);
    };

  const select =
    "rounded-lg border border-slate-200 bg-transparent px-3 py-2 text-sm dark:border-slate-700";

  return (
    <div>
      <div
        role="tablist"
        aria-label="Action category"
        className="flex flex-wrap gap-5 border-b border-slate-200 px-5 pt-3 dark:border-slate-800"
      >
        {CATEGORY_TABS.map((t) => (
          <button
            key={t.key}
            type="button"
            role="tab"
            aria-selected={category === t.key}
            onClick={() => reset(setCategory)(t.key)}
            className={`border-b-2 px-1 pb-2 text-sm font-semibold ${
              category === t.key
                ? "border-navy-600 text-navy-900 dark:text-white"
                : "border-transparent text-slate-500"
            }`}
          >
            {t.label}{" "}
            <span className="ml-1 text-xs text-slate-400">{counts[t.key]}</span>
          </button>
        ))}
      </div>

      {incomplete && (
        <p
          role="alert"
          className="mx-5 mt-3 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800"
        >
          One or more owning services could not be read. This list may be
          incomplete and is not a current total.
        </p>
      )}
      {!registerReadable && (
        <p
          role="alert"
          className="mx-5 mt-3 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800"
        >
          The action register could not be read. Statuses below are derived from
          the source records and cannot be changed from here until it is back.
        </p>
      )}
      {registerReadable && unregistered > 0 && (
        <div className="mx-5 mt-3 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 px-3 py-2 text-sm dark:border-slate-700">
          <span>
            {unregistered} open item{unregistered === 1 ? " is" : "s are"} not
            in the register yet, so decisions, evidence and receipts cannot be
            recorded for {unregistered === 1 ? "it" : "them"}.
          </span>
          <button
            type="button"
            disabled={syncing}
            onClick={() =>
              startSync(async () =>
                setSyncNotice(await syncRegisterAction(timeZone)),
              )
            }
            className="rounded-md bg-navy-700 px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-50"
          >
            {syncing ? "Registering…" : "Add to register"}
          </button>
        </div>
      )}
      {syncNotice && (
        <p
          role={syncNotice.ok ? "status" : "alert"}
          className={`mx-5 mt-3 rounded-lg px-3 py-2 text-sm ${
            syncNotice.ok
              ? "bg-emerald-50 text-emerald-800"
              : "bg-rose-50 text-rose-800"
          }`}
        >
          {syncNotice.message}
        </p>
      )}
      <div className="flex flex-wrap items-center gap-3 px-5 py-3">
        <label className="relative min-w-60 flex-1">
          <span className="sr-only">Search</span>
          <Search
            aria-hidden="true"
            className="absolute left-3 top-2.5 h-4 w-4 text-slate-400"
          />
          <input
            value={q}
            onChange={(e) => reset(setQ)(e.target.value)}
            placeholder="Search employee, action or reference"
            className="w-full rounded-lg border border-slate-200 bg-transparent py-2 pl-9 pr-3 text-sm dark:border-slate-700"
          />
        </label>
        <select
          aria-label="Entity"
          value={entityId}
          onChange={(e) => reset(setEntityId)(e.target.value)}
          className={select}
        >
          <option value="all">Entity: all</option>
          {entities.map((e) => (
            <option key={e} value={e}>
              Entity {e.slice(0, 8)}
            </option>
          ))}
        </select>
        <select
          aria-label="Status"
          value={state}
          onChange={(e) =>
            reset(setState)(e.target.value as ActionState | "all")
          }
          className={select}
        >
          <option value="all">Status: all</option>
          {(Object.keys(ACTION_STATE_LABEL) as ActionState[]).map((s) => (
            <option key={s} value={s}>
              {ACTION_STATE_LABEL[s]}
            </option>
          ))}
        </select>
        <select
          aria-label="Owner"
          value={owner}
          onChange={(e) => reset(setOwner)(e.target.value)}
          className={select}
        >
          <option value="all">Owner: all</option>
          {owners.map((o) => (
            <option key={o} value={o}>
              {o}
            </option>
          ))}
        </select>
      </div>

      <div className="flex">
        <div className="min-w-0 flex-1 overflow-x-auto">
          <table className="w-full text-left text-sm">
            <caption className="sr-only">Workforce actions and cases</caption>
            <thead className="bg-slate-50 text-xs text-slate-500 dark:bg-slate-800/50">
              <tr>
                <th scope="col" className="px-5 py-2">
                  Reference
                </th>
                <th scope="col" className="px-3 py-2">
                  Employee / action
                </th>
                <th scope="col" className="px-3 py-2">
                  Entity
                </th>
                <th scope="col" className="px-3 py-2">
                  Category
                </th>
                <th scope="col" className="px-3 py-2">
                  Due
                </th>
                <th scope="col" className="px-3 py-2">
                  Status
                </th>
              </tr>
            </thead>
            <tbody>
              {pageRows.length === 0 && (
                <tr>
                  <td
                    colSpan={6}
                    className="px-5 py-8 text-center text-slate-500"
                  >
                    {rows.length === 0 && incomplete
                      ? "Actions could not be fully read, so an empty list does not mean there is no work. Retry once the services are reachable."
                      : rows.length === 0
                        ? "No open workforce action in your authorised scope."
                        : "No action matches these filters."}
                  </td>
                </tr>
              )}
              {pageRows.map((r) => (
                <tr
                  key={r.id}
                  className={`border-t border-slate-100 hover:bg-slate-50 dark:border-slate-800 dark:hover:bg-slate-800/40 ${
                    r.id === selectedId
                      ? "bg-navy-50/60 dark:bg-navy-500/10"
                      : ""
                  }`}
                >
                  <td className="px-5 py-3">
                    <button
                      type="button"
                      aria-label={`Open ${r.ref}`}
                      onClick={(e) => {
                        lastRow.current = e.currentTarget;
                        setSelectedId(r.id);
                      }}
                      className="font-mono text-xs font-bold text-navy-700 underline-offset-2 hover:underline dark:text-navy-200"
                    >
                      {r.ref}
                    </button>
                  </td>
                  <td className="px-3 py-3">
                    <span className="font-semibold">{r.employeeName}</span>
                    <span className="text-slate-500"> / {r.title}</span>
                  </td>
                  <td className="px-3 py-3 font-mono text-xs">
                    {r.entityId.slice(0, 8)}
                  </td>
                  <td className="px-3 py-3">{CATEGORY_LABEL[r.category]}</td>
                  <td className="px-3 py-3">
                    {r.dueAt ? formatDate(r.dueAt) : "—"}
                    {r.overdue && (
                      <span className="ml-2 rounded border border-rose-300 px-1.5 py-0.5 text-[11px] font-semibold text-rose-700">
                        Overdue
                      </span>
                    )}
                  </td>
                  <td className="px-3 py-3">
                    <StateBadge state={r.state} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <div className="flex items-center justify-between border-t border-slate-100 px-5 py-3 text-xs text-slate-500 dark:border-slate-800">
            <span>
              Showing{" "}
              {filtered.length === 0 ? 0 : (current - 1) * PAGE_SIZE + 1}–
              {Math.min(current * PAGE_SIZE, filtered.length)} of{" "}
              {filtered.length}
            </span>
            <span className="flex items-center gap-2">
              <button
                type="button"
                disabled={current <= 1}
                onClick={() => setPage(current - 1)}
                className="rounded-md border border-slate-300 px-2 py-1 disabled:opacity-40 dark:border-slate-600"
              >
                Previous
              </button>
              <span>
                Page {current} of {pageCount}
              </span>
              <button
                type="button"
                disabled={current >= pageCount}
                onClick={() => setPage(current + 1)}
                className="rounded-md border border-slate-300 px-2 py-1 disabled:opacity-40 dark:border-slate-600"
              >
                Next
              </button>
            </span>
          </div>
        </div>

        {selected && (
          <aside
            aria-label="Action details"
            className="w-80 shrink-0 border-l border-slate-200 p-5 dark:border-slate-800"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold">Action details</h3>
              <button
                ref={closeBtn}
                type="button"
                aria-label="Close action details"
                onClick={close}
              >
                <X aria-hidden="true" className="h-4 w-4 text-slate-400" />
              </button>
            </div>
            <p className="mt-4 font-semibold">{selected.title}</p>
            <p className="font-mono text-xs text-navy-700 dark:text-navy-200">
              {selected.ref}
            </p>
            <div className="mt-2 flex flex-wrap gap-2">
              <StateBadge state={selected.state} />
              {selected.overdue && (
                <Badge tone="danger">Overdue (derived)</Badge>
              )}
            </div>
            <dl className="mt-4 space-y-2.5 text-sm">
              <Row label="Employee" value={selected.employeeName} />
              <Row label="Entity" value={selected.entityId.slice(0, 8)} />
              <Row label="Owner" value={selected.owner} />
              <Row
                label="Target date"
                value={
                  selected.dueAt ? formatDate(selected.dueAt) : "None recorded"
                }
              />
              {selected.detail.map((d) => (
                <Row key={d.label} label={d.label} value={d.value} />
              ))}
            </dl>
            <p className="mt-2 text-xs text-slate-500">{selected.dueBasis}.</p>

            {selected.checklist.length > 0 && (
              <>
                <h4 className="mt-5 text-sm font-bold">Readiness checklist</h4>
                <ul className="mt-2 divide-y divide-slate-100 text-sm dark:divide-slate-800">
                  {selected.checklist
                    .map((item) =>
                      item.label === "Payroll handoff"
                        ? handoffChecklistItem(
                            selected,
                            selected.registered
                              ? handoffs[selected.registered.actionId]
                              : undefined,
                          )
                        : item,
                    )
                    .map((c) => (
                      <li
                        key={c.label}
                        className="flex items-center justify-between py-2"
                      >
                        <span>{c.label}</span>
                        <Badge tone={CHECK_TONE[c.status]}>
                          <span aria-hidden="true" className="mr-1">
                            {CHECK_MARK[c.status]}
                          </span>
                          {c.text}
                        </Badge>
                      </li>
                    ))}
                </ul>
                <p className="mt-2 text-xs text-slate-500">
                  A line is never shown as verified from the absence of an
                  alert. Lines marked not read have no service read in this
                  console yet.
                </p>
              </>
            )}

            {canPreviewLeave(selected) && (
              <HrLeavePreview
                key={selected.sourceRef}
                requestId={selected.sourceRef}
              />
            )}

            {selected.registered ? (
              <HrActionControls
                key={selected.id}
                row={selected}
                principalId={principalId}
                onHandoffRead={(id, h) =>
                  setHandoffs((m) => (m[id] === h ? m : { ...m, [id]: h }))
                }
              />
            ) : (
              <p className="mt-5 rounded-lg bg-slate-50 p-3 text-xs text-slate-600 dark:bg-slate-800/50">
                {registerReadable
                  ? "Not in the register yet. Add it to record who owns it, evidence, decisions and receipts."
                  : "Register unavailable, so this status is derived from the source record."}
              </p>
            )}

            <div className="mt-5 grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => onOpenWork("directory")}
                className="rounded-md border border-slate-300 px-3 py-2 text-sm font-semibold dark:border-slate-600"
              >
                View employee
              </button>
              <button
                type="button"
                onClick={() => onOpenWork(selected.workTab)}
                className="rounded-md bg-navy-700 px-3 py-2 text-sm font-semibold text-white"
              >
                Open action
              </button>
            </div>
            <p className="mt-3 text-xs text-slate-500">
              Access controlled by tenant, entity and role. The service decides
              every transition; these buttons only navigate.
            </p>
          </aside>
        )}
      </div>
    </div>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex justify-between gap-3">
      <dt className="text-slate-500">{label}</dt>
      <dd className="break-all text-right font-semibold">{value}</dd>
    </div>
  );
}
