"use client";

// Raise a compliance exception case (exception-escalation-svc) through
// app/admin/compliance/exception-actions.ts. The type and the linked record
// type are the service's own values; the legal entity and author are the
// session's. The service (backend main, Doc 04 §13.1) keeps no jurisdiction or
// description, so neither is asked for.

import { useActionState } from "react";
import { Button } from "@/components/ui";
import { FIELD, HINT, LABEL, OPTIONAL } from "@/components/admin/shared/form";
import { createExceptionAction } from "@/app/admin/compliance/exception-actions";
import {
  EXCEPTION_SEVERITIES,
  IDLE_EXCEPTION_STATE,
  type ExceptionCreateState,
} from "@/app/admin/compliance/exception-state";
// exception-escalation-svc's own ExceptionType and LinkedObjectType values; it
// refuses anything else.
import { CASE_TYPES, LINKED_TYPES } from "@/lib/my-work-exceptions";
import { RecordRows, WriteFeedback } from "@/components/admin/tax/TaxRuleForms";

export function CreateExceptionForm() {
  const [state, action, pending] = useActionState<ExceptionCreateState, FormData>(createExceptionAction, IDLE_EXCEPTION_STATE);
  const c = state.record;

  return (
    <div className="space-y-3 rounded-lg border border-slate-200 bg-slate-50/70 p-4 dark:border-slate-800 dark:bg-slate-800/40">
      <h4 className="text-sm font-semibold text-slate-800 dark:text-slate-200">Raise a compliance exception</h4>
      <form action={action} className="space-y-3">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <div>
            <label htmlFor="exc-type" className={LABEL}>Exception type</label>
            <select id="exc-type" name="exception_type" required defaultValue="" className={FIELD}>
              <option value="" disabled>Select a type</option>
              {CASE_TYPES.map(([value, title]) => <option key={value} value={value}>{title}</option>)}
            </select>
          </div>
          <div>
            <label htmlFor="exc-severity" className={LABEL}>Severity</label>
            <select id="exc-severity" name="severity_level" required defaultValue="" className={FIELD}>
              <option value="" disabled>Select a severity</option>
              {EXCEPTION_SEVERITIES.map((s) => <option key={s} value={s}>{s}</option>)}
            </select>
          </div>
          <div>
            <label htmlFor="exc-role" className={LABEL}>Assign to role <span className={OPTIONAL}>(optional)</span></label>
            <input id="exc-role" name="assigned_to_role" className={FIELD} autoComplete="off" />
          </div>
          <div>
            <label htmlFor="exc-linked-type" className={LABEL}>Linked record type</label>
            <select id="exc-linked-type" name="linked_object_type" required defaultValue="" className={FIELD}>
              <option value="" disabled>Select a record type</option>
              {LINKED_TYPES.map(([value, title]) => <option key={value} value={value}>{title}</option>)}
            </select>
          </div>
          <div className="sm:col-span-2">
            <label htmlFor="exc-linked-id" className={LABEL}>Linked record ID</label>
            <input id="exc-linked-id" name="linked_object_id" required className={FIELD} autoComplete="off" />
          </div>
        </div>
        <p className={HINT}>The case opens OPEN, attributed to you; another principal resolves it.</p>
        <Button type="submit" size="sm" loading={pending} disabled={pending}>
          {pending ? "Raising…" : "Raise exception"}
        </Button>
      </form>
      <WriteFeedback state={state}>
        {c && (
          <RecordRows
            rows={[
              ["Case ID", c.exception_case_id],
              ["Type", c.exception_type],
              ["Severity", c.severity_level],
              ["Linked", `${c.linked_object_type} ${c.linked_object_id}`],
              ["Status", c.case_status],
            ]}
          />
        )}
      </WriteFeedback>
    </div>
  );
}
