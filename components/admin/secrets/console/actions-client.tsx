"use client";

// The buttons that change something on the Secret Vault page. Each opens the
// shared ActionDialog (a short form in plain words, then a plain result) and
// sends the change through app/admin/secrets/console-actions.ts. The page
// refreshes when the reader closes the result.

import { useActionState, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowUpRight, Eye, EyeOff, LockKeyhole, Plus, RefreshCw, ShieldAlert, UserCog, X } from "lucide-react";
import { ActionDialog } from "@/components/admin/authorization/kit/ActionDialog";
import { FIELD, HINT, LABEL } from "@/components/admin/shared/form";
import { cn } from "@/lib/utils";
import { DATA_CLASSIFICATIONS, SECRET_CLASSES } from "@/lib/api/secret-vault";
import { typeLabel } from "@/lib/secret-vault-console";
import {
  changeAccessAction,
  emergencyRetrievalAction,
  endLeaseAction,
  openExceptionAction,
  registerSecretAction,
  requestAccessAction,
  revokeExceptionAction,
  rotateSecretAction,
  storeValueAction,
} from "@/app/admin/secrets/console-actions";
import { EMERGENCY_IDLE, type EmergencyResult } from "@/app/admin/secrets/state";
import { GOLD, OUTLINE } from "@/components/admin/delegations/console/palette";

const REQ = <span className="text-rose-500">*</span>;
/** The small trigger of a "Needs attention" row. */
const ROW_BTN = cn("inline-flex h-[26px] shrink-0 items-center justify-center gap-[5px] rounded-[6px] px-[9px] text-[11.5px] font-semibold", OUTLINE);
const cap = (s: string) => s.charAt(0) + s.slice(1).toLowerCase();

// ── Register secret (header, gold) ───────────────────────────────────────────

export function RegisterSecretButton() {
  return (
    <ActionDialog
      label="Register secret"
      title="Register a secret"
      description="Name the secret, say which workloads may use it, and (optionally) store its value. The vault switches the rule on straight away."
      action={registerSecretAction}
      submitLabel="Register secret"
      variant="drawer"
      refreshOnClose
      renderTrigger={(open) => (
        <button type="button" onClick={open} data-testid="sv-register" className={cn("inline-flex h-[44px] items-center justify-center gap-[8px] rounded-[8px] px-[18px] text-[13px] font-semibold", GOLD)}>
          <Plus className="h-[15px] w-[15px]" strokeWidth={2.4} aria-hidden /> Register secret
        </button>
      )}
      footnote="The value goes straight to the vault, encrypted. It is never shown again on any page or export."
    >
      <div>
        <label htmlFor="sv-path" className={LABEL}>
          Secret path {REQ}
        </label>
        <input id="sv-path" name="secret_path" required placeholder="payments/prod/processor-credential" autoComplete="off" spellCheck={false} className={cn(FIELD, "font-mono text-[13px]")} />
        <p className={HINT}>Words separated by /. Include prod, staging or dev so the register can show the environment.</p>
      </div>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div>
          <label htmlFor="sv-class" className={LABEL}>
            Kind of secret {REQ}
          </label>
          <select id="sv-class" name="secret_class" required defaultValue="INTEGRATION_TOKEN" className={FIELD}>
            {SECRET_CLASSES.map((c) => (
              <option key={c} value={c}>
                {typeLabel(c)}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor="sv-classification" className={LABEL}>
            Classification {REQ}
          </label>
          <select id="sv-classification" name="data_classification" required defaultValue="RESTRICTED" className={FIELD}>
            {DATA_CLASSIFICATIONS.map((c) => (
              <option key={c} value={c}>
                {cap(c)}
              </option>
            ))}
          </select>
        </div>
      </div>
      <div>
        <label htmlFor="sv-workloads" className={LABEL}>
          Who can use it
        </label>
        <textarea id="sv-workloads" name="workloads" rows={3} placeholder={"payments-svc\nreporting-svc"} spellCheck={false} className={cn(FIELD, "h-auto py-2 font-mono text-[13px]")} />
        <p className={HINT}>One workload or service ID per line. Leave empty to keep it locked: the vault then refuses every request.</p>
      </div>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div>
          <label htmlFor="sv-lease" className={LABEL}>
            One lease lasts {REQ}
          </label>
          <select id="sv-lease" name="lease_minutes" required defaultValue="15" className={FIELD}>
            <option value="5">5 minutes</option>
            <option value="15">15 minutes</option>
            <option value="60">1 hour</option>
            <option value="240">4 hours</option>
            <option value="1440">24 hours</option>
          </select>
        </div>
        <div>
          <label htmlFor="sv-scope" className={LABEL}>
            Applies to {REQ}
          </label>
          <select id="sv-scope" name="scope" required defaultValue="tenant" className={FIELD}>
            <option value="tenant">Your tenant</option>
            <option value="entity">Your legal entity</option>
            <option value="global">All tenants</option>
          </select>
        </div>
      </div>
      <div>
        <label htmlFor="sv-rotate" className={LABEL}>
          Rotate automatically
        </label>
        <select id="sv-rotate" name="rotate_days" defaultValue="0" className={FIELD}>
          <option value="0">Off (rotate by hand)</option>
          <option value="30">Every 30 days</option>
          <option value="60">Every 60 days</option>
          <option value="90">Every 90 days</option>
          <option value="180">Every 180 days</option>
          <option value="365">Every 365 days</option>
        </select>
        <p className={HINT}>The vault then replaces the value on schedule and ends live leases, and the register shows the real due date.</p>
      </div>
      <div>
        <label htmlFor="sv-value" className={LABEL}>
          Secret value (optional)
        </label>
        <input id="sv-value" name="value" type="password" autoComplete="new-password" spellCheck={false} className={FIELD} />
        <p className={HINT}>You can leave this empty and store it later with “Store a value” in the secret’s details. Until a value is stored, leases cannot be issued.</p>
      </div>
    </ActionDialog>
  );
}

// ── Change who can use it (Access pane) ──────────────────────────────────────

const LEASE_CHOICES: [number, string][] = [
  [300, "5 minutes"],
  [900, "15 minutes"],
  [3600, "1 hour"],
  [14_400, "4 hours"],
  [86_400, "24 hours"],
];

export type ChangeAccessTarget = {
  id: string;
  path: string;
  workloads: string[];
  maxLeaseSeconds: number;
  scope: "global" | "tenant" | "entity";
  legalEntityId: string | null;
  rotationSeconds: number | null;
};

export function ChangeAccessButton({ s, compact = false }: { s: ChangeAccessTarget; compact?: boolean }) {
  // A lease length the dialog does not list (set elsewhere) stays choosable as it is.
  const choices = LEASE_CHOICES.some(([n]) => n === s.maxLeaseSeconds) || s.maxLeaseSeconds > 86_400 || s.maxLeaseSeconds < 60
    ? LEASE_CHOICES
    : [...LEASE_CHOICES, [s.maxLeaseSeconds, `Keep ${Math.round(s.maxLeaseSeconds / 60)} minutes`] as [number, string]].sort((a, b) => a[0] - b[0]);
  const current = choices.some(([n]) => n === s.maxLeaseSeconds) ? s.maxLeaseSeconds : 900;
  return (
    <ActionDialog
      label="Change who can use it"
      title="Change who can use this secret"
      description={`Edit the allow list and the lease length of ${s.path}. The vault saves this as a new version of the rule and switches it on; the old version stays in the rule history.`}
      action={changeAccessAction}
      hidden={{
        secret_policy_id: s.id,
        secret_path: s.path,
        scope: s.scope,
        legal_entity_id: s.legalEntityId ?? "",
        rotation_seconds: s.rotationSeconds ? String(s.rotationSeconds) : "",
      }}
      submitLabel="Save and switch on"
      refreshOnClose
      footnote="Workloads removed from the list lose access at their next request. Leases already issued end on their own."
      renderTrigger={(open) =>
        compact ? (
          <button type="button" onClick={open} data-testid="sv-attn-change-access" className={ROW_BTN}>
            <UserCog className="h-[12px] w-[12px]" aria-hidden /> Unlock
          </button>
        ) : (
          <button type="button" onClick={open} data-testid="sv-change-access" className={cn("inline-flex h-[28px] shrink-0 items-center justify-center gap-[5px] rounded-[7px] px-[10px] text-[11.5px] font-semibold", OUTLINE)}>
            <UserCog className="h-[12px] w-[12px]" aria-hidden /> Change who can use it
          </button>
        )
      }
    >
      <div>
        <label htmlFor="sv-ch-workloads" className={LABEL}>
          Who can use it
        </label>
        <textarea
          id="sv-ch-workloads"
          name="workloads"
          rows={4}
          defaultValue={s.workloads.join("\n")}
          placeholder={"payments-svc\nreporting-svc"}
          spellCheck={false}
          className={cn(FIELD, "h-auto py-2 font-mono text-[13px]")}
        />
        <p className={HINT}>One workload or service ID per line. Leave it empty to lock the secret: the vault then refuses every request.</p>
      </div>
      <div>
        <label htmlFor="sv-ch-lease" className={LABEL}>
          One lease lasts {REQ}
        </label>
        <select id="sv-ch-lease" name="lease_seconds" required defaultValue={String(current)} className={FIELD}>
          {choices.map(([n, label]) => (
            <option key={n} value={n}>
              {label}
            </option>
          ))}
        </select>
        {s.rotationSeconds ? <p className={HINT}>Automatic rotation (every {Math.round(s.rotationSeconds / 86_400)} days) carries over to the new rule.</p> : null}
      </div>
    </ActionDialog>
  );
}

// ── Store a value (Details pane) ─────────────────────────────────────────────

export function StoreValueButton({ id, path }: { id: string; path: string }) {
  return (
    <ActionDialog
      label="Store a value"
      title="Store a value for this secret"
      description={`Type the value of ${path}. It goes straight to the vault, encrypted, and replaces any value stored before. Workloads get it only through a short lease.`}
      action={storeValueAction}
      hidden={{ secret_policy_id: id }}
      submitLabel="Store value"
      refreshOnClose
      footnote="The value is never shown again on any page or export. To have the vault make a new value itself, use Rotate now instead."
      renderTrigger={(open) => (
        <button type="button" onClick={open} data-testid="sv-store-value" className={cn("inline-flex h-[26px] shrink-0 items-center justify-center gap-[5px] rounded-[6px] px-[9px] text-[11.5px] font-semibold", OUTLINE)}>
          <LockKeyhole className="h-[12px] w-[12px]" aria-hidden /> Store a value
        </button>
      )}
    >
      <div>
        <label htmlFor="sv-st-value" className={LABEL}>
          Secret value {REQ}
        </label>
        <input id="sv-st-value" name="value" type="password" required autoComplete="new-password" spellCheck={false} className={FIELD} />
      </div>
    </ActionDialog>
  );
}

// ── Request access (details card, outline) ───────────────────────────────────

export function RequestAccessButton({ path, requestId }: { path: string; requestId: string }) {
  return (
    <ActionDialog
      label="Request access"
      title="Request access for yourself"
      description={`Ask the vault for a short lease on ${path}. You get one only if you are on its allow list; the value is never shown here. Either way, the request is recorded.`}
      action={requestAccessAction}
      hidden={{ secret_path: path, request_id: requestId }}
      submitLabel="Ask the vault"
      refreshOnClose
      renderTrigger={(open) => (
        <button type="button" onClick={open} data-testid="sv-request-access" className={cn("inline-flex h-[42px] flex-1 items-center justify-center gap-[5px] rounded-[8px] text-[12.5px] font-semibold", OUTLINE)}>
          Request access <ArrowUpRight className="h-[13px] w-[13px]" aria-hidden />
        </button>
      )}
    />
  );
}

// ── Rotate now (details card, gold) ──────────────────────────────────────────

export function RotateButton({ id, path, live, requestId, compact = false }: { id: string; path: string; live: number; requestId: string; compact?: boolean }) {
  return (
    <ActionDialog
      label="Rotate now"
      title="Rotate this secret now?"
      description={`The vault replaces the value of ${path} with a new one and ends ${live === 1 ? "its 1 live lease" : `its ${live} live leases`}. Workloads then ask for a fresh lease. This cannot be undone.`}
      action={rotateSecretAction}
      hidden={{ secret_policy_id: id, request_id: requestId }}
      submitLabel="Rotate now"
      refreshOnClose
      renderTrigger={(open) =>
        compact ? (
          <button type="button" onClick={open} data-testid="sv-attn-rotate" className={ROW_BTN}>
            <RefreshCw className="h-[12px] w-[12px]" strokeWidth={2.4} aria-hidden /> Rotate
          </button>
        ) : (
          <button type="button" onClick={open} data-testid="sv-rotate" className={cn("inline-flex h-[42px] flex-1 items-center justify-center gap-[6px] rounded-[8px] text-[12.5px] font-semibold", GOLD)}>
            <RefreshCw className="h-[13px] w-[13px]" strokeWidth={2.4} aria-hidden /> Rotate now
          </button>
        )
      }
    />
  );
}

// ── End one lease early ──────────────────────────────────────────────────────

export function EndLeaseButton({ leaseId, path, version }: { leaseId: string; path: string; version?: number }) {
  return (
    <ActionDialog
      label="End"
      title="End this lease now?"
      description={`The workload holding this lease on ${path} loses access straight away and must ask the vault again.`}
      action={endLeaseAction}
      hidden={{ lease_id: leaseId, lease_version: version ? String(version) : "" }}
      submitLabel="End lease"
      refreshOnClose
      renderTrigger={(open) => (
        <button
          type="button"
          onClick={open}
          data-testid="sv-end-lease"
          className="inline-flex h-[24px] items-center rounded-[6px] border border-rose-200 bg-white px-[8px] text-[11px] font-semibold text-rose-700 hover:bg-rose-50 dark:border-rose-500/30 dark:bg-slate-900 dark:text-rose-300"
        >
          End
        </button>
      )}
    />
  );
}

// ── Emergency access (Emergency pane) ────────────────────────────────────────

export function OpenExceptionButton({ path }: { path: string }) {
  return (
    <ActionDialog
      label="Open emergency access"
      title="Open emergency access"
      description={`Records a time-boxed exception for ${path}, with the reason and the incident behind it. While it is open, one person other than you may retrieve the value once.`}
      action={openExceptionAction}
      hidden={{ secret_path: path }}
      submitLabel="Open emergency access"
      refreshOnClose
      footnote="You are recorded as the approver. The vault refuses the retrieval to you."
      renderTrigger={(open) => (
        <button type="button" onClick={open} data-testid="sv-open-exception" className={cn("inline-flex h-[34px] items-center justify-center gap-[6px] rounded-[8px] px-[12px] text-[12px] font-semibold", OUTLINE)}>
          <ShieldAlert className="h-[13px] w-[13px]" aria-hidden /> Open emergency access
        </button>
      )}
    >
      <div>
        <label htmlFor="sv-ex-reason" className={LABEL}>
          Why it is needed {REQ}
        </label>
        <textarea id="sv-ex-reason" name="reason" rows={3} required minLength={10} placeholder="Payments outage: the processor credential must be re-entered by hand at the provider." className={cn(FIELD, "h-auto py-2")} />
      </div>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div>
          <label htmlFor="sv-ex-evidence" className={LABEL}>
            Incident or ticket {REQ}
          </label>
          <input id="sv-ex-evidence" name="evidence_reference" required placeholder="INC-2041" className={FIELD} />
        </div>
        <div>
          <label htmlFor="sv-ex-hours" className={LABEL}>
            Open for {REQ}
          </label>
          <select id="sv-ex-hours" name="hours" required defaultValue="4" className={FIELD}>
            <option value="1">1 hour</option>
            <option value="4">4 hours</option>
            <option value="24">24 hours</option>
            <option value="72">3 days</option>
          </select>
        </div>
      </div>
      <div>
        <label htmlFor="sv-ex-scope" className={LABEL}>
          Applies to
        </label>
        <select id="sv-ex-scope" name="scope" defaultValue="tenant" className={FIELD}>
          <option value="tenant">Your tenant</option>
          <option value="global">All tenants</option>
        </select>
      </div>
    </ActionDialog>
  );
}

export function RevokeExceptionButton({ id, version, path, compact = false }: { id: string; version?: number; path: string; compact?: boolean }) {
  return (
    <ActionDialog
      label="Close"
      title="Close emergency access now?"
      description={`Nobody can retrieve the value of ${path} under this window any more. It stays on record as closed.`}
      action={revokeExceptionAction}
      hidden={{ exception_id: id, record_version: version ? String(version) : "" }}
      submitLabel="Close it"
      refreshOnClose
      renderTrigger={(open) => (
        <button
          type="button"
          onClick={open}
          data-testid={compact ? "sv-attn-close" : "sv-revoke-exception"}
          className={cn(
            "inline-flex items-center rounded-[6px] border border-rose-200 bg-white font-semibold text-rose-700 hover:bg-rose-50 dark:border-rose-500/30 dark:bg-slate-900 dark:text-rose-300",
            compact ? "h-[26px] shrink-0 px-[9px] text-[11.5px]" : "h-[24px] px-[8px] text-[11px]",
          )}
        >
          {compact ? "Close window" : "Close"}
        </button>
      )}
    />
  );
}

/** The retrieval form and its one-time answer. Unmounted on close, which drops the value. */
function RetrievalBody({ id, path, requestId, onClose }: { id: string; path: string; requestId: string; onClose: (retrieved: boolean) => void }) {
  const [state, act, pending] = useActionState<EmergencyResult, FormData>(emergencyRetrievalAction, EMERGENCY_IDLE);
  const [shown, setShown] = useState(false);
  const [copied, setCopied] = useState(false);
  const done = state.status === "done" && state.material !== undefined;
  return (
    <div className="space-y-4">
      {!done ? (
        <form action={act} className="space-y-3">
          <input type="hidden" name="secret_policy_id" value={id} />
          <input type="hidden" name="request_id" value={requestId} />
          <p className="text-[12.5px] leading-[18px] text-slate-600 dark:text-slate-300">
            The vault checks that an emergency window is open for <span className="font-mono">{path}</span> and that you did not open it, records the retrieval with your name and
            reason, and only then releases the value. It is shown here once and is gone when you close this.
          </p>
          <div>
            <label htmlFor="sv-er-reason" className={LABEL}>
              Why you need the value {REQ}
            </label>
            <textarea id="sv-er-reason" name="reason" rows={3} required minLength={10} className={cn(FIELD, "h-auto py-2")} />
          </div>
          {state.status !== "idle" && (
            <p role="alert" className={cn("text-[12.5px]", state.status === "error" ? "text-rose-700 dark:text-rose-300" : "text-amber-700 dark:text-amber-300")}>
              {state.message}
            </p>
          )}
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => onClose(false)} className={cn("h-[38px] rounded-[8px] px-[14px] text-[12.5px] font-semibold", OUTLINE)}>
              Cancel
            </button>
            <button type="submit" disabled={pending} data-testid="sv-er-submit" className={cn("h-[38px] rounded-[8px] px-[14px] text-[12.5px] font-semibold", GOLD)}>
              {pending ? "Asking the vault…" : "Retrieve once"}
            </button>
          </div>
        </form>
      ) : (
        <div className="space-y-3" data-testid="sv-er-result">
          <p className="text-[12.5px] text-emerald-700 dark:text-emerald-300">{state.message}</p>
          <div className="rounded-[8px] border border-amber-300 bg-amber-50 p-3 dark:border-amber-500/40 dark:bg-amber-500/10">
            <p className="text-[11px] font-semibold uppercase tracking-[0.05em] text-amber-800 dark:text-amber-200">Value of {state.path}</p>
            <p data-testid="sv-er-value" className="mt-1 break-all font-mono text-[13px] text-slate-900 dark:text-slate-100">
              {shown ? state.material : "•".repeat(Math.min(24, Math.max(8, state.material?.length ?? 8)))}
            </p>
            <div className="mt-2 flex gap-2">
              <button type="button" onClick={() => setShown((v) => !v)} data-testid="sv-er-reveal" className={cn("inline-flex h-[30px] items-center gap-1 rounded-[6px] px-[10px] text-[12px] font-semibold", OUTLINE)}>
                {shown ? <EyeOff className="h-[13px] w-[13px]" aria-hidden /> : <Eye className="h-[13px] w-[13px]" aria-hidden />} {shown ? "Hide" : "Reveal"}
              </button>
              <button
                type="button"
                onClick={() => {
                  void navigator.clipboard?.writeText(state.material ?? "").then(() => setCopied(true));
                }}
                className={cn("inline-flex h-[30px] items-center rounded-[6px] px-[10px] text-[12px] font-semibold", OUTLINE)}
              >
                {copied ? "Copied" : "Copy"}
              </button>
            </div>
          </div>
          <p className="text-[11.5px] text-slate-500 dark:text-slate-400">Use it for the emergency only. Rotate the secret afterwards so this value stops working.</p>
          <div className="flex justify-end">
            <button type="button" onClick={() => onClose(true)} data-testid="sv-er-close" className={cn("h-[38px] rounded-[8px] px-[14px] text-[12.5px] font-semibold", GOLD)}>
              Done — clear the value
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

/** Break-glass retrieval. The value lives only inside the open dialog. */
export function EmergencyRetrievalButton({ id, path }: { id: string; path: string }) {
  const router = useRouter();
  const [open, setOpen] = useState<string | null>(null);
  const close = (retrieved: boolean) => {
    setOpen(null);
    if (retrieved) router.refresh();
  };
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(crypto.randomUUID())}
        data-testid="sv-emergency-retrieve"
        className="inline-flex h-[34px] items-center justify-center gap-[6px] rounded-[8px] border border-rose-300 bg-white px-[12px] text-[12px] font-semibold text-rose-700 hover:bg-rose-50 dark:border-rose-500/40 dark:bg-slate-900 dark:text-rose-300"
      >
        <ShieldAlert className="h-[13px] w-[13px]" aria-hidden /> Emergency retrieval
      </button>
      {open && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4" role="dialog" aria-modal="true" aria-label="Emergency retrieval">
          <div className="w-full max-w-[520px] rounded-xl bg-white p-5 shadow-2xl dark:bg-slate-900">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-[15px] font-bold text-slate-900 dark:text-white">Emergency retrieval</h2>
              <button type="button" onClick={() => close(true)} aria-label="Close" className="rounded p-1 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800">
                <X className="h-4 w-4" aria-hidden />
              </button>
            </div>
            {/* Keyed per opening: a new request id each time, and closing unmounts the value. */}
            <RetrievalBody key={open} id={id} path={path} requestId={open} onClose={close} />
          </div>
        </div>
      )}
    </>
  );
}
