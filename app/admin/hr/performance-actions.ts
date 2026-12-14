"use server";

import { cookies } from "next/headers";
import { refresh } from "next/cache";
import {
  SESSION_COOKIE,
  decodeSession,
  type SessionIdentity,
} from "@/lib/auth";
import {
  closeReviewCycle,
  completeReview,
  createReview,
  createReviewCycle,
  submitReviewFeedback,
} from "@/lib/api/hr";

export type PerformanceActionState = { ok: boolean; message: string };

async function identityOrNull(): Promise<SessionIdentity | null> {
  const store = await cookies();
  const session = decodeSession(store.get(SESSION_COOKIE)?.value);
  if (!session?.email) return null;
  return {
    principalId: session.principalId,
    tenantId: session.tenantId,
    legalEntityId: session.legalEntityId,
  };
}

const EXPIRED: PerformanceActionState = {
  ok: false,
  message: "Your session has expired — sign in again.",
};

function done(message: string): PerformanceActionState {
  refresh();
  return { ok: true, message };
}

export async function createCycleAction(input: {
  name: string;
  periodStart: string;
  periodEnd: string;
}): Promise<PerformanceActionState> {
  const identity = await identityOrNull();
  if (!identity) return EXPIRED;
  if (!identity.legalEntityId)
    return { ok: false, message: "No legal entity in your session." };
  const name = input.name.trim();
  if (!name || !input.periodStart || !input.periodEnd) {
    return {
      ok: false,
      message: "Cycle name, period start and period end are required.",
    };
  }
  if (input.periodEnd < input.periodStart) {
    return { ok: false, message: "Period end cannot be before period start." };
  }
  const res = await createReviewCycle(
    {
      cycle_name: name,
      period_start: input.periodStart,
      period_end: input.periodEnd,
      legal_entity_id: identity.legalEntityId,
    },
    identity,
  );
  return res.ok
    ? done(`Review cycle "${name}" opened.`)
    : { ok: false, message: res.error.message };
}

export async function closeCycleAction(
  cycleId: string,
): Promise<PerformanceActionState> {
  const identity = await identityOrNull();
  if (!identity) return EXPIRED;
  const res = await closeReviewCycle(cycleId, identity);
  return res.ok
    ? done("Review cycle closed.")
    : { ok: false, message: res.error.message };
}

export async function createReviewAction(input: {
  cycleId: string;
  employeeId: string;
  reviewerPrincipalId: string;
}): Promise<PerformanceActionState> {
  const identity = await identityOrNull();
  if (!identity) return EXPIRED;
  if (!identity.legalEntityId)
    return { ok: false, message: "No legal entity in your session." };
  const reviewer = input.reviewerPrincipalId.trim() || identity.principalId;
  if (!input.cycleId || !input.employeeId || !reviewer) {
    return { ok: false, message: "Cycle, employee and reviewer are required." };
  }
  const res = await createReview(
    {
      legal_entity_id: identity.legalEntityId,
      cycle_id: input.cycleId,
      employee_id: input.employeeId,
      reviewer_principal_id: reviewer,
    },
    identity,
  );
  return res.ok
    ? done("Review record created.")
    : { ok: false, message: res.error.message };
}

export async function submitReviewAction(
  reviewId: string,
  rating: number,
  comments: string,
): Promise<PerformanceActionState> {
  const identity = await identityOrNull();
  if (!identity) return EXPIRED;
  if (!Number.isInteger(rating) || rating < 1 || rating > 5) {
    return { ok: false, message: "Rating must be a whole number from 1 to 5." };
  }
  if (!comments.trim())
    return { ok: false, message: "Comments are required to submit a review." };
  const res = await submitReviewFeedback(
    reviewId,
    { rating, comments: comments.trim() },
    identity,
  );
  return res.ok
    ? done("Review submitted.")
    : { ok: false, message: res.error.message };
}

export async function completeReviewAction(
  reviewId: string,
): Promise<PerformanceActionState> {
  const identity = await identityOrNull();
  if (!identity) return EXPIRED;
  const res = await completeReview(reviewId, identity);
  return res.ok
    ? done("Review completed.")
    : { ok: false, message: res.error.message };
}
