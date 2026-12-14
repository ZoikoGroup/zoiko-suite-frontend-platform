"use client";

// "Verify integrity": re-checks the whole hash chain, across every tenant, in
// sequence order, and reports the verdict beside the button. The service answers
// only a verdict and a count, never another tenant's rows.

import { useActionState } from "react";
import { Loader2, ShieldAlert, ShieldCheck } from "lucide-react";
import { cn } from "@/lib/utils";
import { verifyChainAction } from "@/app/admin/audit-events/actions";
import { IDLE_VERIFY_STATE } from "@/app/admin/audit-events/state";

export function VerifyChain() {
  const [state, action, pending] = useActionState(verifyChainAction, IDLE_VERIFY_STATE);

  const when = state.verifiedAt ? new Date(state.verifiedAt).toISOString().slice(11, 19) + " UTC" : null;
  const short =
    state.status === "verified"
      ? `Chain intact · ${state.checkedEvents?.toLocaleString("en-GB")} events checked${when ? ` · ${when}` : ""}`
      : state.status === "compromised"
        ? `Chain broken · stopped at ${state.checkedEvents?.toLocaleString("en-GB")}${when ? ` · ${when}` : ""}`
        : state.status === "error"
          ? "Could not verify"
          : null;

  return (
    <form action={action} className="flex flex-wrap items-center gap-2.5">
      {short && (
        <span
          role="status"
          title={state.message}
          className={cn(
            "inline-flex items-center gap-1.5 text-[12.5px] font-medium",
            state.status === "verified" && "text-emerald-700 dark:text-emerald-400",
            state.status === "compromised" && "text-rose-700 dark:text-rose-400",
            state.status === "error" && "text-amber-700 dark:text-amber-400",
          )}
        >
          {state.status === "verified" ? <ShieldCheck className="h-4 w-4" /> : <ShieldAlert className="h-4 w-4" />}
          {short}
        </span>
      )}
      <button
        type="submit"
        disabled={pending}
        className="inline-flex h-10 items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-4 text-sm font-medium text-navy-900 transition-colors hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-60 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
      >
        {pending ? <Loader2 className="h-4 w-4 animate-spin" /> : <ShieldCheck className="h-4 w-4" />}
        {pending ? "Verifying…" : "Verify integrity"}
      </button>
    </form>
  );
}
