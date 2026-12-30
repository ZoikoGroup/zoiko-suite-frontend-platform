"use client";

// The commands of the Roles & Access page. Each opens the shared ActionDialog
// (a short form, then a plain result) and sends the change through
// app/admin/access-control/actions.ts. The page refreshes when the reader
// closes the result.
//
// Kept simple on purpose: permissions are picked from a searchable list with
// their risk shown, never typed as codes; a role starts blank or from a
// ZoikoSuite template; a review decision is keep / remove / escalate.

import { useDeferredValue, useId, useMemo, useState, type ReactNode } from "react";
import { CalendarPlus, CheckCircle2, PencilLine, Plus, Search } from "lucide-react";
import { ActionDialog } from "@/components/admin/authorization/kit/ActionDialog";
import { FIELD, HINT, LABEL } from "@/components/admin/shared/form";
import { cn } from "@/lib/utils";
import { changeRoleAction, decideReviewAction, proposeRoleAction, startReviewAction } from "@/app/admin/access-control/actions";
import { GOLD, OUTLINE } from "@/components/admin/delegations/console/palette";

export type PickPerm = { action: string; label: string; risk: "STANDARD" | "HIGH" | "CRITICAL"; description: string; protected: boolean };

const RISK_CHIP = {
  STANDARD: "bg-[#eef1f5] text-[#5b6472] dark:bg-slate-800 dark:text-slate-300",
  HIGH: "bg-[#fcf0da] text-[#a8711c] dark:bg-amber-500/15 dark:text-amber-300",
  CRITICAL: "bg-[#fde7ea] text-[#c23b50] dark:bg-rose-500/15 dark:text-rose-300",
} as const;

const Req = () => <span className="text-rose-500">*</span>;

// ── permission picker ────────────────────────────────────────────────────────

/** A searchable checklist of registered permissions. Ticked ones submit as `actions`. */
function PermissionPicker({ perms, initial, disabled }: { perms: PickPerm[]; initial: string[]; disabled?: boolean }) {
  const [picked, setPicked] = useState<Set<string>>(() => new Set(initial));
  const [q, setQ] = useState("");
  const [touched, setTouched] = useState(false);
  const all = useMemo(() => {
    const known = new Set(perms.map((p) => p.action));
    // Keep any permission the role holds that the taxonomy does not list.
    const extra: PickPerm[] = initial.filter((a) => !known.has(a)).map((a) => ({ action: a, label: a, risk: "STANDARD", description: "Already on this role", protected: false }));
    return [...perms, ...extra];
  }, [perms, initial]);
  // The role's own permissions stay pinned at the top in a fixed order: an item
  // must not jump away when it is un-ticked (the register has hundreds).
  const pinned = useMemo(() => new Set(initial), [initial]);
  // Filter on a deferred copy: the box updates on every key, the list
  // re-filters when React has time, so typing never stutters on a long list.
  const needle = useDeferredValue(q).trim().toLowerCase();
  const matches = all
    .filter((p) => !needle || p.action.toLowerCase().includes(needle) || p.label.toLowerCase().includes(needle) || p.description.toLowerCase().includes(needle))
    .sort((a, b) => Number(pinned.has(b.action)) - Number(pinned.has(a.action)) || a.label.localeCompare(b.label));
  const LIMIT = 300;
  const shown = matches.slice(0, Math.max(LIMIT, matches.filter((p) => pinned.has(p.action)).length));
  const toggle = (a: string) => {
    setTouched(true);
    setPicked((s) => {
      const n = new Set(s);
      if (n.has(a)) n.delete(a);
      else n.add(a);
      return n;
    });
  };
  const risky = [...picked].map((a) => all.find((p) => p.action === a)?.risk).filter((r) => r === "HIGH" || r === "CRITICAL");
  return (
    <div className={cn(disabled && "pointer-events-none opacity-50")}>
      {touched && <input type="hidden" name="actions_touched" value="1" />}
      {[...picked].map((a) => (
        <input key={a} type="hidden" name="actions" value={a} />
      ))}
      <div className="relative">
        <Search aria-hidden className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
        <input value={q} onChange={(e) => setQ(e.currentTarget.value)} placeholder="Search permissions, e.g. invoice or approve" aria-label="Search permissions" className={cn(FIELD, "pl-9")} />
      </div>
      <ul className="mt-2 max-h-[240px] overflow-y-auto rounded-lg border border-slate-200 dark:border-slate-700" data-testid="ra-picker">
        {shown.length === 0 && <li className="px-3 py-4 text-center text-[13px] text-slate-500">No permission matches.</li>}
        {shown.map((p) => (
          <li key={p.action} className="border-b border-slate-100 last:border-0 dark:border-slate-800">
            <label className="flex cursor-pointer items-center gap-2.5 px-3 py-2 hover:bg-slate-50 dark:hover:bg-slate-800/60">
              <input type="checkbox" checked={picked.has(p.action)} onChange={() => toggle(p.action)} className="h-4 w-4 shrink-0 rounded border-slate-300" />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[13px] text-slate-800 dark:text-slate-100">{p.label}</span>
                <span className="block truncate font-mono text-[10.5px] text-slate-400">{p.action}</span>
              </span>
              {p.protected && <span className="shrink-0 rounded bg-[#e6f0fb] px-1.5 py-0.5 text-[10px] font-semibold text-[#1f5c99]">Protected</span>}
              <span className={cn("shrink-0 rounded px-1.5 py-0.5 text-[10px] font-semibold", RISK_CHIP[p.risk])}>{p.risk === "STANDARD" ? "Standard" : p.risk === "HIGH" ? "High" : "Critical"}</span>
            </label>
          </li>
        ))}
      </ul>
      <p className={HINT}>
        {picked.size} selected
        {risky.length ? ` · ${risky.length} high-risk: anyone asking for this role will need an independent approver` : ""}
        {matches.length > shown.length ? ` · showing ${shown.length} of ${matches.length}, search to find the rest` : ""}
      </p>
    </div>
  );
}

function EntityField({ entities, defaultEntity, label = "Authorised under legal entity", hint }: { entities: [string, string][]; defaultEntity?: string; label?: string; hint?: string }) {
  const id = useId();
  return (
    <div>
      <label htmlFor={id} className={LABEL}>
        {label} <Req />
      </label>
      {entities.length > 0 ? (
        <select id={id} name="legal_entity_id" required defaultValue={defaultEntity ?? ""} className={FIELD}>
          <option value="" disabled>
            Choose an entity
          </option>
          {entities.map(([v, n]) => (
            <option key={v} value={v}>
              {n}
            </option>
          ))}
        </select>
      ) : (
        <input id={id} name="legal_entity_id" required defaultValue={defaultEntity} placeholder="Legal entity ID" className={FIELD} />
      )}
      {hint && <p className={HINT}>{hint}</p>}
    </div>
  );
}

// ── propose new role (header, gold) ──────────────────────────────────────────

export type TemplateOption = { code: string; name: string; intent: string; count: number; scope: string };

function ProposeFields({ perms, templates, entities, defaultEntity }: { perms: PickPerm[]; templates: TemplateOption[]; entities: [string, string][]; defaultEntity?: string }) {
  const [mode, setMode] = useState<"blank" | "template">("blank");
  const [template, setTemplate] = useState(templates[0]?.code ?? "");
  const t = templates.find((x) => x.code === template);
  return (
    <>
      <input type="hidden" name="mode" value={mode} />
      {templates.length > 0 && (
        <fieldset>
          <legend className={LABEL}>Start from</legend>
          <div className="grid grid-cols-2 gap-2">
            {(
              [
                ["blank", "A blank role", "Pick the permissions yourself."],
                ["template", "A ZoikoSuite template", "Ready-made, kept up to date."],
              ] as const
            ).map(([v, title, sub]) => (
              <label
                key={v}
                className={cn(
                  "cursor-pointer rounded-lg border px-3 py-2.5",
                  mode === v ? "border-[#c69751] bg-[#fdf8ec] dark:bg-amber-500/10" : "border-slate-200 hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800/60",
                )}
              >
                <input type="radio" name="mode_pick" value={v} checked={mode === v} onChange={() => setMode(v)} className="sr-only" />
                <span className="block text-[13px] font-medium text-slate-800 dark:text-slate-100">{title}</span>
                <span className="block text-[11.5px] text-slate-500">{sub}</span>
              </label>
            ))}
          </div>
        </fieldset>
      )}

      {mode === "template" && (
        <div>
          <label htmlFor="ra-template" className={LABEL}>
            Template <Req />
          </label>
          <select id="ra-template" name="template_code" value={template} onChange={(e) => setTemplate(e.currentTarget.value)} className={FIELD}>
            {templates.map((x) => (
              <option key={x.code} value={x.code}>
                {x.name}
              </option>
            ))}
          </select>
          {t && (
            <p className={HINT}>
              {t.intent ? `${t.intent} · ` : ""}
              {t.count} permission{t.count === 1 ? "" : "s"} · {t.scope === "TENANT" ? "whole tenant" : "per legal entity"}. Its permissions change only when ZoikoSuite upgrades the template.
            </p>
          )}
        </div>
      )}

      <div>
        <label htmlFor="ra-name" className={LABEL}>
          Role name {mode === "blank" ? <Req /> : <span className="font-normal text-slate-400">(optional, defaults to the template&apos;s)</span>}
        </label>
        <input id="ra-name" name="role_name" required={mode === "blank"} placeholder="e.g. Finance Approver" className={FIELD} autoComplete="off" />
      </div>
      <div>
        <label htmlFor="ra-code" className={LABEL}>
          Role code <span className="font-normal text-slate-400">(optional)</span>
        </label>
        <input id="ra-code" name="role_code" placeholder="Made from the name, e.g. FINANCE_APPROVER" className={cn(FIELD, "font-mono")} autoComplete="off" />
        <p className={HINT}>A short unique ID other systems use. Leave blank to make one from the name.</p>
      </div>

      {mode === "blank" && (
        <>
          <fieldset>
            <legend className={LABEL}>Where it applies</legend>
            <div className="space-y-1.5 text-[13px] text-slate-700 dark:text-slate-200">
              <label className="flex items-start gap-2">
                <input type="radio" name="scope" value="LEGAL_ENTITY" defaultChecked className="mt-0.5 h-4 w-4" />
                <span>
                  In one legal entity at a time <span className="text-slate-500">(chosen when someone is assigned it)</span>
                </span>
              </label>
              <label className="flex items-start gap-2">
                <input type="radio" name="scope" value="TENANT" className="mt-0.5 h-4 w-4" />
                <span>Across the whole tenant</span>
              </label>
            </div>
          </fieldset>
          <div>
            <p className={LABEL}>
              Permissions <span className="font-normal text-slate-400">(optional, add later with “Propose change”)</span>
            </p>
            <PermissionPicker perms={perms} initial={[]} />
          </div>
        </>
      )}

      <EntityField entities={entities} defaultEntity={defaultEntity} hint="You need the role-management grant on this entity." />
    </>
  );
}

export function ProposeRole(props: { perms: PickPerm[]; templates: TemplateOption[]; entities: [string, string][]; defaultEntity?: string; correlationId: string }) {
  return (
    <ActionDialog
      label="Propose new role"
      title="Propose new role"
      description="A new role grants nothing until someone is assigned it. Assigning a High or Critical role always needs an independent approver."
      action={proposeRoleAction}
      hidden={{ correlation_id: props.correlationId }}
      submitLabel="Create role"
      tone="accent"
      variant="drawer"
      refreshOnClose
      renderTrigger={(open) => (
        <button type="button" onClick={open} data-testid="ra-propose" className={cn("inline-flex h-[38px] items-center gap-[9px] rounded-[8px] px-[18px] text-[12.5px] font-semibold transition-[filter]", GOLD)}>
          <Plus className="h-[16px] w-[16px]" strokeWidth={2.2} aria-hidden />
          Propose new role
        </button>
      )}
    >
      <ProposeFields perms={props.perms} templates={props.templates} entities={props.entities} defaultEntity={props.defaultEntity} />
    </ActionDialog>
  );
}

// ── propose change (drawer footer, gold) ─────────────────────────────────────

export type ChangeRole = {
  id: string;
  name: string;
  code: string;
  version: number;
  active: boolean;
  template: string | null;
  bundles: { id: string; code: string; actions: string[]; version: number; template: boolean }[];
};

function ChangeFields({ role, perms, entities, defaultEntity }: { role: ChangeRole; perms: PickPerm[]; entities: [string, string][]; defaultEntity?: string }) {
  const editable = role.bundles.filter((b) => !b.template);
  const locked = role.bundles.filter((b) => b.template);
  const [bundleId, setBundleId] = useState(editable[0]?.id ?? "");
  const bundle = editable.find((b) => b.id === bundleId);
  const [remove, setRemove] = useState(false);
  return (
    <>
      <input type="hidden" name="current_name" value={role.name} />
      <input type="hidden" name="current_status" value={role.active ? "ACTIVE" : "RETIRED"} />
      <input type="hidden" name="bundle_id" value={bundle?.id ?? ""} />
      <input type="hidden" name="bundle_version" value={bundle?.version ?? ""} />
      <input type="hidden" name="bundle_editable" value="1" />
      <input type="hidden" name="current_actions" value={(bundle?.actions ?? []).join(" ")} />

      <div>
        <label htmlFor="ra-cname" className={LABEL}>
          Role name
        </label>
        <input id="ra-cname" name="role_name" defaultValue={role.name} className={FIELD} autoComplete="off" />
        <p className={HINT}>
          Code <span className="font-mono">{role.code}</span> stays the same.
        </p>
      </div>

      <fieldset>
        <legend className={LABEL}>Status</legend>
        <div className="space-y-1.5 text-[13px] text-slate-700 dark:text-slate-200">
          <label className="flex items-start gap-2">
            <input type="radio" name="status" value="ACTIVE" defaultChecked={role.active} className="mt-0.5 h-4 w-4" />
            <span>Active</span>
          </label>
          <label className="flex items-start gap-2">
            <input type="radio" name="status" value="RETIRED" defaultChecked={!role.active} className="mt-0.5 h-4 w-4" />
            <span>
              Retired <span className="text-slate-500">— grants nothing to anyone. Holders keep their assignment, so reactivating gives their access back.</span>
            </span>
          </label>
        </div>
      </fieldset>

      <div>
        <p className={LABEL}>Permissions</p>
        {locked.length > 0 && (
          <p className="mb-2 rounded-lg bg-slate-50 px-3 py-2 text-[12px] text-slate-600 dark:bg-slate-800/60 dark:text-slate-300">
            {locked.map((b) => `${b.actions.length}`).join(" + ")} permission(s) come from template {role.template ?? ""} and change only when ZoikoSuite upgrades it.
            {editable.length === 0 ? " Anything you tick below is added as an extra set." : ""}
          </p>
        )}
        {editable.length > 1 && (
          <select aria-label="Permission set" value={bundleId} onChange={(e) => setBundleId(e.currentTarget.value)} className={cn(FIELD, "mb-2")}>
            {editable.map((b) => (
              <option key={b.id} value={b.id}>
                Set {b.code} ({b.actions.length})
              </option>
            ))}
          </select>
        )}
        <PermissionPicker key={bundleId || "new"} perms={perms} initial={bundle?.actions ?? []} disabled={remove} />
        {bundle && (
          <label className="mt-2 flex items-center gap-2 text-[13px] text-rose-700 dark:text-rose-300">
            <input type="checkbox" name="remove_bundle" checked={remove} onChange={(e) => setRemove(e.currentTarget.checked)} className="h-4 w-4 rounded border-slate-300" />
            Remove this permission set from the role
          </label>
        )}
      </div>

      <EntityField entities={entities} defaultEntity={defaultEntity} hint="You need the role-management grant on this entity." />
    </>
  );
}

export function ProposeChange({ role, perms, entities, defaultEntity }: { role: ChangeRole; perms: PickPerm[]; entities: [string, string][]; defaultEntity?: string }) {
  return (
    <ActionDialog
      label="Propose change"
      title={`Change ${role.name}`}
      description="Saved changes reach the authorization service first. If it cannot confirm, nothing changes. If someone else changed this role meanwhile, you are asked to reload."
      action={changeRoleAction}
      hidden={{ role_id: role.id, role_version: role.version }}
      submitLabel="Save change"
      tone="accent"
      variant="drawer"
      refreshOnClose
      renderTrigger={(open) => (
        <button type="button" onClick={open} data-testid="ra-change" className={cn("inline-flex h-[33px] flex-1 items-center justify-center gap-[8px] rounded-[7px] text-[11.5px] font-semibold transition-[filter]", GOLD)}>
          <PencilLine className="h-[13px] w-[13px]" aria-hidden /> Propose change
        </button>
      )}
    >
      <ChangeFields role={role} perms={perms} entities={entities} defaultEntity={defaultEntity} />
    </ActionDialog>
  );
}

// ── access reviews ───────────────────────────────────────────────────────────

/** "Decide" on a review row (the reader's own items only). Clicks stay inside: the row behind it is a link. */
export function DecideReview({ item, label, correlationId }: { item: { campaignId: string; itemId: string; entity: string }; label: string; correlationId: string }) {
  const id = useId();
  return (
    <span onClick={(e) => e.stopPropagation()} className="inline-flex">
      <ActionDialog
        label="Decide"
        title="Decide this access"
        description={label}
        action={decideReviewAction}
        hidden={{ campaign_id: item.campaignId, item_id: item.itemId, legal_entity_id: item.entity, correlation_id: correlationId }}
        submitLabel="Record decision"
        tone="primary"
        refreshOnClose
        renderTrigger={(open) => (
          <button type="button" onClick={open} data-testid="ra-decide" className="inline-flex h-[26px] items-center gap-1 rounded-[6px] bg-[#173f6e] px-[10px] text-[10.5px] font-semibold text-white hover:bg-[#1d4f86] dark:bg-blue-600">
            <CheckCircle2 className="h-3 w-3" aria-hidden /> Decide
          </button>
        )}
      >
        <fieldset>
          <legend className={LABEL}>
            Should this person keep this access? <Req />
          </legend>
          <div className="space-y-1.5 text-[13px] text-slate-700 dark:text-slate-200">
            <label className="flex items-start gap-2">
              <input type="radio" name="decision" value="KEEP" required className="mt-0.5 h-4 w-4" /> <span>Keep it — they still need it</span>
            </label>
            <label className="flex items-start gap-2">
              <input type="radio" name="decision" value="REVOKE" className="mt-0.5 h-4 w-4" /> <span>Remove it — the grant ends now</span>
            </label>
            <label className="flex items-start gap-2">
              <input type="radio" name="decision" value="ESCALATE" className="mt-0.5 h-4 w-4" /> <span>Escalate — I cannot judge this one</span>
            </label>
          </div>
        </fieldset>
        <div>
          <label htmlFor={id} className={LABEL}>
            Reason <Req />
          </label>
          <textarea id={id} name="reason" required rows={3} placeholder="e.g. Still approves supplier invoices for the UK entity" className={cn(FIELD, "h-auto py-2")} />
          <p className={HINT}>Kept as evidence with the decision.</p>
        </div>
      </ActionDialog>
    </span>
  );
}

function PersonSelect({ name, required, people, me, children }: { name: string; required?: boolean; people: [string, string][]; me: string; children?: ReactNode }) {
  return people.length > 0 ? (
    <select name={name} required={required} defaultValue={required ? me : ""} className={FIELD}>
      {children}
      {people.map(([v, n]) => (
        <option key={v} value={v}>
          {v === me ? `${n} (me)` : n}
        </option>
      ))}
    </select>
  ) : (
    <input name={name} required={required} defaultValue={required ? me : ""} placeholder="Principal ID" className={FIELD} />
  );
}

/** Every role, only privileged ones, or the holders of one role. */
function ReviewScope({ roles, defaultRole }: { roles: [string, string][]; defaultRole?: string }) {
  const [scope, setScope] = useState<"PERIODIC" | "PRIVILEGED" | "ROLE">("PERIODIC");
  const options: [typeof scope, string][] = [
    ["PERIODIC", "Every role"],
    ["PRIVILEGED", "Only privileged roles (High and Critical)"],
    ...(roles.length ? ([["ROLE", "One role"]] as [typeof scope, string][]) : []),
  ];
  return (
    <fieldset>
      <legend className={LABEL}>What to review</legend>
      <div className="space-y-1.5 text-[13px] text-slate-700 dark:text-slate-200">
        {options.map(([v, label]) => (
          <label key={v} className="flex items-start gap-2">
            <input type="radio" name="review_type" value={v} checked={scope === v} onChange={() => setScope(v)} className="mt-0.5 h-4 w-4" /> <span>{label}</span>
          </label>
        ))}
      </div>
      {scope === "ROLE" && (
        <select name="role_id" required aria-label="Role to review" defaultValue={defaultRole && roles.some(([id]) => id === defaultRole) ? defaultRole : ""} className={cn(FIELD, "mt-2")}>
          <option value="" disabled>
            Choose a role
          </option>
          {roles.map(([id, name]) => (
            <option key={id} value={id}>
              {name}
            </option>
          ))}
        </select>
      )}
    </fieldset>
  );
}

export function StartReview({
  entities,
  defaultEntity,
  people,
  me,
  roles,
  defaultRole,
  correlationId,
}: {
  entities: [string, string][];
  defaultEntity?: string;
  people: [string, string][];
  me: string;
  /** Roles a review can be narrowed to (catalogue roles only: the service reviews what it defined). */
  roles: [string, string][];
  defaultRole?: string;
  correlationId: string;
}) {
  const [due] = useState(() => new Date(Date.now() + 14 * 86_400_000).toISOString().slice(0, 10));
  return (
    <ActionDialog
      label="Start a review"
      title="Start an access review"
      description="Everyone holding a role in the entity is listed for a reviewer to confirm (keep) or remove. Nobody reviews their own access."
      action={startReviewAction}
      hidden={{ correlation_id: correlationId }}
      submitLabel="Start review"
      tone="primary"
      variant="drawer"
      refreshOnClose
      renderTrigger={(open) => (
        <button type="button" onClick={open} data-testid="ra-start-review" className={cn("inline-flex h-[30px] shrink-0 items-center gap-[6px] rounded-[7px] px-[10px] text-[11px] font-semibold", OUTLINE)}>
          <CalendarPlus className="h-[13px] w-[13px]" aria-hidden /> Start a review
        </button>
      )}
    >
      <div>
        <label htmlFor="ra-rname" className={LABEL}>
          Name <Req />
        </label>
        <input id="ra-rname" name="name" required placeholder="e.g. Q4 finance access review" className={FIELD} autoComplete="off" />
      </div>
      <ReviewScope roles={roles} defaultRole={defaultRole} />
      <EntityField entities={entities} defaultEntity={defaultEntity} label="Legal entity to review" />
      <div>
        <label className={LABEL}>
          Reviewer <Req />
        </label>
        <PersonSelect name="reviewer" required people={people} me={me} />
      </div>
      <div>
        <label className={LABEL}>
          Backup reviewer <span className="font-normal text-slate-400">(reviews the reviewer&apos;s own access)</span>
        </label>
        <PersonSelect name="backup_reviewer" people={people} me={me}>
          <option value="">None</option>
        </PersonSelect>
      </div>
      <div>
        <label htmlFor="ra-due" className={LABEL}>
          Due by <Req />
        </label>
        <input id="ra-due" type="date" name="due" required defaultValue={due} suppressHydrationWarning className={FIELD} />
      </div>
    </ActionDialog>
  );
}
