"use server";

// Trial-balance writes for /admin/finance/general-ledger.
//
// Server Actions can be POSTed directly, not only from this page, so each one
// reads the session itself. Neither decides whether the caller may act:
// general-ledger-svc asks authorization-svc on every call and fails closed.

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { refresh } from "next/cache";
import { SESSION_COOKIE, decodeSession, toIdentity } from "@/lib/auth";
import {
  compileTrialBalance,
  explainBooksError,
  validateTrialBalance,
  type TrialBalanceDifference,
} from "@/lib/api/general-ledger-books";
import { PERIOD, UUID, href } from "@/components/admin/finance/general-ledger/state";

export type TrialBalanceActionState = {
  status: "idle" | "error" | "validated" | "mismatch";
  message: string;
  differences?: TrialBalanceDifference[];
};

async function sessionIdentity() {
  const store = await cookies();
  const session = decodeSession(store.get(SESSION_COOKIE)?.value);
  if (!session?.principalId || !session.tenantId) return null;
  return toIdentity(session);
}

const EXPIRED: TrialBalanceActionState = { status: "error", message: "Your session has expired. Sign in again." };

/** Compile a new dataset and open it. */
export async function compileTrialBalanceAction(
  _prev: TrialBalanceActionState,
  form: FormData,
): Promise<TrialBalanceActionState> {
  const identity = await sessionIdentity();
  if (!identity) return EXPIRED;

  const entity = String(form.get("entity") ?? "").trim();
  const period = String(form.get("period") ?? "").trim();
  const book = String(form.get("book") ?? "").trim();
  if (!UUID.test(entity)) return { status: "error", message: "Legal entity must be a UUID." };
  if (!PERIOD.test(period)) return { status: "error", message: "Fiscal period must be YYYY-MM, for example 2026-07." };
  if (book && !UUID.test(book)) return { status: "error", message: "Book must be a UUID, or left blank for every book of the entity." };

  const result = await compileTrialBalance({ identity, legalEntityId: entity, fiscalPeriod: period, bookId: book || undefined });
  if (!result.ok) return { status: "error", message: explainBooksError(result.error.message) };

  // Outside any try: redirect works by throwing.
  redirect(href({ tab: "trial-balance" }, { tb: result.data.trial_balance_snapshot_id, entity, period }));
}

/** Reconcile a dataset to the ledger at its watermark. */
export async function validateTrialBalanceAction(
  _prev: TrialBalanceActionState,
  form: FormData,
): Promise<TrialBalanceActionState> {
  const identity = await sessionIdentity();
  if (!identity) return EXPIRED;

  const id = String(form.get("tb") ?? "").trim();
  if (!UUID.test(id)) return { status: "error", message: "Trial balance id must be a UUID." };

  const outcome = await validateTrialBalance(identity, id);
  refresh();
  switch (outcome.kind) {
    case "validated":
      return {
        status: "validated",
        message: "Validated. The dataset agrees with the ledger at its watermark, and any older dataset for this entity and period is now superseded.",
      };
    case "mismatch":
      return {
        status: "mismatch",
        message:
          "The dataset does not agree with the ledger at its watermark, so it was not validated. The service recorded the mismatch. The accounts that differ are listed below.",
        differences: outcome.validation?.differences ?? [],
      };
    default:
      return { status: "error", message: explainBooksError(outcome.error.message) };
  }
}
