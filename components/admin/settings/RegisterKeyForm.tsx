"use client";

import { useActionState, useState } from "react";
import { Button } from "@/components/ui";
import { ResultBanner } from "@/components/admin/shared";
import { FIELD, HINT, LABEL, OPTIONAL } from "@/components/admin/shared/form";
import { SETTING_VALUE_TYPES } from "@/lib/api/configuration";
import { registerKey } from "@/app/admin/settings/actions";
import { IDLE_REGISTER_STATE, type RegisterKeyState } from "@/app/admin/settings/state";

const TYPE_LABEL: Record<string, string> = {
  STRING: "Text",
  INTEGER: "Whole number",
  DECIMAL: "Number with decimals",
  BOOLEAN: "Yes / no",
  STRUCTURED: "Structured (JSON object)",
};

/**
 * Declares a new low-risk key, so the forms on this page can set it. Every
 * feature and setting must be declared once (type, safety class, scopes) before
 * the service accepts a value for it; without this the forms could only change
 * keys someone had declared through the API.
 */
export function RegisterKeyForm() {
  const [state, action, pending] = useActionState<RegisterKeyState, FormData>(registerKey, IDLE_REGISTER_STATE);
  const [kind, setKind] = useState<"flag" | "setting">("flag");

  return (
    <form action={action} className="space-y-4" data-testid="register-key">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div>
          <label htmlFor="register_key" className={LABEL}>
            Name
          </label>
          <input id="register_key" name="key" required placeholder="payroll.parallel_run" className={FIELD} autoComplete="off" />
          <p className={HINT}>Dotted lower-case name the services will ask for, e.g. payroll.cutoff_hour.</p>
        </div>
        <div>
          <label htmlFor="register_kind" className={LABEL}>
            What it is
          </label>
          <select
            id="register_kind"
            name="kind"
            value={kind}
            onChange={(e) => setKind(e.target.value === "setting" ? "setting" : "flag")}
            className={FIELD}
          >
            <option value="flag">A feature that is switched on or off</option>
            <option value="setting">A setting that holds a value</option>
          </select>
        </div>
        {kind === "setting" && (
          <div>
            <label htmlFor="register_type" className={LABEL}>
              Kind of value
            </label>
            <select id="register_type" name="value_type" defaultValue="STRING" className={FIELD}>
              {SETTING_VALUE_TYPES.map((t) => (
                <option key={t} value={t}>
                  {TYPE_LABEL[t] ?? t}
                </option>
              ))}
            </select>
          </div>
        )}
        <div>
          <label htmlFor="register_safety" className={LABEL}>
            How much it can affect
          </label>
          <select id="register_safety" name="safety_class" defaultValue="S1" className={FIELD}>
            <option value="S0">S0 — cosmetic only</option>
            <option value="S1">S1 — operational, low risk</option>
          </select>
          <p className={HINT}>
            Keys that change tenant behaviour, money, security or privacy (S2/S3) are declared and changed only through an approved change set,
            not from this page.
          </p>
        </div>
        <div>
          <label htmlFor="register_owner" className={LABEL}>
            Owning team <span className={OPTIONAL}>(optional)</span>
          </label>
          <input id="register_owner" name="owner" placeholder="payroll" className={FIELD} autoComplete="off" />
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" loading={pending} size="sm">
          {pending ? "Registering…" : "Register"}
        </Button>
        <p className="text-xs text-slate-400 dark:text-slate-500">Registered once, then set on or off, or given values, with the forms above.</p>
      </div>
      {state.status !== "idle" && (
        <ResultBanner tone={state.status === "created" ? "success" : "error"} message={state.message} testId="register-key-result" />
      )}
    </form>
  );
}
