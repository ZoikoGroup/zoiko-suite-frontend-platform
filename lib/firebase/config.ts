// Whether the console signs in with Firebase, and its web app config. No SDK
// import here, so the login page can ask without loading Firebase; the SDK
// (lib/firebase/client.ts) is loaded only when a reader actually signs in.
//
// On only when NEXT_PUBLIC_ZOIKO_AUTH_PROVIDER=firebase and the web app config
// is set. These NEXT_PUBLIC_ values are inlined at build time: set them before
// `npm run build`.

import type { FirebaseOptions } from "firebase/app";

/** The web app config, or null when the console does not sign in with Firebase. */
export function firebaseWebConfig(): FirebaseOptions | null {
  // Each variable is named in full so Next can inline it into the browser bundle.
  if (process.env.NEXT_PUBLIC_ZOIKO_AUTH_PROVIDER !== "firebase") return null;
  const apiKey = process.env.NEXT_PUBLIC_FIREBASE_API_KEY;
  const authDomain = process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN;
  const projectId = process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID;
  const appId = process.env.NEXT_PUBLIC_FIREBASE_APP_ID;
  if (!apiKey || !authDomain || !projectId) return null;
  return { apiKey, authDomain, projectId, ...(appId ? { appId } : {}) };
}

export function firebaseLoginEnabled(): boolean {
  return firebaseWebConfig() !== null;
}
