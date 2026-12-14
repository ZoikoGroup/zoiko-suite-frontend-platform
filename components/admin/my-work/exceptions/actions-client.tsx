"use client";

// The buttons that change something on the Exceptions page. Each one opens
// the shared ActionDialog (a short form or a confirmation, then a plain result)
// and sends the change to the owning service through
// app/admin/my-work/exceptions/actions.ts. The page refreshes when the reader
// closes the result.

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { ArrowUpRight, ChevronDown, FileWarning, Plus, ShieldAlert, Users } from "lucide-react";
import { ActionDialog } from "@/components/admin/authorization/kit/ActionDialog";
import { FIELD, HINT, LABEL } from "@/components/admin/shared/form";
import { CASE_TYPES, LINKED_TYPES } from "@/lib/my-work-exceptions";
import { decidePayrollAction, escalateCaseAction, logExceptionAction, moveCaseAction } from "@/app/admin/my-work/exceptions/actions";

// ── Log Exception ────────────────────────────────────────────────────────────

const MENU_ITEM =
  "flex w-full items-start gap-3 rounded-lg px-3 py-2.5 text-left hover:bg-slate-50 focus-visible:bg-slate-50 focus-visible:outline-none dark:hover:bg-slate-800";

function LogMenu({ openForm }: { openForm: () => void }) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const down = (e: MouseEvent) => !box.current?.contains(e.target as Node) && setOpen(false);
    const key = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", down);
    document.addEventListener("keydown", key);
    return () => {
      document.removeEventListener("mousedown", down);
      document.removeEventListener("keydown", key);
    };
  }, [open]);
  return (
    <div ref={box} className="relative">
      <button
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        data-testid="exc-log"
        onClick={() => setOpen((v) => !v)}
        className="inline-flex h-[40px] items-center gap-[10px] rounded-[8px] bg-[linear-gradient(90deg,#d0902b,#e4b25c)] pl-[16px] pr-[14px] text-[14.5px] font-medium text-white shadow-[0_2px_6px_rgba(208,144,43,0.28)] transition-[filter] hover:brightness-[1.04] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#d0902b] focus-visible:ring-offset-2"
      >
        <Plus className="h-[18px] w-[18px]" strokeWidth={2.2} />
        Log Exception
        <ChevronDown className="h-[16px] w-[16px]" strokeWidth={2.2} />
      </button>
      {open && (
        <div role="menu" className="absolute right-0 top-[calc(100%+6px)] z-40 w-[330px] rounded-xl border border-slate-200 bg-white p-1.5 shadow-xl dark:border-slate-700 dark:bg-slate-900">
          <p className="px-3 pb-1 pt-2 text-[11.5px] font-semibold uppercase tracking-wide text-slate-400">What kind of exception?</p>
          <button
            role="menuitem"
            type="button"
            className={MENU_ITEM}
            onClick={() => {
              setOpen(false);
              openForm();
            }}
          >
            <FileWarning className="mt-0.5 h-5 w-5 shrink-0 text-[#d0902b]" />
            <span>
              <span className="block text-[13.5px] font-semibold text-[#0b1838] dark:text-slate-100">Compliance exception</span>
              <span className="block text-[12px] leading-snug text-slate-500 dark:text-slate-400">
                A missed deadline, missing evidence, a rule conflict… on an obligation, filing, policy or contract. Logged right here.
              </span>
            </span>
          </button>
          <Link role="menuitem" href="/admin/authorization?tab=sod" className={MENU_ITEM} onClick={() => setOpen(false)}>
            <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0 text-slate-500" />
            <span>
              <span className="flex items-center gap-1 text-[13.5px] font-semibold text-[#0b1838] dark:text-slate-100">
                Duty-conflict exception <ArrowUpRight className="h-3.5 w-3.5 text-slate-400" />
              </span>
              <span className="block text-[12px] leading-snug text-slate-500 dark:text-slate-400">
                Requested on a duty-conflict rule in Authorization, then approved by someone else.
              </span>
            </span>
          </Link>
          <Link role="menuitem" href="/admin/payroll" className={MENU_ITEM} onClick={() => setOpen(false)}>
            <Users className="mt-0.5 h-5 w-5 shrink-0 text-slate-500" />
            <span>
              <span className="flex items-center gap-1 text-[13.5px] font-semibold text-[#0b1838] dark:text-slate-100">
                Payroll exception <ArrowUpRight className="h-3.5 w-3.5 text-slate-400" />
              </span>
              <span className="block text-[12px] leading-snug text-slate-500 dark:text-slate-400">Raised against a payroll run in Payroll.</span>
            </span>
          </Link>
        </div>
      )}
    </div>
  );
}

export function LogException({ entities, defaultEntity }: { entities: [string, string][]; defaultEntity?: string }) {
  return (
    <ActionDialog
      label="Log Exception"
      title="Log a compliance exception"
      description="Say what went wrong and which record it is about. It opens as Open; someone other than you resolves it."
      action={logExceptionAction}
      variant="drawer"
      submitLabel="Log exception"
      tone="accent"
      refreshOnClose
      renderTrigger={(open) => <LogMenu openForm={open} />}
    >
      <div>
        <label htmlFor="log-type" className={LABEL}>
          What happened <span className="text-rose-500">*</span>
        </label>
        <select id="log-type" name="exception_type" required defaultValue="" className={FIELD}>
          <option value="" disabled>
            Choose the kind of exception
          </option>
          {CASE_TYPES.map(([code, label]) => (
            <option key={code} value={code}>
              {label}
            </option>
          ))}
        </select>
      </div>
      <fieldset>
        <legend className={LABEL}>
          How serious is it <span className="text-rose-500">*</span>
        </legend>
        <div className="grid grid-cols-4 gap-2">
          {(
            [
              ["CRITICAL", "Critical", "1 day"],
              ["HIGH", "High", "7 days"],
              ["MEDIUM", "Medium", "14 days"],
              ["LOW", "Low", "30 days"],
            ] as const
          ).map(([v, l, t]) => (
            <label
              key={v}
              className="flex cursor-pointer flex-col items-center rounded-lg border border-slate-200 px-2 py-2 text-center text-[13px] font-medium text-slate-700 has-[:checked]:border-[#0b3a75] has-[:checked]:bg-[#eef4fd] has-[:checked]:text-[#0b3a75] dark:border-slate-700 dark:text-slate-200 dark:has-[:checked]:bg-blue-500/15 dark:has-[:checked]:text-blue-200"
            >
              <input type="radio" name="severity_level" value={v} required className="sr-only" />
              {l}
              <span className="text-[11px] font-normal text-slate-500 dark:text-slate-400">fix in {t}</span>
            </label>
          ))}
        </div>
      </fieldset>
      <div className="grid grid-cols-[9rem_minmax(0,1fr)] gap-3">
        <div>
          <label htmlFor="log-linked-type" className={LABEL}>
            It is about a <span className="text-rose-500">*</span>
          </label>
          <select id="log-linked-type" name="linked_object_type" required defaultValue="OBLIGATION" className={FIELD}>
            {LINKED_TYPES.map(([code, label]) => (
              <option key={code} value={code}>
                {label}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor="log-linked-id" className={LABEL}>
            Its ID <span className="text-rose-500">*</span>
          </label>
          <input id="log-linked-id" name="linked_object_id" required autoComplete="off" placeholder="Paste the record's ID" className={FIELD} />
        </div>
      </div>
      <div>
        <label htmlFor="log-entity" className={LABEL}>
          Legal entity <span className="text-rose-500">*</span>
        </label>
        {entities.length > 0 ? (
          <select id="log-entity" name="legal_entity_id" required defaultValue={defaultEntity ?? ""} className={FIELD}>
            <option value="" disabled>
              Choose the entity
            </option>
            {entities.map(([id, name]) => (
              <option key={id} value={id}>
                {name}
              </option>
            ))}
          </select>
        ) : (
          <input id="log-entity" name="legal_entity_id" required defaultValue={defaultEntity ?? ""} autoComplete="off" placeholder="Legal entity ID" className={FIELD} />
        )}
      </div>
      <div className="space-y-2 rounded-xl border border-slate-200 p-3 dark:border-slate-700">
        <p className="text-[12px] font-medium text-slate-600 dark:text-slate-400">Who works on it (optional)</p>
        <label className="flex items-center gap-2 text-[13px] text-slate-700 dark:text-slate-200">
          <input type="checkbox" name="assign_to_me" className="h-4 w-4 accent-[#0b3a75]" />
          Assign it to me
        </label>
        <div>
          <label htmlFor="log-role" className="sr-only">
            Or assign it to a role
          </label>
          <input id="log-role" name="assigned_to_role" autoComplete="off" list="exc-roles" placeholder="Or a role, e.g. COMPLIANCE_OFFICER" className={FIELD} />
        </div>
      </div>
      <p className={HINT}>The service checks that your role may raise exceptions for this entity. The case is attributed to you.</p>
      <RoleList />
    </ActionDialog>
  );
}

function RoleList() {
  return (
    <datalist id="exc-roles">
      {["COMPLIANCE_OFFICER", "GOVERNANCE_LEAD", "LEGAL_COUNSEL", "TAX_OFFICER", "FINANCE_CONTROLLER", "CFO", "RISK_OFFICER"].map((r) => (
        <option key={r} value={r} />
      ))}
    </datalist>
  );
}

// ── compliance case moves ────────────────────────────────────────────────────

function Blocked({ label, why }: { label: string; why: string }) {
  return (
    <button type="button" disabled title={why} className="inline-flex h-10 cursor-not-allowed items-center rounded-lg border border-slate-200 bg-slate-50 px-4 text-sm font-medium text-slate-400 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-500">
      {label}
    </button>
  );
}

export function CaseActions({ caseId, status, refLabel, raisedByMe }: { caseId: string; status: string; refLabel: string; raisedByMe: boolean }) {
  const selfWhy = "You raised this exception, so someone else must resolve it (separation of duties).";
  const resolve =
    status === "OPEN" || status === "INVESTIGATING" || status === "ESCALATED" ? (
      raisedByMe ? (
        <Blocked key="resolve" label="Mark resolved" why={selfWhy} />
      ) : (
        <ActionDialog
          key="resolve"
          label="Mark resolved"
          tone={status === "OPEN" ? "secondary" : "approve"}
          size="md"
          title={`Mark ${refLabel} resolved?`}
          description="Do this once the cause is fixed. The case leaves the open list; it can then be closed."
          action={moveCaseAction}
          hidden={{ case_id: caseId, move: "resolve" }}
          submitLabel="Mark resolved"
          refreshOnClose
        />
      )
    ) : null;

  const investigate =
    status === "OPEN" || status === "ESCALATED" ? (
      <ActionDialog
        key="investigate"
        label={status === "OPEN" ? "Start investigating" : "Back to investigating"}
        tone="primary"
        size="md"
        title={status === "OPEN" ? `Start investigating ${refLabel}?` : `Take ${refLabel} back to investigating?`}
        description={
          status === "OPEN"
            ? "Everyone will see that it is being handled. Nothing else changes."
            : "Use this when the escalation owner has handed it back to you."
        }
        action={moveCaseAction}
        hidden={{ case_id: caseId, move: "investigate" }}
        submitLabel={status === "OPEN" ? "Start investigating" : "Back to investigating"}
        refreshOnClose
      />
    ) : null;

  const escalate =
    status === "OPEN" || status === "INVESTIGATING" ? (
      <ActionDialog
        key="escalate"
        label="Escalate"
        tone="secondary"
        size="md"
        title={`Escalate ${refLabel}`}
        description="Hand it to a role that can decide or unblock it. The reason is kept with the case."
        action={escalateCaseAction}
        hidden={{ case_id: caseId }}
        variant="drawer"
        submitLabel="Escalate"
        refreshOnClose
      >
        <div>
          <label htmlFor="esc-role" className={LABEL}>
            Escalate to (role) <span className="text-rose-500">*</span>
          </label>
          <input id="esc-role" name="escalated_to_role" required autoComplete="off" list="exc-roles" placeholder="e.g. COMPLIANCE_OFFICER" className={FIELD} />
          <RoleList />
        </div>
        <div>
          <label htmlFor="esc-reason" className={LABEL}>
            Why <span className="text-rose-500">*</span>
          </label>
          <textarea id="esc-reason" name="escalation_reason" required rows={3} className={FIELD} placeholder="What is blocked and what you need from them" />
        </div>
      </ActionDialog>
    ) : null;

  const close =
    status === "RESOLVED" ? (
      raisedByMe ? (
        <Blocked key="close" label="Close case" why="You raised this exception, so someone else must close it (separation of duties)." />
      ) : (
        <ActionDialog
          key="close"
          label="Close case"
          tone="primary"
          size="md"
          title={`Close ${refLabel}?`}
          description="Closing confirms the fix held. A closed case cannot be moved again."
          action={moveCaseAction}
          hidden={{ case_id: caseId, move: "close" }}
          submitLabel="Close case"
          refreshOnClose
        />
      )
    ) : null;

  const order = status === "OPEN" ? [investigate, escalate, resolve] : status === "INVESTIGATING" ? [resolve, escalate] : status === "ESCALATED" ? [resolve, investigate] : [close];
  const shown = order.filter(Boolean);
  if (shown.length === 0) return null;
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-2">{shown}</div>
      {raisedByMe && status !== "CLOSED" && <p className="text-[12px] text-slate-500 dark:text-slate-400">{selfWhy}</p>}
    </div>
  );
}

// ── payroll ──────────────────────────────────────────────────────────────────

export function PayrollActions({ id, refLabel }: { id: string; refLabel: string }) {
  return (
    <div className="flex flex-wrap gap-2">
      <ActionDialog
        label="Resolve"
        tone="approve"
        size="md"
        title={`Resolve ${refLabel}`}
        description="Use this once the payroll data is corrected. Your note is kept with the exception."
        action={decidePayrollAction}
        hidden={{ exception_id: id, decision: "resolve" }}
        variant="drawer"
        submitLabel="Resolve"
        refreshOnClose
      >
        <div>
          <label htmlFor="pay-resolve-notes" className={LABEL}>
            What was corrected <span className="text-rose-500">*</span>
          </label>
          <textarea id="pay-resolve-notes" name="resolution_notes" required rows={3} className={FIELD} />
        </div>
      </ActionDialog>
      <ActionDialog
        label="Waive"
        tone="secondary"
        size="md"
        title={`Waive ${refLabel}`}
        description="Use this when the exception is accepted as it is. Your reason is kept with the exception."
        action={decidePayrollAction}
        hidden={{ exception_id: id, decision: "waive" }}
        variant="drawer"
        submitLabel="Waive"
        refreshOnClose
      >
        <div>
          <label htmlFor="pay-waive-notes" className={LABEL}>
            Why it is accepted <span className="text-rose-500">*</span>
          </label>
          <textarea id="pay-waive-notes" name="resolution_notes" required rows={3} className={FIELD} />
        </div>
      </ActionDialog>
    </div>
  );
}

// ── drawer keys ──────────────────────────────────────────────────────────────

/** Escape closes the details card (unless a dialog above it is open). */
export function DrawerKeys({ closeHref }: { closeHref: string }) {
  const router = useRouter();
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || document.querySelector("dialog[open]")) return;
      router.push(closeHref, { scroll: false });
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [router, closeHref]);
  return null;
}

