"use client";

import { useActionState } from "react";
import { ToggleLeft, ToggleRight } from "lucide-react";
import { toggleFlag } from "@/app/admin/settings/actions";
import { IDLE_STATE, type FlagActionState } from "@/app/admin/settings/state";

/**
 * One row's on/off switch. The row's scope travels with it (writing the flip
 * back without a tenant would move an organisation's own setting to the
 * environment-wide default), and the service's verdict is shown under the
 * button: a refused toggle used to look exactly like one that did nothing.
 */
export function FlagToggle({
  flagKey,
  environment,
  enabled,
  rolloutPercentage,
  tenantScoped,
}: {
  flagKey: string;
  environment: string;
  enabled: boolean;
  rolloutPercentage: number;
  tenantScoped: boolean;
}) {
  const [state, action, pending] = useActionState<FlagActionState, FormData>(toggleFlag, IDLE_STATE);
  return (
    <form action={action}>
      <input type="hidden" name="key" value={flagKey} />
      <input type="hidden" name="environment" value={environment} />
      <input type="hidden" name="rollout_percentage" value={rolloutPercentage} />
      <input type="hidden" name="next_enabled" value={String(!enabled)} />
      <input type="hidden" name="tenant_scoped" value={String(tenantScoped)} />
      <button
        type="submit"
        disabled={pending}
        className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium text-slate-600 transition-colors hover:bg-slate-100 hover:text-navy-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-navy-500 disabled:opacity-60 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-slate-100"
        aria-label={`Switch ${enabled ? "off" : "on"} ${flagKey} in ${environment}`}
      >
        {enabled ? <ToggleRight className="h-4 w-4 text-emerald-600 dark:text-emerald-400" /> : <ToggleLeft className="h-4 w-4" />}
        {pending ? "Saving…" : enabled ? "Switch off" : "Switch on"}
      </button>
      {state.status === "error" && (
        <p role="alert" data-testid="flag-toggle-error" className="mt-1 max-w-[18rem] text-xs leading-snug text-rose-700 dark:text-rose-300">
          {state.message}
        </p>
      )}
    </form>
  );
}
