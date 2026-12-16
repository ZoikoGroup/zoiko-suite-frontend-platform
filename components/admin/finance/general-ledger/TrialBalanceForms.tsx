"use client";

import { useActionState } from "react";
import { ResultBanner } from "@/components/admin/shared";
import { FIELD, HINT, LABEL, OPTIONAL } from "@/components/admin/shared/form";
import { Button } from "@/components/ui";
import {
  compileTrialBalanceAction,
  validateTrialBalanceAction,
  type TrialBalanceActionState,
} from "@/app/admin/finance/general-ledger/actions";
import { formatDecimal } from "@/lib/decimal";

const IDLE: TrialBalanceActionState = { status: "idle", message: "" };

export function CompileTrialBalanceForm({ entity, period }: { entity?: string; period?: string }) {
  const [state, action, pending] = useActionState(compileTrialBalanceAction, IDLE);
  return (
    <form action={action} className="space-y-3">
      <div className="grid gap-3 md:grid-cols-[1fr_10rem_1fr_auto] md:items-end">
        <div>
          <label htmlFor="tb-entity" className={LABEL}>Legal entity</label>
          <input id="tb-entity" name="entity" required defaultValue={entity ?? ""} placeholder="UUID" autoComplete="off" className={`${FIELD} font-mono text-xs`} />
        </div>
        <div>
          <label htmlFor="tb-period" className={LABEL}>Fiscal period</label>
          <input id="tb-period" name="period" required defaultValue={period ?? ""} placeholder="2026-07" pattern="\d{4}-(0[1-9]|1[0-2])" autoComplete="off" className={FIELD} />
        </div>
        <div>
          <label htmlFor="tb-book" className={LABEL}>
            Book <span className={OPTIONAL}>(blank = every book)</span>
          </label>
          <input id="tb-book" name="book" placeholder="UUID" autoComplete="off" className={`${FIELD} font-mono text-xs`} />
        </div>
        <Button type="submit" loading={pending} disabled={pending}>
          Compile
        </Button>
      </div>
      <p className={HINT}>
        Compiling reads every posted and reversed journal for the entity and period and pins the result to the ledger as it stands now. Each
        compile is a new dataset; none is ever changed afterwards.
      </p>
      {state.status === "error" && <ResultBanner tone="error" message={state.message} />}
    </form>
  );
}

export function ValidateTrialBalanceButton({ snapshotId }: { snapshotId: string }) {
  const [state, action, pending] = useActionState(validateTrialBalanceAction, IDLE);
  return (
    <div className="space-y-3">
      <form action={action}>
        <input type="hidden" name="tb" value={snapshotId} />
        <Button type="submit" size="sm" loading={pending} disabled={pending}>
          Validate against ledger
        </Button>
      </form>
      {state.status === "validated" && <ResultBanner tone="success" message={state.message} />}
      {state.status === "error" && <ResultBanner tone="error" message={state.message} />}
      {state.status === "mismatch" && (
        <ResultBanner tone="warning" message={state.message}>
          {state.differences && state.differences.length > 0 && (
            <table className="mt-2 w-full text-left text-xs">
              <thead>
                <tr className="text-slate-500">
                  <th className="py-1 pr-3 font-medium">Account</th>
                  <th className="py-1 pr-3 text-right font-medium">Dataset net</th>
                  <th className="py-1 pr-3 text-right font-medium">Ledger net</th>
                  <th className="py-1 text-right font-medium">Difference</th>
                </tr>
              </thead>
              <tbody>
                {state.differences.map((d) => (
                  <tr key={d.account_code}>
                    <td className="py-1 pr-3 font-mono">{d.account_code}</td>
                    <td className="py-1 pr-3 text-right tabular-nums">{formatDecimal(d.dataset_net)}</td>
                    <td className="py-1 pr-3 text-right tabular-nums">{formatDecimal(d.ledger_net)}</td>
                    <td className="py-1 text-right font-semibold tabular-nums">{formatDecimal(d.difference_net)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </ResultBanner>
      )}
    </div>
  );
}
