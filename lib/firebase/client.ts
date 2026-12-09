// Firebase Authentication in the browser, for consoles deployed without the
// identity stack (prod on the VM has no backend and no database). Firebase
// only proves who the reader is: the login page sends the ID token it gets to
// /api/auth/firebase, which issues the console's own session cookie. The
// browser keeps no Firebase session of its own (in-memory persistence), so
// signing out of the console is just dropping that cookie.
//
// Loaded on demand by the login form; whether Firebase is on is decided by
// lib/firebase/config.ts.

import { getApp, getApps, initializeApp } from "firebase/app";
import {
  browserPopupRedirectResolver,
  connectAuthEmulator,
  createUserWithEmailAndPassword,
  GoogleAuthProvider,
  inMemoryPersistence,
  initializeAuth,
  OAuthProvider,
  sendEmailVerification,
  sendPasswordResetEmail,
  signOut,
  updateProfile,
  type ActionCodeSettings,
  type Auth,
  type AuthProvider,
} from "firebase/auth";
import { firebaseWebConfig } from "./config";
import type { SocialProvider } from "./messages";

export { firebaseMessage, registerMessage, resetMessage, SOCIAL_LABEL, type SocialProvider } from "./messages";

let auth: Auth | null = null;

export function firebaseAuth(): Auth {
  if (auth) return auth;
  const config = firebaseWebConfig();
  if (!config) throw new Error("Firebase sign-in is not configured.");
  const app = getApps().length ? getApp() : initializeApp(config);
  auth = initializeAuth(app, { persistence: inMemoryPersistence, popupRedirectResolver: browserPopupRedirectResolver });
  const emulator = process.env.NEXT_PUBLIC_FIREBASE_AUTH_EMULATOR_HOST;
  if (emulator) connectAuthEmulator(auth, `http://${emulator}`, { disableWarnings: true });
  return auth;
}

export function socialProvider(kind: SocialProvider): AuthProvider {
  switch (kind) {
    case "google": {
      const p = new GoogleAuthProvider();
      p.setCustomParameters({ prompt: "select_account" });
      return p;
    }
    case "microsoft": {
      const p = new OAuthProvider("microsoft.com");
      // A single Entra ID tenant when set; otherwise any work or personal account.
      const tenant = process.env.NEXT_PUBLIC_FIREBASE_MICROSOFT_TENANT;
      p.setCustomParameters({ prompt: "select_account", ...(tenant ? { tenant } : {}) });
      return p;
    }
    case "apple": {
      const p = new OAuthProvider("apple.com");
      p.addScope("email");
      p.addScope("name");
      return p;
    }
  }
}

function codeOf(e: unknown): string | undefined {
  return typeof e === "object" && e && "code" in e ? String((e as { code: unknown }).code) : undefined;
}

/**
 * Send an email whose "Continue" button brings the reader back to this
 * console's login page. That needs the page's domain among Firebase's
 * authorized domains; if it is not, send once more without the button.
 */
async function withContinueUrl(send: (settings?: ActionCodeSettings) => Promise<void>): Promise<void> {
  const settings = typeof window === "undefined" ? undefined : { url: `${window.location.origin}/login` };
  try {
    await send(settings);
  } catch (e) {
    const code = codeOf(e);
    if (settings && (code === "auth/unauthorized-continue-uri" || code === "auth/invalid-continue-uri")) return send(undefined);
    throw e;
  }
}

/**
 * Register: create an email and password account, name it, and send the
 * verification email. The account still cannot use the console until an
 * administrator grants it (scripts/firebase-users.mjs grant), and the grant
 * needs the email verified. The new account stays signed in here (in memory
 * only) so the reader can ask for the email again; endRegistration() drops it.
 */
export async function registerAccount(input: { name: string; email: string; password: string }): Promise<{ verificationSent: boolean }> {
  const a = firebaseAuth();
  const { user } = await createUserWithEmailAndPassword(a, input.email, input.password);
  if (input.name) await updateProfile(user, { displayName: input.name }).catch(() => undefined);
  try {
    await withContinueUrl((settings) => sendEmailVerification(user, settings));
    return { verificationSent: true };
  } catch {
    // The account exists; the reader can ask for the email again.
    return { verificationSent: false };
  }
}

/** Send the verification email again, for the account registered on this page. */
export async function resendVerification(): Promise<void> {
  const user = firebaseAuth().currentUser;
  if (!user) throw Object.assign(new Error("No account was registered on this page."), { code: "auth/no-current-user" });
  await withContinueUrl((settings) => sendEmailVerification(user, settings));
}

/** Forget the account registered on this page. */
export async function endRegistration(): Promise<void> {
  const a = firebaseAuth();
  if (a.currentUser) await signOut(a).catch(() => undefined);
}

/** Send a password-reset email. */
export async function sendReset(email: string): Promise<void> {
  const a = firebaseAuth();
  await withContinueUrl((settings) => sendPasswordResetEmail(a, email, settings));
}
