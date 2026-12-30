"use server";

// Forgotten password, when the console signs people in through
// identity-context-svc (not Firebase): POST /v1/account/password/forgot.
// Pre-session: the tenant is the console's own sign-in tenant. The service
// answers 202 whether or not the address has an account (no enumeration), so
// this does too; only a malformed address, a throttle or an outage is said.

import { DEMO_IDENTITY } from "@/lib/auth";
import { apiPost } from "@/lib/api/client";

function tenantHint(): string | undefined {
  return (
    process.env.ZOIKO_OIDC_TENANT_ID ??
    process.env.ZOIKO_DEMO_TENANT_ID ??
    (process.env.NODE_ENV === "production" ? undefined : DEMO_IDENTITY.tenantId)
  );
}

export type ResetRequest = { ok: true } | { ok: false; message: string };

export async function requestPasswordReset(email: string): Promise<ResetRequest> {
  const address = email.trim();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(address)) return { ok: false, message: "Enter a valid work email address." };
  const tenant = tenantHint();
  if (!tenant) return { ok: false, message: "This console has no sign-in tenant configured, so a reset cannot be requested here." };
  const r = await apiPost<unknown>("identityContext", "/v1/account/password/forgot", { email: address }, { extraHeaders: { "X-Tenant-Id": tenant } });
  if (r.ok) return { ok: true };
  if (r.error.status === 429) return { ok: false, message: "Too many requests from here. Wait a few minutes, then try again." };
  if (r.error.status === 501) return { ok: false, message: "Password reset by email isn't available on this console. Ask your administrator to reset your password." };
  return { ok: false, message: "The reset could not be requested right now. Try again shortly." };
}
