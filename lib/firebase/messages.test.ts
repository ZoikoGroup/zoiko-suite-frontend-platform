import { describe, expect, it } from "vitest";
import { firebaseMessage, registerMessage, resetMessage } from "./messages";

describe("registerMessage", () => {
  it("says an existing address already has an account", () => {
    expect(registerMessage("auth/email-already-in-use")).toBe("An account with this email already exists. Log in, or reset your password.");
  });

  it("asks for a stronger password for Firebase's weak and policy codes", () => {
    expect(registerMessage("auth/weak-password")).toBe("Choose a stronger password.");
    expect(registerMessage("auth/password-does-not-meet-requirements")).toBe("Choose a stronger password.");
  });

  it("says self-registration is off when the project refuses sign-ups", () => {
    for (const code of ["auth/operation-not-allowed", "auth/admin-restricted-operation"]) {
      expect(registerMessage(code)).toBe("Self-registration is turned off for this console. Ask your administrator for access.");
    }
  });

  it("covers malformed addresses, throttling, network and the unknown", () => {
    expect(registerMessage("auth/invalid-email")).toBe("Enter a valid email address.");
    expect(registerMessage("auth/too-many-requests")).toBe("Too many attempts. Wait a few minutes and try again.");
    expect(registerMessage("auth/network-request-failed")).toBe(firebaseMessage("auth/network-request-failed"));
    expect(registerMessage(undefined)).toBe("Registration did not complete. Try again.");
  });
});

describe("resetMessage", () => {
  it("never reveals whether an account exists", () => {
    for (const code of ["auth/user-not-found", "auth/user-disabled", "auth/internal-error", undefined]) {
      expect(resetMessage(code)).toBeNull();
    }
  });

  it("reports a malformed address, throttling and network failures", () => {
    expect(resetMessage("auth/invalid-email")).toBe("Enter a valid email address.");
    expect(resetMessage("auth/missing-email")).toBe("Enter a valid email address.");
    expect(resetMessage("auth/too-many-requests")).toBe("Too many attempts. Wait a few minutes and try again.");
    expect(resetMessage("auth/network-request-failed")).toBe(firebaseMessage("auth/network-request-failed"));
  });
});

describe("firebaseMessage", () => {
  it("keeps the sign-in wording it had before moving here", () => {
    expect(firebaseMessage("auth/invalid-credential")).toBe("Invalid email or password.");
    expect(firebaseMessage("auth/operation-not-allowed", "apple")).toBe("Sign-in with Apple is not set up for this console yet.");
    expect(firebaseMessage("something-else")).toBe("Sign-in did not complete. Try again.");
  });
});
