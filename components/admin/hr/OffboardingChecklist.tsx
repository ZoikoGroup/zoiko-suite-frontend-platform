"use client";

import { useEffect, useState, useTransition } from "react";
import { Badge } from "@/components/ui";
import type {
  ChecklistItemStatus,
  OffboardingChecklist as Checklist,
} from "@/lib/api/hr";
import {
  createChecklistAction,
  loadChecklistAction,
  setChecklistItemAction,
  type ChecklistLoad,
} from "@/app/admin/hr/review-actions";
import { humanizeCode } from "@/lib/humanize";

const TONE: Record<
  ChecklistItemStatus,
  "success" | "warning" | "neutral" | "info"
> = {
  PENDING: "warning",
  IN_PROGRESS: "info",
  COMPLETED: "success",
  WAIVED: "neutral",
};

/** Offboarding checklist for one termination: asset return, access revocation, final pay, exit interview. */
export function OffboardingChecklist({
  employeeId,
  terminationId,
}: {
  employeeId: string;
  terminationId: string;
}) {
  const [checklist, setChecklist] = useState<Checklist | null | undefined>(
    undefined,
  );
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const apply = (r: ChecklistLoad) => {
    if (r.ok) {
      setChecklist(r.checklist);
      setError(null);
    } else {
      setError(r.message);
    }
  };

  useEffect(() => {
    let cancelled = false;
    loadChecklistAction(employeeId).then((r) => {
      if (!cancelled) apply(r);
    });
    return () => {
      cancelled = true;
    };
  }, [employeeId]);

  const items = checklist?.items ?? [];
  const done = items.filter(
    (i) => i.status === "COMPLETED" || i.status === "WAIVED",
  ).length;

  return (
    <div className="space-y-3 bg-slate-50 px-5 py-4 text-sm dark:bg-slate-800/40">
      {error && (
        <p className="rounded-lg bg-rose-50 px-3 py-2 text-rose-700">{error}</p>
      )}
      {checklist === undefined && !error && (
        <p className="text-slate-500">Loading checklist…</p>
      )}

      {checklist === null && (
        <div className="flex items-center justify-between">
          <p className="text-slate-500">
            No offboarding checklist exists for this worker.
          </p>
          <button
            type="button"
            disabled={pending}
            className="rounded-md bg-navy-700 px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-50"
            onClick={() =>
              startTransition(async () =>
                apply(await createChecklistAction(employeeId, terminationId)),
              )
            }
          >
            Create checklist
          </button>
        </div>
      )}

      {checklist && (
        <>
          <p className="text-xs font-semibold text-slate-500">
            {done} of {items.length} items complete
          </p>
          <ul className="divide-y divide-slate-200 dark:divide-slate-700">
            {items.map((i) => (
              <li
                key={i.item_id}
                className="flex flex-wrap items-center justify-between gap-3 py-2"
              >
                <div>
                  <p className="font-semibold">{i.description}</p>
                  <p className="text-xs text-slate-500">
                    {humanizeCode(i.category)}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <Badge tone={TONE[i.status]}>{humanizeCode(i.status)}</Badge>
                  {(i.status === "PENDING" || i.status === "IN_PROGRESS") && (
                    <>
                      {i.status === "PENDING" && (
                        <ItemButton
                          label="Start"
                          disabled={pending}
                          onClick={() =>
                            startTransition(async () =>
                              apply(
                                await setChecklistItemAction(
                                  employeeId,
                                  i.item_id,
                                  "IN_PROGRESS",
                                ),
                              ),
                            )
                          }
                        />
                      )}
                      <ItemButton
                        label="Complete"
                        disabled={pending}
                        onClick={() =>
                          startTransition(async () =>
                            apply(
                              await setChecklistItemAction(
                                employeeId,
                                i.item_id,
                                "COMPLETED",
                              ),
                            ),
                          )
                        }
                      />
                      <ItemButton
                        label="Waive"
                        disabled={pending}
                        onClick={() =>
                          startTransition(async () =>
                            apply(
                              await setChecklistItemAction(
                                employeeId,
                                i.item_id,
                                "WAIVED",
                              ),
                            ),
                          )
                        }
                      />
                    </>
                  )}
                </div>
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}

function ItemButton({
  label,
  onClick,
  disabled,
}: {
  label: string;
  onClick: () => void;
  disabled: boolean;
}) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      className="rounded-md border border-slate-300 px-2 py-1 text-xs font-semibold disabled:opacity-50 dark:border-slate-600"
    >
      {label}
    </button>
  );
}
