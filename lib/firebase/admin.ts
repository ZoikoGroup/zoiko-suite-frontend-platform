// Firebase Admin on the server: verifies the ID tokens the login page sends
// and re-checks, every few minutes, that a signed-in account is still allowed
// (not deleted or disabled, its sessions not revoked, its console claim kept).
//
// Credentials: FIREBASE_SERVICE_ACCOUNT_JSON (the key JSON, raw or base64),
// else Application Default Credentials (on the GCP VM, its service account
// with the "Firebase Authentication Admin" role). With FIREBASE_AUTH_EMULATOR_HOST
// set, the Admin SDK talks to the Auth emulator and needs none.

import { applicationDefault, cert, getApps, initializeApp, type App } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { readClaim, type FirebaseIdentity } from "./session";

const APP_NAME = "zoiko-console";

export function firebaseProjectId(): string | undefined {
  return process.env.FIREBASE_PROJECT_ID || process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID || undefined;
}

function adminApp(): App {
  const existing = getApps().find((a) => a.name === APP_NAME);
  if (existing) return existing;
  const projectId = firebaseProjectId();
  if (!projectId) throw new Error("FIREBASE_PROJECT_ID is not set");
  const raw = process.env.FIREBASE_SERVICE_ACCOUNT_JSON?.trim();
  const credential = raw
    ? cert(JSON.parse(raw.startsWith("{") ? raw : Buffer.from(raw, "base64").toString("utf8")))
    : process.env.FIREBASE_AUTH_EMULATOR_HOST
      ? undefined
      : applicationDefault();
  return initializeApp({ projectId, ...(credential ? { credential } : {}) }, APP_NAME);
}

export type VerifyResult =
  | { ok: true; token: FirebaseIdentity }
  | { ok: false; kind: "invalid" | "revoked" | "disabled" | "unavailable"; detail: string };

function codeOf(e: unknown): string {
  return typeof e === "object" && e && "code" in e ? String((e as { code: unknown }).code) : "";
}

/** Verify an ID token's signature, expiry and audience, and that it was not revoked. */
export async function verifySignIn(idToken: string): Promise<VerifyResult> {
  try {
    const decoded = await getAuth(adminApp()).verifyIdToken(idToken, true);
    return { ok: true, token: decoded as unknown as FirebaseIdentity };
  } catch (e) {
    const code = codeOf(e);
    if (code === "auth/id-token-revoked") return { ok: false, kind: "revoked", detail: code };
    if (code === "auth/user-disabled") return { ok: false, kind: "disabled", detail: code };
    if (/id-token-expired|argument-error|invalid-id-token|invalid-argument/.test(code)) return { ok: false, kind: "invalid", detail: code };
    return { ok: false, kind: "unavailable", detail: code || (e instanceof Error ? e.message : String(e)) };
  }
}

/** How often a signed-in account is re-checked (seconds). */
function recheckMs(): number {
  const s = Number(process.env.ZOIKO_FIREBASE_RECHECK_SECONDS);
  return (Number.isFinite(s) && s >= 0 ? s : 300) * 1000;
}

const checked = new Map<string, { at: number; validAfter: number; allowed: boolean }>();

/**
 * Whether the account behind a session issued at `issuedAtMs` may still use
 * it: true, false, or "unknown" when Firebase could not be asked (the caller
 * lets the request through rather than signing everyone out over an outage).
 */
export async function stillAllowed(uid: string, issuedAtMs: number): Promise<boolean | "unknown"> {
  const now = Date.now();
  const hit = checked.get(uid);
  if (hit && now - hit.at < recheckMs()) return hit.allowed && issuedAtMs >= hit.validAfter;
  try {
    const user = await getAuth(adminApp()).getUser(uid);
    const validAfter = user.tokensValidAfterTime ? Date.parse(user.tokensValidAfterTime) : 0;
    const allowed = !user.disabled && readClaim(user.customClaims?.zoiko) !== null;
    checked.set(uid, { at: now, validAfter: Number.isNaN(validAfter) ? 0 : validAfter, allowed });
    return allowed && issuedAtMs >= (Number.isNaN(validAfter) ? 0 : validAfter);
  } catch (e) {
    if (codeOf(e) === "auth/user-not-found") {
      checked.set(uid, { at: now, validAfter: 0, allowed: false });
      return false;
    }
    return "unknown";
  }
}
