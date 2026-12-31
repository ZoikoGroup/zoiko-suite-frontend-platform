"use client";

// Every command on the Feature Flags & Configuration console opens one of these
// dialogs (ActionDialog: form → result; refusals stay beside the form). The
// server actions are in app/admin/settings/console-actions.ts; the service
// decides.

import type { ReactNode } from "react";
import {
  Archive,
  CheckCircle2,
  FilePlus2,
  FlaskConical,
  GitPullRequestArrow,
  Layers,
  OctagonX,
  Play,
  Rocket,
  Search,
  Siren,
  ToggleRight,
  Trash2,
  Undo2,
  XCircle,
} from "lucide-react";
import { ActionDialog } from "@/components/admin/authorization/kit/ActionDialog";
import { FIELD, LABEL } from "@/components/admin/shared/form";
import {
  activateChangeAction,
  activateEmergencyAction,
  decideChangeAction,
  emergencyAction,
  evaluateAction,
  killSwitchAction,
  overrideAction,
  proposeChangeAction,
  publishAction,
  registerKeyAction,
  releasePlanAction,
  removalAction,
  resolveAction,
  retireAction,
  retrospectiveAction,
  rollbackChangeAction,
  setFlagAction,
  setValueAction,
} from "@/app/admin/settings/console-actions";

const ENVS = ["staging", "production", "dev", "local"];
const ic = "h-4 w-4";

function Field({ label, children, hint }: { label: string; children: ReactNode; hint?: string }) {
  return (
    <label className="block">
      <span className={LABEL}>{label}</span>
      {children}
      {hint && <span className="mt-1 block text-[11px] text-slate-500 dark:text-slate-400">{hint}</span>}
    </label>
  );
}

function Env({ value }: { value?: string }) {
  return (
    <Field label="Environment">
      <select name="environment" defaultValue={value ?? "staging"} className={FIELD}>
        {ENVS.map((e) => (
          <option key={e} value={e}>
            {e}
          </option>
        ))}
      </select>
    </Field>
  );
}

function Scope({ value, allowGlobal = true }: { value?: "tenant" | "global"; allowGlobal?: boolean }) {
  return (
    <Field label="Applies to">
      <select name="scope" defaultValue={value ?? "tenant"} className={FIELD}>
        <option value="tenant">Your organisation</option>
        {allowGlobal && <option value="global">Everyone in the environment (default)</option>}
      </select>
    </Field>
  );
}

function OnOff({ name = "enabled", value = true, label = "State" }: { name?: string; value?: boolean; label?: string }) {
  return (
    <Field label={label}>
      <select name={name} defaultValue={String(value)} className={FIELD}>
        <option value="true">On</option>
        <option value="false">Off</option>
      </select>
    </Field>
  );
}

function Percent({ name = "rollout", value = 100, label = "Share of subjects (%)" }: { name?: string; value?: number; label?: string }) {
  return (
    <Field label={label}>
      <input name={name} type="number" min={0} max={100} defaultValue={value} className={FIELD} />
    </Field>
  );
}

function Minutes({ value = 60, label = "Ends after (minutes)" }: { value?: number; label?: string }) {
  return (
    <Field label={label}>
      <input name="minutes" type="number" min={1} max={10080} defaultValue={value} className={FIELD} />
    </Field>
  );
}

// ── header commands ─────────────────────────────────────────────────────────

export function RegisterKeyDialog() {
  return (
    <ActionDialog
      label="Register key"
      icon={<FilePlus2 className={ic} />}
      tone="secondary"
      size="md"
      variant="drawer"
      title="Register a feature or setting"
      description="Declare a name once — what it holds, how risky it is and where it may be set — before anyone can give it a value."
      action={registerKeyAction}
      submitLabel="Register"
      refreshOnClose
    >
      <div className="space-y-3">
        <Field label="Name" hint="Dotted lower-case, e.g. payroll.cutoff_hour">
          <input name="key" required className={FIELD} placeholder="payroll.cutoff_hour" autoComplete="off" />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Kind">
            <select name="kind" defaultValue="setting" className={FIELD}>
              <option value="setting">Setting (holds a value)</option>
              <option value="flag">Feature (on / off)</option>
            </select>
          </Field>
          <Field label="Value type (settings)">
            <select name="value_type" defaultValue="INTEGER" className={FIELD}>
              {["INTEGER", "DECIMAL", "STRING", "BOOLEAN", "DURATION", "URI", "STRUCTURED"].map((t) => (
                <option key={t}>{t}</option>
              ))}
            </select>
          </Field>
          <Field label="Safety class">
            <select name="safety_class" defaultValue="S1" className={FIELD}>
              <option value="S0">S0 — cosmetic</option>
              <option value="S1">S1 — operational</option>
              <option value="S2">S2 — material (approval to publish)</option>
              <option value="S3">S3 — critical (approval to publish)</option>
            </select>
          </Field>
          <Field label="Feature class (features)">
            <select name="flag_class" defaultValue="PERMANENT" className={FIELD}>
              {["PERMANENT", "RELEASE", "OPS_KILL_SWITCH", "MIGRATION", "EXPERIMENT", "COMPATIBILITY"].map((t) => (
                <option key={t}>{t}</option>
              ))}
            </select>
          </Field>
          <Field label="If the service is unreachable">
            <select name="fallback_policy" defaultValue="SAFE_DEFAULT" className={FIELD}>
              <option value="SAFE_DEFAULT">Use the safe default</option>
              <option value="USE_CACHED_WITH_MAX_AGE">Use the cached value</option>
              <option value="BLOCK">Block the action</option>
              <option value="DEGRADE">Degrade</option>
            </select>
          </Field>
          <Field label="Sensitivity">
            <select name="sensitivity" defaultValue="INTERNAL" className={FIELD}>
              <option value="PUBLIC_CONFIG">Public</option>
              <option value="INTERNAL">Internal</option>
              <option value="RESTRICTED_METADATA">Restricted</option>
              <option value="SECRET_REFERENCE_ONLY">Secret reference only</option>
            </select>
          </Field>
          <Field label="Owner">
            <input name="owner" className={FIELD} placeholder="payroll" />
          </Field>
          <Field label="Default value (optional)">
            <input name="default_value" className={FIELD} placeholder="e.g. 50" />
          </Field>
          <Field label="Retirement deadline" hint="Required for RELEASE, MIGRATION, EXPERIMENT">
            <input name="retirement_deadline" type="date" className={FIELD} />
          </Field>
          <Field label="Approval reference" hint="Required to publish S2/S3">
            <input name="approval_reference" className={FIELD} placeholder="CAB-2026-77" />
          </Field>
        </div>
        <fieldset>
          <span className={LABEL}>Where it may be set</span>
          <div className="mt-1 flex flex-wrap gap-3 text-[12.5px] text-slate-700 dark:text-slate-200">
            {[
              ["ENVIRONMENT", "Environment"],
              ["SERVICE", "Service"],
              ["TENANT", "Tenant"],
              ["ORG_UNIT", "Org unit"],
              ["USER_PREFERENCE", "User preference (S0/S1)"],
            ].map(([v, l]) => (
              <label key={v} className="inline-flex items-center gap-1.5">
                <input type="checkbox" name="allowed_scopes" value={v} defaultChecked={v === "ENVIRONMENT" || v === "TENANT"} /> {l}
              </label>
            ))}
          </div>
        </fieldset>
        <label className="inline-flex items-center gap-2 text-[12.5px] text-slate-700 dark:text-slate-200">
          <input type="checkbox" name="publish_now" defaultChecked /> Publish now (otherwise it stays a draft)
        </label>
      </div>
    </ActionDialog>
  );
}

export function ProposeChangeDialog({ keyName, isFlag, material }: { keyName?: string; isFlag?: boolean; material?: boolean }) {
  return (
    <ActionDialog
      label={keyName ? "Propose change" : "Propose change"}
      icon={<GitPullRequestArrow className={ic} />}
      tone={keyName ? "secondary" : "accent"}
      size="md"
      variant="drawer"
      title="Propose a governed change"
      description="A change set is checked now and again at activation. C2/C3 need a second person's approval; material (S2/S3) keys change only this way."
      action={proposeChangeAction}
      submitLabel="Propose"
      refreshOnClose
    >
      <div className="space-y-3">
        <Field label="Key">
          <input name="key" required defaultValue={keyName} className={FIELD} placeholder="payroll.pay_limit" autoComplete="off" />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Change class">
            <select name="change_class" defaultValue={material ? "C2" : "C1"} className={FIELD}>
              <option value="C0">C0 — cosmetic</option>
              <option value="C1">C1 — operational</option>
              <option value="C2">C2 — material (second approver)</option>
              <option value="C3">C3 — critical (second approver)</option>
            </select>
          </Field>
          <Env />
          <Scope />
        </div>
        {isFlag === undefined ? (
          <div className="grid grid-cols-3 gap-3">
            <Field label="New value (settings)">
              <input name="value" className={FIELD} placeholder="e.g. 5000" />
            </Field>
            <OnOff label="State (features)" />
            <Percent />
          </div>
        ) : isFlag ? (
          <div className="grid grid-cols-2 gap-3">
            <OnOff />
            <Percent />
          </div>
        ) : (
          <Field label="New value">
            <input name="value" required className={FIELD} />
          </Field>
        )}
      </div>
    </ActionDialog>
  );
}

export function ResolveDialog() {
  return (
    <ActionDialog
      label="Resolve a key"
      icon={<Search className={ic} />}
      tone="secondary"
      size="md"
      title="What would a service read?"
      description="Resolves keys against the environment's latest snapshot, applying every layer, exactly as a service would for you."
      action={resolveAction}
      submitLabel="Resolve"
    >
      <div className="space-y-3">
        <Field label="Keys" hint="Comma-separated; empty = every key in the snapshot">
          <input name="keys" className={FIELD} placeholder="payroll.cutoff_hour, payroll.new_ui" />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Env />
          <Scope />
        </div>
      </div>
    </ActionDialog>
  );
}

export function EmergencyDialog({ keyName, isFlag }: { keyName?: string; isFlag?: boolean }) {
  return (
    <ActionDialog
      label="Emergency change"
      icon={<Siren className={ic} />}
      tone="danger"
      size={keyName ? "sm" : "md"}
      variant="drawer"
      title="Break-glass emergency change"
      description="For material (S2/S3) keys only. Time-boxed: it reverts by itself at expiry and then needs a recorded retrospective."
      action={emergencyAction}
      submitLabel="Record"
      refreshOnClose
    >
      <div className="space-y-3">
        <Field label="Key">
          <input name="key" required defaultValue={keyName} className={FIELD} autoComplete="off" />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Env />
          <Scope />
          {isFlag ? (
            <>
              <OnOff />
              <Percent />
            </>
          ) : (
            <Field label="Emergency value">
              <input name="value" required className={FIELD} />
            </Field>
          )}
          <Minutes />
          <Field label="Incident">
            <input name="incident_id" required className={FIELD} placeholder="INC-2026-311" />
          </Field>
        </div>
        <Field label="Reason">
          <input name="reason" required className={FIELD} placeholder="What is broken and why this value fixes it" />
        </Field>
      </div>
    </ActionDialog>
  );
}

// ── definition drawer ───────────────────────────────────────────────────────

export function PublishDialog({ keyName, material, lifecycle }: { keyName: string; material: boolean; lifecycle: "published" | "deprecated" | "retired" }) {
  const words = { published: ["Publish", Rocket], deprecated: ["Deprecate", Archive], retired: ["Retire", Trash2] } as const;
  const [label, Icon] = words[lifecycle];
  return (
    <ActionDialog
      label={label}
      icon={<Icon className={ic} />}
      tone={lifecycle === "published" ? "accent" : lifecycle === "retired" ? "danger" : "secondary"}
      title={`${label} ${keyName}`}
      description={
        lifecycle === "published"
          ? "Copies the declaration into a new immutable version; every write and read is checked against it from now on."
          : lifecycle === "deprecated"
            ? "Marks the key as on its way out. It still works."
            : "Retires the declaration: no further values can be written."
      }
      action={publishAction}
      hidden={{ key: keyName, lifecycle }}
      submitLabel={label}
      refreshOnClose
    >
      {lifecycle === "published" && material && (
        <Field label="Approval reference" hint="S2/S3 keys are published only against an approval">
          <input name="approval_reference" required className={FIELD} placeholder="CAB-2026-77" />
        </Field>
      )}
    </ActionDialog>
  );
}

// ── flag drawer ─────────────────────────────────────────────────────────────

type FlagCtx = { keyName: string; environment: string; scope: "tenant" | "global" };

export function SetFlagDialog({ keyName, environment, scope, enabled, rollout }: FlagCtx & { enabled: boolean; rollout: number }) {
  return (
    <ActionDialog
      label="Set state"
      icon={<ToggleRight className={ic} />}
      tone="accent"
      title={`Switch ${keyName}`}
      description="Records a new state; the previous one is kept as history. S2/S3 features change only through a change set."
      action={setFlagAction}
      hidden={{ key: keyName }}
      submitLabel="Save"
      refreshOnClose
    >
      <div className="grid grid-cols-2 gap-3">
        <Env value={environment} />
        <Scope value={scope} />
        <OnOff value={enabled} />
        <Percent value={rollout} />
      </div>
    </ActionDialog>
  );
}

export function KillSwitchDialog({ keyName, environment, scope }: FlagCtx) {
  return (
    <ActionDialog
      label="Kill switch"
      icon={<OctagonX className={ic} />}
      tone="danger"
      title={`Kill switch for ${keyName}`}
      description="Forces the feature into a safe behaviour at once, for a set time. It cannot set any other value and lifts by itself at expiry."
      action={killSwitchAction}
      hidden={{ key: keyName }}
      submitLabel="Activate kill switch"
      refreshOnClose
    >
      <div className="grid grid-cols-2 gap-3">
        <Env value={environment} />
        <Scope value={scope} />
        <Field label="Safe behaviour">
          <select name="safe_behavior" defaultValue="DISABLE" className={FIELD}>
            <option value="DISABLE">Switch off</option>
            <option value="DEGRADE_ONLY">Hold the rollout at 0%</option>
          </select>
        </Field>
        <Minutes />
        <Field label="Incident (optional)">
          <input name="incident_id" className={FIELD} />
        </Field>
        <Field label="Reason">
          <input name="reason" required className={FIELD} />
        </Field>
      </div>
    </ActionDialog>
  );
}

export function ReleasePlanDialog({ keyName, environment, scope, material }: FlagCtx & { material: boolean }) {
  return (
    <ActionDialog
      label="Release plan"
      icon={<Layers className={ic} />}
      tone="secondary"
      title={`Release plan for ${keyName}`}
      description="Publishes an immutable rollout plan. Material (S2/S3) features may only be all-or-nothing."
      action={releasePlanAction}
      hidden={{ key: keyName }}
      submitLabel="Publish plan"
      refreshOnClose
    >
      <div className="grid grid-cols-2 gap-3">
        <Env value={environment} />
        <Scope value={scope} />
        <Field label="Strategy">
          <select name="strategy" defaultValue={material ? "ALL_OR_NOTHING" : "PERCENTAGE"} className={FIELD}>
            <option value="PERCENTAGE">Percentage</option>
            <option value="ALL_OR_NOTHING">All or nothing</option>
          </select>
        </Field>
        <Percent name="percentage" value={material ? 100 : 25} label="Percentage" />
        <Field label="Only for plans (optional)" hint="Comma-separated, e.g. ENTERPRISE">
          <input name="plans" className={FIELD} />
        </Field>
      </div>
    </ActionDialog>
  );
}

export function EvaluateDialog({ keyName, environment, scope }: FlagCtx) {
  return (
    <ActionDialog
      label="Evaluate"
      icon={<FlaskConical className={ic} />}
      tone="ghost"
      title={`Evaluate ${keyName}`}
      description="Asks the service whether this feature is on for one subject, exactly as a service would — kill switch and release plan included."
      action={evaluateAction}
      hidden={{ key: keyName }}
      submitLabel="Evaluate"
    >
      <div className="grid grid-cols-2 gap-3">
        <Env value={environment} />
        <Scope value={scope} />
        <Field label="Subject" hint="Empty = you">
          <input name="subject" className={FIELD} placeholder="user-123" />
        </Field>
        <Field label="Commercial plan (optional)">
          <input name="plan" className={FIELD} placeholder="ENTERPRISE" />
        </Field>
      </div>
    </ActionDialog>
  );
}

export function RetireDialog({ keyName, environment, scope, enabled, rollout }: FlagCtx & { enabled: boolean; rollout: number }) {
  return (
    <ActionDialog
      label="Retire"
      icon={<Archive className={ic} />}
      tone="danger"
      title={`Retire ${keyName}`}
      description="Pins the final value and reserves the name. Evaluation keeps answering the final value until removal is verified."
      action={retireAction}
      hidden={{ key: keyName }}
      submitLabel="Retire"
      refreshOnClose
    >
      <div className="grid grid-cols-2 gap-3">
        <Env value={environment} />
        <Scope value={scope} />
        <OnOff name="final_enabled" value={enabled} label="Final state" />
        <Percent name="final_rollout" value={rollout} label="Final share (%)" />
      </div>
    </ActionDialog>
  );
}

export function RemovalDialog({ keyName, environment }: { keyName: string; environment: string }) {
  return (
    <ActionDialog
      label="Verify removal"
      icon={<Trash2 className={ic} />}
      tone="secondary"
      title={`Verify ${keyName} is removed`}
      description="Record the consumer scan showing no code still reads this feature. The name becomes reusable."
      action={removalAction}
      hidden={{ key: keyName, environment }}
      submitLabel="Record removal"
      refreshOnClose
    >
      <div className="grid grid-cols-2 gap-3">
        <Field label="Scan">
          <input name="scan" required className={FIELD} placeholder={`grep -r ${keyName} services/`} />
        </Field>
        <Field label="References found">
          <input name="hits" type="number" min={0} defaultValue={0} className={FIELD} />
        </Field>
      </div>
    </ActionDialog>
  );
}

// ── setting drawer ──────────────────────────────────────────────────────────

export function SetValueDialog({ keyName, environment, scope, current }: FlagCtx & { current?: string }) {
  return (
    <ActionDialog
      label="Set value"
      icon={<CheckCircle2 className={ic} />}
      tone="accent"
      title={`Set ${keyName}`}
      description="Records a new value; the previous one is kept as history. S2/S3 settings change only through a change set."
      action={setValueAction}
      hidden={{ key: keyName }}
      submitLabel="Save"
      refreshOnClose
    >
      <div className="grid grid-cols-2 gap-3">
        <Env value={environment} />
        <Scope value={scope} />
        <Field label="Value">
          <input name="value" required defaultValue={current} className={FIELD} />
        </Field>
      </div>
    </ActionDialog>
  );
}

export function OverrideDialog({ keyName, environment }: { keyName: string; environment: string }) {
  return (
    <ActionDialog
      label="Set override"
      icon={<Layers className={ic} />}
      tone="secondary"
      title={`Override ${keyName}`}
      description="Sets a value at one precedence layer. Most specific wins: user preference, org unit, tenant, service, environment."
      action={overrideAction}
      hidden={{ key: keyName }}
      submitLabel="Set override"
      refreshOnClose
    >
      <div className="grid grid-cols-2 gap-3">
        <Env value={environment} />
        <Field label="Layer">
          <select name="layer" defaultValue="tenant" className={FIELD}>
            <option value="environment">Environment (everyone)</option>
            <option value="service">Service</option>
            <option value="tenant">Tenant (your organisation)</option>
            <option value="org_unit">Org unit</option>
            <option value="user_preference">My own preference</option>
          </select>
        </Field>
        <Field label="Service or org unit" hint="Only for those two layers">
          <input name="scope_id" className={FIELD} placeholder="payroll-svc or org-unit id" />
        </Field>
        <Field label="Value">
          <input name="value" required className={FIELD} />
        </Field>
      </div>
    </ActionDialog>
  );
}

// ── change and emergency drawers ────────────────────────────────────────────

export function DecideChangeDialogs({ changeId }: { changeId: string }) {
  return (
    <>
      <ActionDialog
        label="Turn down"
        icon={<XCircle className={ic} />}
        tone="danger"
        title="Turn down this change"
        description="The change stays proposed and cannot be activated until someone approves it."
        action={decideChangeAction}
        hidden={{ change_id: changeId, decision: "reject" }}
        submitLabel="Turn down"
        refreshOnClose
      />
      <ActionDialog
        label="Approve"
        icon={<CheckCircle2 className={ic} />}
        tone="approve"
        title="Approve this change"
        description="Your approval is recorded with the change. It can then be activated."
        action={decideChangeAction}
        hidden={{ change_id: changeId, decision: "approve" }}
        submitLabel="Approve"
        refreshOnClose
      >
        <Field label="Workflow reference (optional)">
          <input name="wfc_reference" className={FIELD} placeholder="WF-2026-55" />
        </Field>
      </ActionDialog>
    </>
  );
}

export function ActivateChangeDialog({ changeId }: { changeId: string }) {
  return (
    <ActionDialog
      label="Activate"
      icon={<Play className={ic} />}
      tone="accent"
      title="Activate this change"
      description="Applies every part, re-checked against today's declarations, and records the before and after snapshots."
      action={activateChangeAction}
      hidden={{ change_id: changeId }}
      submitLabel="Activate"
      refreshOnClose
    />
  );
}

export function RollbackChangeDialog({ changeId }: { changeId: string }) {
  return (
    <ActionDialog
      label="Propose rollback"
      icon={<Undo2 className={ic} />}
      tone="secondary"
      title="Roll this change back"
      description="Proposes the change that restores every value this one wrote. It is approved and activated like any other change; nothing is applied now."
      action={rollbackChangeAction}
      hidden={{ change_id: changeId }}
      submitLabel="Propose rollback"
      refreshOnClose
    />
  );
}

export function ActivateEmergencyDialog({ id }: { id: string }) {
  return (
    <ActionDialog
      label="Activate now"
      icon={<Siren className={ic} />}
      tone="danger"
      title="Activate this emergency change"
      description="Puts the emergency value in force immediately, until its expiry."
      action={activateEmergencyAction}
      hidden={{ emergency_change_id: id }}
      submitLabel="Activate"
      refreshOnClose
    />
  );
}

export function RetrospectiveDialog({ id }: { id: string }) {
  return (
    <ActionDialog
      label="Close retrospective"
      icon={<CheckCircle2 className={ic} />}
      tone="accent"
      title="Record the retrospective"
      description="Names the post-incident review of this break-glass change and closes it."
      action={retrospectiveAction}
      hidden={{ emergency_change_id: id }}
      submitLabel="Close"
      refreshOnClose
    >
      <Field label="Review reference">
        <input name="reference" required className={FIELD} placeholder="PIR-2026-117" />
      </Field>
    </ActionDialog>
  );
}
