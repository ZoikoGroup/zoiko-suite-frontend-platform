"use client";

// The buttons that change something on the Secret Vault page. Each opens the
// shared ActionDialog (a short form in plain words, then a plain result) and
// sends the change through app/admin/secrets/console-actions.ts. The page
// refreshes when the reader closes the result.

import { ArrowUpRight, Plus, RefreshCw } from "lucide-react";
import { ActionDialog } from "@/components/admin/authorization/kit/ActionDialog";
import { FIELD, HINT, LABEL } from "@/components/admin/shared/form";
import { cn } from "@/lib/utils";
import { DATA_CLASSIFICATIONS, SECRET_CLASSES } from "@/lib/api/secret-vault";
import { typeLabel } from "@/lib/secret-vault-console";
import { endLeaseAction, registerSecretAction, requestAccessAction, rotateSecretAction } from "@/app/admin/secrets/console-actions";
import { GOLD, OUTLINE } from "@/components/admin/delegations/console/palette";

const REQ = <span className="text-rose-500">*</span>;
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
            <option value="global">All tenants</option>
          </select>
        </div>
      </div>
      <div>
        <label htmlFor="sv-value" className={LABEL}>
          Secret value (optional)
        </label>
        <input id="sv-value" name="value" type="password" autoComplete="new-password" spellCheck={false} className={FIELD} />
        <p className={HINT}>You can leave this empty and store it later under Access policies. Until a value is stored, leases cannot be issued.</p>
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

export function RotateButton({ id, path, live, requestId }: { id: string; path: string; live: number; requestId: string }) {
  return (
    <ActionDialog
      label="Rotate now"
      title="Rotate this secret now?"
      description={`The vault replaces the value of ${path} with a new one and ends ${live === 1 ? "its 1 live lease" : `its ${live} live leases`}. Workloads then ask for a fresh lease. This cannot be undone.`}
      action={rotateSecretAction}
      hidden={{ secret_policy_id: id, request_id: requestId }}
      submitLabel="Rotate now"
      refreshOnClose
      renderTrigger={(open) => (
        <button type="button" onClick={open} data-testid="sv-rotate" className={cn("inline-flex h-[42px] flex-1 items-center justify-center gap-[6px] rounded-[8px] text-[12.5px] font-semibold", GOLD)}>
          <RefreshCw className="h-[13px] w-[13px]" strokeWidth={2.4} aria-hidden /> Rotate now
        </button>
      )}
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
