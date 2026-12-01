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
  GoogleAuthProvider,
  inMemoryPersistence,
  initializeAuth,
  OAuthProvider,
  type Auth,
  type AuthProvider,
} from "firebase/auth";
import { firebaseWebConfig } from "./config";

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

export type SocialProvider = "google" | "microsoft" | "apple";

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

export const SOCIAL_LABEL: Record<SocialProvider, string> = {
  google: "Google",
  microsoft: "Microsoft",
  apple: "Apple",
};

/** Firebase's error codes in the words the login form shows. */
export function firebaseMessage(code: string | undefined, provider?: SocialProvider): string {
  const via = provider ? SOCIAL_LABEL[provider] : "this method";
  switch (code) {
    case "auth/invalid-credential":
    case "auth/wrong-password":
    case "auth/user-not-found":
    case "auth/invalid-email":
      return "Invalid email or password.";
    case "auth/missing-password":
      return "Enter your password.";
    case "auth/user-disabled":
      return "This account is disabled. Contact your administrator.";
    case "auth/too-many-requests":
      return "Too many sign-in attempts. Wait a few minutes and try again.";
    case "auth/network-request-failed":
      return "The sign-in service could not be reached. Check your connection and try again.";
    case "auth/popup-closed-by-user":
    case "auth/cancelled-popup-request":
    case "auth/user-cancelled":
      return "Sign-in was cancelled.";
    case "auth/popup-blocked":
      return "The sign-in window was blocked. Allow pop-ups for this site and try again.";
    case "auth/operation-not-allowed":
      return `Sign-in with ${via} is not set up for this console yet.`;
    case "auth/unauthorized-domain":
      return "This web address is not allowed to sign in. An administrator must add it in Firebase.";
    case "auth/account-exists-with-different-credential":
      return "This email already signs in another way. Use the method you used before.";
    default:
      return "Sign-in did not complete. Try again.";
  }
}
