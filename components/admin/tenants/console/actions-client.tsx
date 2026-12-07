"use client";

// The buttons that change something on the Tenants & Entities page. Each one
// opens the shared ActionDialog (a short form in plain words, then a plain
// result) and sends the change to tenant-entity-registry-svc through
// app/admin/tenants/console-actions.ts. The page refreshes when the reader
// closes the result.

import Link from "next/link";
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { ArrowRight, Building, Check, ChevronDown, FolderPlus, Plus, Server, X } from "lucide-react";
import { ActionDialog } from "@/components/admin/authorization/kit/ActionDialog";
import { FIELD, HINT, LABEL } from "@/components/admin/shared/form";
import { cn } from "@/lib/utils";
import { addEntityAction, addWorkspaceAction, changeEntityAction, changeTenantAction, changeWorkspaceAction, decideApprovalAction } from "@/app/admin/tenants/console-actions";
import { BILLING_CLASSIFICATIONS, ENTITY_STATUS_TRANSITIONS, ENTITY_TYPES } from "@/lib/api/tenants";
import { COMMANDS_BY_STATE, TENANT_COMMAND_CONSEQUENCES } from "@/lib/api/tenants-org";
import { commandLabel, entityStatus, entityTypeLabel, envLabel } from "@/lib/tenants-console";
import { GOLD, OUTLINE } from "@/components/admin/delegations/console/palette";

const CURRENCIES = ["GBP", "USD", "EUR", "INR", "CAD", "AUD", "SGD", "AED", "JPY", "CHF"];
const REQ = <span className="text-rose-500">*</span>;
type Opt = [string, string];

function Select({ id, name, label, options, required, defaultValue, placeholder, hint }: { id: string; name: string; label: string; options: Opt[]; required?: boolean; defaultValue?: string; placeholder?: string; hint?: string }) {
  return (
    <div>
      <label htmlFor={id} className={LABEL}>
        {label} {required && REQ}
      </label>
      <select id={id} name={name} required={required} defaultValue={defaultValue ?? ""} className={FIELD}>
        {placeholder !== undefined && (
          <option value="" disabled={required}>
            {placeholder}
          </option>
        )}
        {options.map(([v, l]) => (
          <option key={v} value={v}>
            {l}
          </option>
        ))}
      </select>
      {hint && <p className={HINT}>{hint}</p>}
    </div>
  );
}

function Input({ id, name, label, required, placeholder, hint, defaultValue, className }: { id: string; name: string; label: string; required?: boolean; placeholder?: string; hint?: string; defaultValue?: string; className?: string }) {
  return (
    <div className={className}>
      <label htmlFor={id} className={LABEL}>
        {label} {required && REQ}
      </label>
      <input id={id} name={name} required={required} placeholder={placeholder} defaultValue={defaultValue} autoComplete="off" className={FIELD} />
      {hint && <p className={HINT}>{hint}</p>}
    </div>
  );
}

function Reason({ placeholder }: { placeholder: string }) {
  const id = useId();
  return (
    <div>
      <label htmlFor={id} className={LABEL}>
        Why {REQ}
      </label>
      <textarea id={id} name="reason" required rows={3} placeholder={placeholder} className={cn(FIELD, "h-auto py-2")} />
      <p className={HINT}>Kept with the change in the lifecycle history.</p>
    </div>
  );
}

// ── Add tenant / entity (header) ─────────────────────────────────────────────

export type AddOptions = {
  jurisdictions: Opt[];
  policies: Opt[];
  calendars: Opt[];
  entities: Opt[];
  defaultPolicy?: string;
  defaultCurrency?: string;
  entityKey: string;
  workspaceKey: string;
};

function EntityFields({ o }: { o: AddOptions }) {
  const [calendar, setCalendar] = useState(o.calendars[0]?.[0] ?? "other");
  return (
    <>
      <Input id="te-legal-name" name="legal_name" label="Legal name" required placeholder="e.g. Zoiko Group UK Ltd" />
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Input id="te-code" name="entity_code" label="Short code" required placeholder="e.g. ZG-UK" hint="Unique in your tenant." />
        <Select id="te-type" name="entity_type" label="Kind of entity" required defaultValue="SUBSIDIARY" options={ENTITY_TYPES.map((t) => [t, entityTypeLabel(t)])} />
      </div>
      <Input id="te-trading" name="trading_name" label="Trading name (optional)" placeholder="The name it trades under, if different" />
      {o.jurisdictions.length ? (
        <Select id="te-juris" name="primary_jurisdiction_id" label="Registered in" required placeholder="Choose a country or jurisdiction" options={o.jurisdictions} />
      ) : (
        <Input id="te-juris" name="primary_jurisdiction_id" label="Jurisdiction ID" required hint="The jurisdiction list could not be loaded, so paste the jurisdiction's ID." />
      )}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Input id="te-reg" name="registration_number" label="Company number (optional)" placeholder="From the company registry" />
        <Select id="te-cur" name="default_currency_code" label="Currency" required defaultValue={o.defaultCurrency ?? "GBP"} options={CURRENCIES.map((c) => [c, c])} />
      </div>
      {o.policies.length ? (
        <Select id="te-policy" name="data_residency_policy_id" label="Where its data must live" required defaultValue={o.defaultPolicy} options={o.policies} hint="A residency policy. The tenant default is preselected." />
      ) : (
        <Input id="te-policy" name="data_residency_policy_id" label="Residency policy ID" required hint="No residency policy could be read, so paste its ID." />
      )}
      <div>
        <label htmlFor="te-cal" className={LABEL}>
          Fiscal calendar {REQ}
        </label>
        <select id="te-cal" name="fiscal_calendar_id" value={calendar === "other" ? "" : calendar} onChange={(e) => setCalendar(e.currentTarget.value || "other")} className={FIELD}>
          {o.calendars.map(([v, l]) => (
            <option key={v} value={v}>
              {l}
            </option>
          ))}
          <option value="">Another calendar (paste its ID)</option>
        </select>
        {calendar === "other" && <input name="fiscal_calendar_other" required placeholder="Fiscal calendar ID" aria-label="Fiscal calendar ID" autoComplete="off" className={cn(FIELD, "mt-2 font-mono text-xs")} />}
      </div>
      <fieldset className="space-y-3 rounded-xl border border-slate-200 p-4 dark:border-slate-700">
        <legend className="px-1 text-[13px] font-medium text-slate-700 dark:text-slate-200">Registered office {REQ}</legend>
        <input name="office_line1" required placeholder="Street and number" aria-label="Street and number" className={FIELD} />
        <div className="grid grid-cols-[1fr_7rem_5rem] gap-2">
          <input name="office_city" required placeholder="City" aria-label="City" className={FIELD} />
          <input name="office_postcode" placeholder="Postcode" aria-label="Postcode" className={FIELD} />
          <input name="office_country" required maxLength={2} placeholder="GB" aria-label="Country code (2 letters)" className={cn(FIELD, "uppercase")} />
        </div>
      </fieldset>
      <Input id="te-evidence" name="source_evidence_ref" label="Evidence" required placeholder="e.g. Companies House extract 12345678, 1 Dec 2026" hint="Where these details come from. Kept on the entity's first profile version." />
    </>
  );
}

function WorkspaceFields({ o }: { o: AddOptions }) {
  return (
    <>
      <Input id="te-ws-name" name="name" label="Workspace name" required placeholder="e.g. Group Finance" />
      <Select
        id="te-ws-env"
        name="billing_classification"
        label="What it is for"
        required
        placeholder="Choose"
        options={BILLING_CLASSIFICATIONS.map((c) => [c, envLabel(c)])}
        hint="Sandbox, demo, pilot, internal and QA workspaces can never be charged for."
      />
      <Select id="te-ws-entity" name="legal_entity_id" label="Legal entity" defaultValue="" placeholder="Whole tenant (no single entity)" options={o.entities} />
      <Input id="te-ws-bu" name="business_unit" label="Business unit (optional)" placeholder="e.g. Treasury" />
    </>
  );
}

const MENU_ITEM =
  "flex w-full items-start gap-3 rounded-lg px-3 py-2.5 text-left hover:bg-slate-50 focus-visible:bg-slate-50 focus-visible:outline-none dark:hover:bg-slate-800";

function AddMenuButton({ openEntity, openWorkspace }: { openEntity: () => void; openWorkspace: () => void }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const down = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && setOpen(false);
    const key = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", down);
    document.addEventListener("keydown", key);
    return () => {
      document.removeEventListener("mousedown", down);
      document.removeEventListener("keydown", key);
    };
  }, [open]);
  const item = (icon: ReactNode, title: string, sub: string) => (
    <>
      <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#fbf1da] text-[#b98222] dark:bg-amber-500/15 dark:text-amber-300">{icon}</span>
      <span className="min-w-0">
        <span className="block text-[13px] font-semibold text-slate-900 dark:text-slate-100">{title}</span>
        <span className="block text-[12px] leading-snug text-slate-500 dark:text-slate-400">{sub}</span>
      </span>
    </>
  );
  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        onClick={() => setOpen(!open)}
        aria-haspopup="menu"
        aria-expanded={open}
        data-testid="te-add"
        className={cn("inline-flex h-[38px] w-[184px] items-center justify-center gap-[9px] rounded-[7px] text-[12.5px] font-semibold transition-[filter]", GOLD)}
      >
        <Plus className="h-[16px] w-[16px]" strokeWidth={2.2} aria-hidden />
        Add tenant / entity
        <ChevronDown className="h-[14px] w-[14px]" strokeWidth={2.2} aria-hidden />
      </button>
      {open && (
        <div role="menu" className="absolute right-0 top-[calc(100%+6px)] z-40 w-[320px] rounded-xl border border-slate-200 bg-white p-1.5 shadow-xl dark:border-slate-700 dark:bg-slate-900">
          <button
            role="menuitem"
            type="button"
            className={MENU_ITEM}
            onClick={() => {
              setOpen(false);
              openEntity();
            }}
          >
            {item(<Building className="h-4 w-4" />, "Add a legal entity", "A company or branch your tenant operates through.")}
          </button>
          <button
            role="menuitem"
            type="button"
            className={MENU_ITEM}
            onClick={() => {
              setOpen(false);
              openWorkspace();
            }}
          >
            {item(<FolderPlus className="h-4 w-4" />, "Add a workspace", "An isolated area of your tenant: production, sandbox, demo…")}
          </button>
          <Link role="menuitem" href="/admin/tenants/registry#provision" className={MENU_ITEM} onClick={() => setOpen(false)}>
            {item(<Server className="h-4 w-4" />, "Provision a new tenant", "A separate customer tenant. Needs platform rights; opens the registry tools.")}
          </Link>
        </div>
      )}
    </div>
  );
}

export function AddMenu({ o }: { o: AddOptions }) {
  return (
    <ActionDialog
      label="Add a legal entity"
      title="Add a legal entity"
      description="Register a company or branch under your tenant. The registry checks the jurisdiction, calendar and duplicates before anything is saved."
      action={addEntityAction}
      hidden={{ correlation_id: o.entityKey }}
      submitLabel="Add entity"
      tone="accent"
      variant="drawer"
      refreshOnClose
      renderTrigger={(openEntity) => (
        <ActionDialog
          label="Add a workspace"
          title="Add a workspace"
          description="A workspace is an isolated area inside your tenant. Its data and access stay inside your tenant's boundary."
          action={addWorkspaceAction}
          hidden={{ correlation_id: o.workspaceKey }}
          submitLabel="Add workspace"
          tone="accent"
          variant="drawer"
          refreshOnClose
          renderTrigger={(openWorkspace) => <AddMenuButton openEntity={openEntity} openWorkspace={openWorkspace} />}
        >
          <WorkspaceFields o={o} />
        </ActionDialog>
      )}
    >
      <EntityFields o={o} />
    </ActionDialog>
  );
}

// ── Request change (details card footer) ─────────────────────────────────────

const FOOT = "inline-flex h-[35px] flex-1 items-center justify-center gap-[7px] rounded-[7px] text-[11.5px] font-semibold";

function GoldTrigger({ open, label = "Request change", testId = "te-request-change" }: { open: () => void; label?: string; testId?: string }) {
  return (
    <button type="button" onClick={open} data-testid={testId} className={cn(FOOT, GOLD)}>
      {label} <ArrowRight className="h-[13px] w-[13px]" aria-hidden />
    </button>
  );
}

function Choice({ name, value, title, sub, checked, onPick }: { name: string; value: string; title: string; sub?: string; checked: boolean; onPick: (v: string) => void }) {
  return (
    <label
      className={cn(
        "flex cursor-pointer items-start gap-3 rounded-xl border px-3.5 py-3 text-[13px] transition-colors",
        checked ? "border-[#c69751] bg-[#fffaf0] dark:border-amber-500/50 dark:bg-amber-500/10" : "border-slate-200 hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800/50",
      )}
    >
      <input type="radio" name={name} value={value} checked={checked} onChange={() => onPick(value)} className="mt-0.5 h-4 w-4 accent-[#b77b25]" />
      <span className="min-w-0">
        <span className="block font-semibold text-slate-900 dark:text-slate-100">{title}</span>
        {sub && <span className="mt-0.5 block text-[12px] leading-snug text-slate-500 dark:text-slate-400">{sub}</span>}
      </span>
    </label>
  );
}

const DO: Record<string, string> = {
  ActivateTenant: "Activate the tenant",
  SuspendTenant: "Suspend the tenant",
  ResumeTenant: "Resume the tenant",
  InitiateTermination: "Begin ending the tenant",
  CompleteTermination: "Finish ending the tenant",
};

function TenantChangeFields({ state, locale, timezone }: { state: string; locale: string; timezone: string }) {
  const commands = COMMANDS_BY_STATE[state] ?? [];
  const [pick, setPick] = useState<string>(commands[0] ?? "locale");
  return (
    <>
      <fieldset className="space-y-2">
        <legend className={LABEL}>What do you want to change? {REQ}</legend>
        {commands.map((c) => (
          <Choice key={c} name="change" value={c} title={DO[c] ?? commandLabel(c)} sub={TENANT_COMMAND_CONSEQUENCES[c]} checked={pick === c} onPick={setPick} />
        ))}
        <Choice name="change" value="locale" title="Change language or time zone" sub="The tenant's default language and time zone for dates and documents." checked={pick === "locale"} onPick={setPick} />
      </fieldset>
      {pick === "locale" && (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Input id="te-locale" name="primary_locale" label="Language" defaultValue={locale} placeholder="en-GB" />
          <Input id="te-tz" name="primary_timezone" label="Time zone" defaultValue={timezone} placeholder="Europe/London" />
        </div>
      )}
      <Reason placeholder="e.g. Customer asked to pause the service during their audit" />
    </>
  );
}

export function TenantChange({ t }: { t: { id: string; state: string; version: number; locale: string; timezone: string; key: string } }) {
  return (
    <ActionDialog
      label="Request change"
      title="Request a change to this tenant"
      description="Pick one change. Ending a tenant needs a second person to approve it; the others apply straight away."
      action={changeTenantAction}
      hidden={{ tenant_id: t.id, lifecycle_state: t.state, version: t.version, correlation_id: t.key }}
      submitLabel="Send"
      tone="accent"
      variant="drawer"
      refreshOnClose
      renderTrigger={(open) => <GoldTrigger open={open} />}
    >
      <TenantChangeFields state={t.state} locale={t.locale} timezone={t.timezone} />
    </ActionDialog>
  );
}

function EntityChangeFields({ status, tradingName }: { status: string; tradingName: string }) {
  const targets = ENTITY_STATUS_TRANSITIONS[status] ?? [];
  const [pick, setPick] = useState<string>(targets.length ? "status" : "trading_name");
  return (
    <>
      <fieldset className="space-y-2">
        <legend className={LABEL}>What do you want to change? {REQ}</legend>
        {targets.length > 0 && <Choice name="change" value="status" title="Change its status" sub="For example make it dormant, suspend it, or reactivate it." checked={pick === "status"} onPick={setPick} />}
        <Choice name="change" value="trading_name" title="Change the trading name" sub="The everyday name. Applies straight away." checked={pick === "trading_name"} onPick={setPick} />
        <Choice name="change" value="legal_name" title="Rename the legal entity" sub="Needs evidence and a second person's approval. The old name is kept for past dates." checked={pick === "legal_name"} onPick={setPick} />
      </fieldset>
      {pick === "status" && (
        <Select
          id="te-new-status"
          name="new_status"
          label={`New status (now ${entityStatus(status).label.toLowerCase()})`}
          required
          options={targets.map((s) => [s, s === "DISSOLVED" ? "Dissolved (final, cannot be undone)" : entityStatus(s).label])}
        />
      )}
      {pick === "trading_name" && <Input id="te-tn" name="trading_name" label="Trading name" defaultValue={tradingName} placeholder="Leave empty to clear it" />}
      {pick === "legal_name" && (
        <>
          <Input id="te-ln" name="legal_name" label="New legal name" required />
          <Input id="te-ln-ev" name="source_evidence_ref" label="Evidence" required placeholder="e.g. Certificate of change of name, 1 Dec 2026" />
          <div>
            <label htmlFor="te-ln-from" className={LABEL}>
              Effective from (optional)
            </label>
            <input id="te-ln-from" type="date" name="effective_from" className={FIELD} />
          </div>
        </>
      )}
    </>
  );
}

export function EntityChange({ e }: { e: { id: string; status: string; version: number; tradingName: string; key: string } }) {
  return (
    <ActionDialog
      label="Request change"
      title="Request a change to this entity"
      description="Pick one change. The registry records who made it and when."
      action={changeEntityAction}
      hidden={{ legal_entity_id: e.id, entity_status: e.status, version: e.version, correlation_id: e.key }}
      submitLabel="Send"
      tone="accent"
      variant="drawer"
      refreshOnClose
      renderTrigger={(open) => <GoldTrigger open={open} />}
    >
      <EntityChangeFields status={e.status} tradingName={e.tradingName} />
    </ActionDialog>
  );
}

export function WorkspaceChange({ w }: { w: { id: string; name: string; env: string; businessUnit: string; version: number; key: string } }) {
  return (
    <ActionDialog
      label="Request change"
      title="Change this workspace"
      description="Rename it or change what it is for."
      action={changeWorkspaceAction}
      hidden={{ workspace_id: w.id, version: w.version, correlation_id: w.key }}
      submitLabel="Save"
      tone="accent"
      variant="drawer"
      refreshOnClose
      renderTrigger={(open) => <GoldTrigger open={open} />}
    >
      <Input id="te-wc-name" name="name" label="Workspace name" required defaultValue={w.name} />
      <Select id="te-wc-env" name="billing_classification" label="What it is for" required defaultValue={w.env} options={BILLING_CLASSIFICATIONS.map((c) => [c, envLabel(c)])} />
      <Input id="te-wc-bu" name="business_unit" label="Business unit (optional)" defaultValue={w.businessUnit} />
    </ActionDialog>
  );
}

// ── Decide a change request ──────────────────────────────────────────────────

export function DecideApproval({ a }: { a: { id: string; fingerprint: string; label: string; key: string } }) {
  const small = "inline-flex h-[26px] items-center gap-1 rounded-[6px] px-2.5 text-[11px] font-semibold";
  return (
    <span className="flex gap-1.5">
      <ActionDialog
        label="Approve"
        title={`Approve: ${a.label}`}
        description="Approving applies the change now. You cannot approve a change you asked for yourself."
        action={decideApprovalAction}
        hidden={{ approval_request_id: a.id, payload_fingerprint: a.fingerprint, decision: "approve", correlation_id: a.key }}
        submitLabel="Approve"
        tone="approve"
        refreshOnClose
        renderTrigger={(open) => (
          <button type="button" onClick={open} className={cn(small, "bg-emerald-600 text-white hover:bg-emerald-700")}>
            <Check className="h-3 w-3" aria-hidden /> Approve
          </button>
        )}
      >
        <Input id={`ap-note-${a.id}`} name="decision_note" label="Note (optional)" />
      </ActionDialog>
      <ActionDialog
        label="Turn down"
        title={`Turn down: ${a.label}`}
        description="Nothing is changed. The person who asked sees your reason."
        action={decideApprovalAction}
        hidden={{ approval_request_id: a.id, payload_fingerprint: a.fingerprint, decision: "reject", correlation_id: a.key }}
        submitLabel="Turn down"
        tone="danger"
        refreshOnClose
        renderTrigger={(open) => (
          <button type="button" onClick={open} className={cn(small, OUTLINE)}>
            <X className="h-3 w-3" aria-hidden /> Turn down
          </button>
        )}
      >
        <Input id={`rj-note-${a.id}`} name="decision_note" label="Why" required />
      </ActionDialog>
    </span>
  );
}
