// Turning a verified Firebase ID token into the console's session. Pure: the
// token is verified by lib/firebase/admin.ts and handed in, so the rules here
// are unit-tested without Firebase.
//
// The gate is the custom claim `zoiko.role`, which only an administrator sets
// (scripts/firebase-users.mjs grant). Signing in to Firebase is not enough:
// any Google account, or a stray email sign-up, gets "not enabled".

import crypto from "node:crypto";
import type { SessionPayload } from "@/lib/auth";

/** What the console reads from a verified ID token (firebase-admin DecodedIdToken). */
export type FirebaseIdentity = {
  uid: string;
  email?: string;
  email_verified?: boolean;
  name?: string;
  auth_time: number;
  firebase?: { sign_in_provider?: string };
  zoiko?: unknown;
};

/** The console claim an administrator grants. */
export type ZoikoClaim = {
  role: string;
  name?: string;
  principalId?: string;
  tenantId?: string;
  legalEntityId?: string;
};

/**
 * The console signs in with Firebase (and only with Firebase): the same
 * switch the login page reads, inlined at build time.
 */
export function firebaseAuthMode(): boolean {
  return process.env.NEXT_PUBLIC_ZOIKO_AUTH_PROVIDER === "firebase";
}

/** A token is accepted only this soon after the sign-in that produced it. */
export const MAX_SIGN_IN_AGE_SECONDS = 300;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** The tenant and entity a granted account acts in when its claim names none
 *  (the same defaults as the env-configured production admin in lib/auth.ts). */
export function defaultScope(): { tenantId: string; legalEntityId: string } {
  return {
    tenantId: process.env.ZOIKO_FIREBASE_TENANT_ID || process.env.ZOIKO_ADMIN_TENANT_ID || "11111111-1111-1111-1111-111111111111",
    legalEntityId: process.env.ZOIKO_FIREBASE_LEGAL_ENTITY_ID || process.env.ZOIKO_ADMIN_LEGAL_ENTITY_ID || "22222222-2222-2222-2222-222222222222",
  };
}

/** A stable principal id for a Firebase uid with none granted: a name-based UUID. */
export function principalFromUid(uid: string): string {
  const h = crypto.createHash("sha256").update(`zoiko-firebase:${uid}`).digest("hex");
  const variant = ((parseInt(h[16], 16) & 0x3) | 0x8).toString(16);
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-5${h.slice(13, 16)}-${variant}${h.slice(17, 20)}-${h.slice(20, 32)}`;
}

export function readClaim(raw: unknown): ZoikoClaim | null {
  if (!raw || typeof raw !== "object") return null;
  const c = raw as Record<string, unknown>;
  const str = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim() : undefined);
  const role = str(c.role);
  if (!role) return null;
  return { role, name: str(c.name), principalId: str(c.principalId), tenantId: str(c.tenantId), legalEntityId: str(c.legalEntityId) };
}

export type SignInOutcome =
  | { ok: true; session: SessionPayload }
  | {
      ok: false;
      status: 401 | 403;
      error: string;
      /** "unverified": the login page offers to send the verification email again. */
      reason?: "unverified";
    };

export function sessionFromToken(t: FirebaseIdentity, nowMs: number = Date.now()): SignInOutcome {
  if (nowMs / 1000 - t.auth_time > MAX_SIGN_IN_AGE_SECONDS) {
    return { ok: false, status: 401, error: "That sign-in is too old. Sign in again." };
  }
  const email = t.email?.trim().toLowerCase();
  if (!email) {
    return { ok: false, status: 403, error: "This account has no email address, so it cannot be matched to a console user." };
  }
  // A password account proves its email only once verified; otherwise anyone
  // could register an address before its owner was granted access.
  if (t.firebase?.sign_in_provider === "password" && !t.email_verified) {
    return { ok: false, status: 403, reason: "unverified", error: "Your email address is not verified yet. Open the verification link we emailed you, then ask an administrator to grant access." };
  }
  const claim = readClaim(t.zoiko);
  if (!claim) {
    return { ok: false, status: 403, error: "This account is not enabled for the ZoikoSuite console. Ask an administrator to grant you access." };
  }
  const scope = defaultScope();
  return {
    ok: true,
    session: {
      email,
      name: claim.name || t.name || email,
      role: claim.role,
      principalId: claim.principalId && UUID.test(claim.principalId) ? claim.principalId : principalFromUid(t.uid),
      tenantId: claim.tenantId && UUID.test(claim.tenantId) ? claim.tenantId : scope.tenantId,
      legalEntityId: claim.legalEntityId && UUID.test(claim.legalEntityId) ? claim.legalEntityId : scope.legalEntityId,
      iat: nowMs,
      authProvider: "firebase",
      firebaseUid: t.uid,
    },
  };
}
