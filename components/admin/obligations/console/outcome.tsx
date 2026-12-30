"use client";

// The answer under every Obligations form (what the service said, with the
// ids worth keeping) and the Idempotency-Key of the draft in the form. Shared
// by the console, the full record and the catalogue.

import { useState } from "react";
import Link from "next/link";
import { ResultBanner } from "@/components/admin/shared";
import type { CommandState } from "@/app/admin/obligations/console-state";

const TONE = { done: "success", unchanged: "neutral", refused: "warning", error: "error", idle: "neutral" } as const;

export function Outcome({ state, recordHref }: { state: CommandState; recordHref?: (id: string) => string }) {
  if (state.status === "idle") return null;
  return (
    <ResultBanner tone={TONE[state.status]} message={state.message} testId="ob-outcome">
      {(state.details?.length || state.link || (state.obligationId && recordHref)) && (
        <dl className="mt-1.5 grid grid-cols-[auto_1fr] gap-x-3 gap-y-0.5 text-xs">
          {state.details?.map((d) => (
            <div key={d.label} className="contents">
              <dt className="text-slate-500">{d.label}</dt>
              <dd className="font-mono">{d.value}</dd>
            </div>
          ))}
          {state.link && (
            <div className="contents">
              <dt className="text-slate-500">Next</dt>
              <dd>
                <Link href={state.link.href} scroll={false} className="font-medium text-navy-700 underline-offset-2 hover:underline dark:text-navy-300">
                  {state.link.label}
                </Link>
              </dd>
            </div>
          )}
          {state.obligationId && recordHref && (
            <div className="contents">
              <dt className="text-slate-500">Record</dt>
              <dd>
                <Link href={recordHref(state.obligationId)} className="font-medium text-navy-700 underline-offset-2 hover:underline dark:text-navy-300">
                  Open full record
                </Link>
              </dd>
            </div>
          )}
        </dl>
      )}
    </ResultBanner>
  );
}

/**
 * The Idempotency-Key of the draft in the form. A double submit of one draft
 * sends one key, so it collapses to one write. Once the service has recorded
 * the draft (done, or an unchanged replay), the next draft typed into the same
 * open form gets a new key: reusing the old one with a different body is an
 * idempotency_key_conflict, and the second obligation was refused (live walk,
 * 21 Dec 2026).
 */
export function useDraftKey(state: CommandState): string {
  const [draft, setDraft] = useState(() => ({ key: crypto.randomUUID(), after: state }));
  if (draft.after !== state && (state.status === "done" || state.status === "unchanged")) {
    setDraft({ key: crypto.randomUUID(), after: state });
  }
  return draft.key;
}

