// Firebase's error codes in the words the login card shows. Pure (no SDK
// import) so the rules are unit-tested; lib/firebase/client.ts re-exports them.

export type SocialProvider = "google" | "microsoft" | "apple";

export const SOCIAL_LABEL: Record<SocialProvider, string> = {
  google: "Google",
  microsoft: "Microsoft",
  apple: "Apple",
};

/** Sign-in errors. */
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

/** Register errors. */
export function registerMessage(code: string | undefined): string {
  switch (code) {
    case "auth/email-already-in-use":
      return "An account with this email already exists. Log in, or reset your password.";
    case "auth/invalid-email":
      return "Enter a valid email address.";
    case "auth/weak-password":
    case "auth/password-does-not-meet-requirements":
      return "Choose a stronger password.";
    case "auth/operation-not-allowed":
    case "auth/admin-restricted-operation":
      return "Self-registration is turned off for this console. Ask your administrator for access.";
    case "auth/too-many-requests":
      return "Too many attempts. Wait a few minutes and try again.";
    case "auth/network-request-failed":
      return firebaseMessage(code);
    default:
      return "Registration did not complete. Try again.";
  }
}

/** Errors worth showing when sending a reset email; anything else stays silent so the form never reveals whether an account exists. */
export function resetMessage(code: string | undefined): string | null {
  switch (code) {
    case "auth/invalid-email":
    case "auth/missing-email":
      return "Enter a valid email address.";
    case "auth/too-many-requests":
      return "Too many attempts. Wait a few minutes and try again.";
    case "auth/network-request-failed":
      return firebaseMessage(code);
    default:
      return null;
  }
}
