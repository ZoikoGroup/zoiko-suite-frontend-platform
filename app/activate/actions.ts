"use server";

// Redeem an activation or reset link from /activate or /reset-password. The
// person has no session yet: the one-time token in the link is the whole
// credential, so it travels only in this POST body, never in a log line.

import { DEMO_IDENTITY } from "@/lib/auth";
import { identityProblemCode, redeemCredentialLink } from "@/lib/api/identity";
import type { LinkState } from "@/components/login/credential-link-state";

/** The tenant the console signs people into (the same hint as the OIDC login). */
function tenantHint(): string | undefined {
  return (
    process.env.ZOIKO_OIDC_TENANT_ID ??
    process.env.ZOIKO_DEMO_TENANT_ID ??
    (process.env.NODE_ENV === "production" ? undefined : DEMO_IDENTITY.tenantId)
  );
}

export async function redeemLink(_prev: LinkState, fd: FormData): Promise<LinkState> {
  const purpose = fd.get("purpose") === "reset" ? "reset" : "activation";
  const token = String(fd.get("token") ?? "");
  const password = String(fd.get("password") ?? "");
  const confirm = String(fd.get("confirm") ?? "");
  const again = purpose === "activation" ? "Ask your administrator to send a new invitation." : "Ask your administrator for a new reset.";

  if (!token) return { status: "error", message: `This link is incomplete. Open it again from your email, or ${again.toLowerCase()}` };
  if (!password) return { status: "error", message: "Choose a password." };
  if (password !== confirm) return { status: "error", message: "The two passwords don't match." };
  const tenant = tenantHint();
  if (!tenant) return { status: "error", message: "This console has no tenant configured, so the link cannot be checked." };

  const r = await redeemCredentialLink(purpose, token, password, tenant);
  if (r.ok) return { status: "done", email: r.data.email };

  const code = identityProblemCode(r.error);
  const detail = (r.error.body as { detail?: unknown } | undefined)?.detail;
  if (code === "password_policy") {
    return { status: "error", message: typeof detail === "string" && detail ? `Choose another password: ${detail}.` : "Choose another password." };
  }
  if (code === "link_invalid") return { status: "expired", message: `This link has expired or was already used. ${again}` };
  if (r.error.status === 429) return { status: "error", message: "Too many attempts. Wait a minute, then try again." };
  return { status: "error", message: "Your password could not be set right now. Try again shortly." };
}
