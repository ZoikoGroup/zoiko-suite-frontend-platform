// What the console's sign-in form says when the identity service refuses a
// sign-in. Pure, so the wording is tested apart from the route.
//
// Wrong passwords (decided 11 Dec 2026): the identity service counts them and
// says when a warning is due (2, then 1 tries left) and when the account is
// locked. The lock holds until an administrator unlocks it from the Identity
// console. The count is the service's, so a different AUTH_MAX_FAILED_ATTEMPTS
// needs no change here.

import type { RefusalReason } from "@/lib/oidc-password";

export interface RefusalAnswer {
  status: number;
  error: string;
  /** A warning is due: this many tries are left before the lock. */
  attemptsLeft?: number;
  /** The account is locked until an administrator unlocks it. */
  locked?: true;
}

const REFUSALS: Record<RefusalReason, { status: number; error: string }> = {
  invalid_credentials: { status: 401, error: "Wrong email or password. Try again." },
  account_locked: { status: 423, error: "Your account is locked after too many wrong passwords. Contact your administrator." },
  invalid_code: { status: 401, error: "That code wasn't accepted. Enter the current code from your authenticator app." },
  throttled: { status: 429, error: "Too many sign-in attempts. Wait a few minutes and try again." },
  passkey_required: {
    status: 409,
    error: "This account signs in with a passkey, which this form can't use. Continue on the identity sign-in page.",
  },
  mfa_not_enrolled: {
    status: 403,
    error: "Your organisation requires two-step verification and none is set up for this account. Contact your administrator.",
  },
  not_interactive: { status: 403, error: "This account can't sign in interactively." },
  expired: { status: 400, error: "That sign-in took too long. Enter your email and password again." },
};

export function passwordRefusal(reason: RefusalReason, attemptsLeft?: number): RefusalAnswer {
  const base = REFUSALS[reason] ?? REFUSALS.invalid_credentials;
  if (reason === "account_locked") return { ...base, locked: true };
  if (reason === "invalid_credentials" && attemptsLeft === 1) {
    return { status: 401, error: "Wrong email or password. You have 1 try left before your account is locked.", attemptsLeft: 1 };
  }
  if (reason === "invalid_credentials" && attemptsLeft && attemptsLeft > 1) {
    return {
      status: 401,
      error: `Wrong email or password. Try again. You have ${attemptsLeft} tries left before your account is locked.`,
      attemptsLeft,
    };
  }
  return { ...base };
}
