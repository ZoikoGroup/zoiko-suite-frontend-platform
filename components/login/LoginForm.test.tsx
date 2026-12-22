// The login card's three tabs: Login, Register and Reset Password. Firebase
// is mocked; the real flows are checked against the Auth emulator.

import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { passwordChecks, passwordOk } from "./password-rules";

const fb = vi.hoisted(() => ({
  enabled: true,
  registerAccount: vi.fn(),
  resendVerification: vi.fn(),
  endRegistration: vi.fn(),
  sendReset: vi.fn(),
}));

vi.mock("next/image", () => ({
  // eslint-disable-next-line @next/next/no-img-element
  default: ({ alt }: { alt: string }) => <img alt={alt} />,
}));

vi.mock("firebase/auth", () => ({
  signInWithEmailAndPassword: async () => ({ user: { getIdToken: async () => "id-token" } }),
}));

vi.mock("@/lib/firebase/config", () => ({
  firebaseLoginEnabled: () => fb.enabled,
  firebaseWebConfig: () => null,
}));

vi.mock("@/lib/firebase/client", async () => {
  const messages = await vi.importActual<typeof import("@/lib/firebase/messages")>("@/lib/firebase/messages");
  return {
    ...messages,
    registerAccount: fb.registerAccount,
    resendVerification: fb.resendVerification,
    endRegistration: fb.endRegistration,
    sendReset: fb.sendReset,
    firebaseAuth: () => ({}),
    socialProvider: () => ({}),
  };
});

const identityReset = vi.hoisted(() => ({ calls: [] as string[], answer: { ok: true } as { ok: true } | { ok: false; message: string } }));
vi.mock("@/app/login/actions", () => ({
  requestPasswordReset: async (email: string) => {
    identityReset.calls.push(email);
    return identityReset.answer;
  },
}));

import { LoginForm } from "./LoginForm";

function tab(name: string) {
  return screen.getByRole("tab", { name });
}

function selected(): string {
  return screen.getAllByRole("tab").find((t) => t.getAttribute("aria-selected") === "true")!.textContent ?? "";
}

function type(id: string, value: string) {
  fireEvent.change(document.getElementById(id)!, { target: { value } });
}

function submit(view: HTMLElement = document.body) {
  fireEvent.submit(view.querySelector("form")!);
}

function fillRegister(over: Partial<Record<"name" | "email" | "password" | "confirm", string>> = {}) {
  const v = { name: "Jane Smith", email: "jane@zoiko.test", password: "Secret123", confirm: "Secret123", ...over };
  type("register-name", v.name);
  type("register-email", v.email);
  type("register-password", v.password);
  type("register-confirm", v.confirm);
}

beforeEach(() => {
  fb.enabled = true;
  fb.registerAccount.mockReset().mockResolvedValue({ verificationSent: true });
  fb.resendVerification.mockReset().mockResolvedValue(undefined);
  fb.endRegistration.mockReset().mockResolvedValue(undefined);
  fb.sendReset.mockReset().mockResolvedValue(undefined);
  window.history.replaceState(null, "", "/login?redirect=%2Fadmin%2Ftax");
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("password rules", () => {
  it("needs 8+ characters, both cases and a number", () => {
    expect(passwordChecks("")).toEqual({ length: false, case: false, number: false });
    expect(passwordChecks("abcdefgh")).toEqual({ length: true, case: false, number: false });
    expect(passwordChecks("Abcdefg1")).toEqual({ length: true, case: true, number: true });
    expect(passwordOk("Abcdef1")).toBe(false);
    expect(passwordOk("Abcdefg1")).toBe(true);
  });
});

describe("tabs", () => {
  it("opens on Login, switches on click and keeps the tab in the address bar", () => {
    render(<LoginForm />);
    expect(selected()).toBe("Login");
    expect(screen.getByRole("heading", { level: 2 }).textContent).toBe("Welcome back!");

    fireEvent.click(tab("Register"));
    expect(selected()).toBe("Register");
    expect(screen.getByRole("heading", { level: 2 }).textContent).toBe("Create your account");
    expect(window.location.search).toBe("?redirect=%2Fadmin%2Ftax&view=register");

    fireEvent.click(tab("Reset Password"));
    expect(screen.getByRole("heading", { level: 2 }).textContent).toBe("Reset your password");
    expect(window.location.search).toBe("?redirect=%2Fadmin%2Ftax&view=reset");

    fireEvent.click(tab("Login"));
    expect(window.location.search).toBe("?redirect=%2Fadmin%2Ftax");
  });

  it("opens on the tab the page asks for", () => {
    render(<LoginForm initialView="reset" />);
    expect(selected()).toBe("Reset Password");
    expect(screen.getByRole("tabpanel").getAttribute("aria-labelledby")).toBe("login-tab-reset");
  });

  it("moves between tabs with the arrow, Home and End keys", () => {
    render(<LoginForm />);
    fireEvent.keyDown(tab("Login"), { key: "ArrowRight" });
    expect(selected()).toBe("Register");
    expect(document.activeElement).toBe(tab("Register"));
    fireEvent.keyDown(tab("Register"), { key: "End" });
    expect(selected()).toBe("Reset Password");
    fireEvent.keyDown(tab("Reset Password"), { key: "ArrowRight" });
    expect(selected()).toBe("Login");
    fireEvent.keyDown(tab("Login"), { key: "ArrowLeft" });
    expect(selected()).toBe("Reset Password");
    fireEvent.keyDown(tab("Reset Password"), { key: "Home" });
    expect(selected()).toBe("Login");
    // Only the open tab is in the Tab order.
    expect(screen.getAllByRole("tab").map((t) => t.tabIndex)).toEqual([0, -1, -1]);
  });

  it("“Forgot password?” opens Reset Password with the typed email, and “Register” opens Register", () => {
    render(<LoginForm />);
    type("email", "sam@zoiko.test");
    fireEvent.click(screen.getByRole("button", { name: "Forgot password?" }));
    expect(selected()).toBe("Reset Password");
    expect((document.getElementById("reset-email") as HTMLInputElement).value).toBe("sam@zoiko.test");

    fireEvent.click(screen.getByRole("button", { name: "Log in" }));
    fireEvent.click(screen.getByRole("button", { name: "Register" }));
    expect(selected()).toBe("Register");
    expect((document.getElementById("register-email") as HTMLInputElement).value).toBe("sam@zoiko.test");
  });
});

describe("Login", () => {
  it("offers to send the verification link again when the email is not verified yet", async () => {
    const error = "Your email address is not verified yet. Open the verification link we emailed you, then ask an administrator to grant access.";
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ error, reason: "unverified" }), { status: 403 }));
    vi.stubGlobal("fetch", fetchMock);
    render(<LoginForm />);
    type("email", "jane@zoiko.test");
    type("password", "Secret123");
    submit();
    expect((await screen.findByRole("alert")).textContent).toBe(`${error} Send the link again`);
    expect(fetchMock).toHaveBeenCalledWith("/api/auth/firebase", expect.objectContaining({ body: JSON.stringify({ idToken: "id-token" }) }));

    fireEvent.click(screen.getByRole("button", { name: "Send the link again" }));
    await waitFor(() => expect(fb.resendVerification).toHaveBeenCalledTimes(1));
    expect((await screen.findByText(/^We sent a new verification link/)).textContent).toBe(
      "We sent a new verification link to jane@zoiko.test. Open it, then log in again.",
    );
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("does not offer the link for other refusals", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ error: "Not enabled." }), { status: 403 })));
    render(<LoginForm />);
    type("email", "jane@zoiko.test");
    type("password", "Secret123");
    submit();
    expect((await screen.findByRole("alert")).textContent).toBe("Not enabled.");
    expect(screen.queryByRole("button", { name: "Send the link again" })).toBeNull();
  });
});

describe("Register", () => {
  it("ticks the password rules as they are met", () => {
    render(<LoginForm initialView="register" />);
    const rules = () => screen.getByRole("list", { name: "Password requirements" }).textContent;
    expect(rules()).toBe("8+ characters (needed)Upper & lower case (needed)A number (needed)");
    type("register-password", "secret12");
    expect(rules()).toBe("8+ characters (done)Upper & lower case (needed)A number (done)");
    type("register-password", "Secret12");
    expect(rules()).toBe("8+ characters (done)Upper & lower case (done)A number (done)");
  });

  it("flags a confirmation that does not match", () => {
    render(<LoginForm initialView="register" />);
    type("register-password", "Secret123");
    type("register-confirm", "Secret12");
    expect(screen.getByText("The passwords don't match.")).toBeTruthy();
    expect(document.getElementById("register-confirm")!.getAttribute("aria-invalid")).toBe("true");
    type("register-confirm", "Secret123");
    expect(screen.queryByText("The passwords don't match.")).toBeNull();
  });

  it("checks the form before sending anything", async () => {
    render(<LoginForm initialView="register" />);
    fillRegister({ name: "  " });
    submit();
    expect((await screen.findByRole("alert")).textContent).toBe("Enter your full name.");

    fillRegister({ password: "secret", confirm: "secret" });
    submit();
    expect((await screen.findByRole("alert")).textContent).toBe("Your password needs 8+ characters, upper and lower case letters, and a number.");

    fillRegister({ confirm: "Secret124" });
    submit();
    expect((await screen.findByRole("alert")).textContent).toBe("The passwords don't match.");
    expect(fb.registerAccount).not.toHaveBeenCalled();
  });

  it("creates the account, says what happens next, and resends after the cooldown", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    render(<LoginForm initialView="register" />);
    fillRegister({ name: " Jane Smith ", email: " jane@zoiko.test " });
    submit();

    expect(await screen.findByText("Check your inbox")).toBeTruthy();
    expect(fb.registerAccount).toHaveBeenCalledWith({ name: "Jane Smith", email: "jane@zoiko.test", password: "Secret123" });
    expect(screen.getByRole("tabpanel").textContent).toContain("We sent a verification link to jane@zoiko.test.");
    expect(screen.getByRole("tabpanel").textContent).toContain("An administrator then grants your access, and you can log in.");

    const resend = () => screen.getByRole("button", { name: /^Resend email/ }) as HTMLButtonElement;
    expect(resend().textContent).toBe("Resend email in 30s");
    expect(resend().disabled).toBe(true);
    // Tick a second at a time until it opens again: about 30 ticks (real time
    // also runs under shouldAdvanceTime, so allow one either way).
    let ticks = 0;
    while (resend().disabled && ticks < 40) {
      await act(async () => {
        vi.advanceTimersByTime(1000);
      });
      ticks++;
    }
    expect(ticks).toBeGreaterThanOrEqual(29);
    expect(ticks).toBeLessThanOrEqual(31);
    expect(resend().textContent).toBe("Resend email");
    fireEvent.click(resend());
    await waitFor(() => expect(fb.resendVerification).toHaveBeenCalledTimes(1));
    expect((await screen.findByText(/^Sent again\./)).textContent).toBe("Sent again. Check your inbox and spam folder.");
    expect(resend().textContent).toBe("Resend email in 30s");
  });

  it("warns when the account was made but its email could not be sent", async () => {
    fb.registerAccount.mockResolvedValue({ verificationSent: false });
    render(<LoginForm initialView="register" />);
    fillRegister();
    submit();
    expect((await screen.findByRole("alert")).textContent).toBe(
      "Your account was created, but the verification email could not be sent. Use “Resend email”.",
    );
  });

  it("shows Firebase's refusal in plain words", async () => {
    fb.registerAccount.mockRejectedValue(Object.assign(new Error("x"), { code: "auth/email-already-in-use" }));
    render(<LoginForm initialView="register" />);
    fillRegister();
    submit();
    expect((await screen.findByRole("alert")).textContent).toBe("An account with this email already exists. Log in, or reset your password.");
    expect(screen.queryByText("Check your inbox")).toBeNull();
  });

  it("“Back to log in” carries the email over and forgets the registration", async () => {
    render(<LoginForm initialView="register" />);
    fillRegister();
    submit();
    fireEvent.click(await screen.findByRole("button", { name: "Back to log in" }));
    expect(selected()).toBe("Login");
    expect((document.getElementById("email") as HTMLInputElement).value).toBe("jane@zoiko.test");
    await waitFor(() => expect(fb.endRegistration).toHaveBeenCalledTimes(1));
  });

  it("cannot be sent when the console does not sign in with Firebase", () => {
    fb.enabled = false;
    render(<LoginForm initialView="register" />);
    expect(screen.getByRole("status").textContent).toBe("Self-registration isn't available on this console. Ask your administrator for an account.");
    expect((screen.getByRole("button", { name: "Create account" }) as HTMLButtonElement).disabled).toBe(true);
    fillRegister();
    submit();
    expect(fb.registerAccount).not.toHaveBeenCalled();
  });
});

describe("Reset Password", () => {
  it("sends the link and confirms without saying whether the account exists", async () => {
    render(<LoginForm initialView="reset" />);
    type("reset-email", " sam@zoiko.test ");
    submit();
    expect(await screen.findByText("Check your inbox")).toBeTruthy();
    expect(fb.sendReset).toHaveBeenCalledWith("sam@zoiko.test");
    expect(screen.getByRole("tabpanel").textContent).toContain("If sam@zoiko.test has an account, a link to set a new password is on its way.");
    expect(screen.getByRole("tabpanel").textContent).toContain("The link expires in 1 hour.");
  });

  it("shows the same confirmation for an address with no account", async () => {
    fb.sendReset.mockRejectedValue(Object.assign(new Error("x"), { code: "auth/user-not-found" }));
    render(<LoginForm initialView="reset" />);
    type("reset-email", "nobody@zoiko.test");
    submit();
    expect(await screen.findByText("Check your inbox")).toBeTruthy();
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("reports a malformed address and stays on the form", async () => {
    fb.sendReset.mockRejectedValue(Object.assign(new Error("x"), { code: "auth/invalid-email" }));
    render(<LoginForm initialView="reset" />);
    type("reset-email", "not-an-email");
    submit();
    expect((await screen.findByRole("alert")).textContent).toBe("Enter a valid email address.");
    expect(screen.queryByText("Check your inbox")).toBeNull();
  });

  it("lets the reader try a different address, or go back with the one they used", async () => {
    render(<LoginForm initialView="reset" />);
    type("reset-email", "sam@zoiko.test");
    submit();
    fireEvent.click(await screen.findByRole("button", { name: "Use a different email" }));
    expect((document.getElementById("reset-email") as HTMLInputElement).value).toBe("sam@zoiko.test");
    submit();
    fireEvent.click(await screen.findByRole("button", { name: "Back to log in" }));
    expect(selected()).toBe("Login");
    expect((document.getElementById("email") as HTMLInputElement).value).toBe("sam@zoiko.test");
  });

  // 22 Dec 2026: without Firebase the reset goes to identity-context-svc
  // (POST /v1/account/password/forgot), which answers alike for every address.
  it("asks the identity service when the console does not sign in with Firebase", async () => {
    fb.enabled = false;
    identityReset.calls = [];
    identityReset.answer = { ok: true };
    render(<LoginForm initialView="reset" />);
    type("reset-email", " sam@zoiko.test ");
    submit();
    expect(await screen.findByText("Check your inbox")).toBeTruthy();
    expect(identityReset.calls).toEqual(["sam@zoiko.test"]);
  });

  it("says when the identity service throttles the reset", async () => {
    fb.enabled = false;
    identityReset.answer = { ok: false, message: "Too many requests from here. Wait a few minutes, then try again." };
    render(<LoginForm initialView="reset" />);
    type("reset-email", "sam@zoiko.test");
    submit();
    expect((await screen.findByRole("alert")).textContent).toBe("Too many requests from here. Wait a few minutes, then try again.");
  });
});

// Decided 10 Dec 2026: an account with no authenticator (new, or reset after a
// lost phone) sets one up inside the sign-in when the organisation requires
// one; nothing is signed in until its first code works.
describe("Login through the identity service", () => {
  beforeEach(() => {
    fb.enabled = false;
  });

  it("shows the authenticator setup (QR code and key) and keeps it on screen after a wrong code", async () => {
    const replies = [
      new Response(JSON.stringify({ success: false, step: "enrol", secret: "JBSWY3DPEHPK3PXP", qrSvg: "<svg></svg>" }), { status: 200 }),
      new Response(JSON.stringify({ error: "That code wasn't accepted. Enter the current code from your authenticator app." }), { status: 401 }),
    ];
    const fetchMock = vi.fn(async () => replies.shift()!);
    vi.stubGlobal("fetch", fetchMock);
    render(<LoginForm />);

    type("email", "priya.test@zoikosuite.com");
    type("password", "Secret123!");
    submit();

    await screen.findByTestId("authenticator-setup");
    expect(screen.getByTestId("authenticator-secret").textContent).toBe("JBSWY3DPEHPK3PXP");
    expect(screen.getByText(/requires an authenticator app/)).toBeTruthy();
    expect(screen.getByLabelText("Code from your authenticator app")).toBeTruthy();

    type("code", "000000");
    submit();
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
    expect(fetchMock).toHaveBeenLastCalledWith("/api/auth/login", expect.objectContaining({ body: JSON.stringify({ code: "000000" }) }));
    await screen.findByText(/wasn't accepted/);
    expect(screen.getByTestId("authenticator-setup")).toBeTruthy();
  });

  // 22 Dec 2026: a passkey is offered in this form, beside the code or alone.
  it("offers the passkey beside the code when the account has both", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ success: false, step: "code", code: true, passkey: true }), { status: 200 })));
    render(<LoginForm />);
    type("email", "priya.test@zoikosuite.com");
    type("password", "Secret123!");
    submit();
    expect(await screen.findByTestId("use-passkey")).toBeTruthy();
    expect(screen.getByLabelText("Or enter your authenticator code")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Verify" })).toBeTruthy();
  });

  it("asks only for the passkey when it is the account's one second factor, and says when it can't be used", async () => {
    const replies = [
      new Response(JSON.stringify({ success: false, step: "code", code: false, passkey: true }), { status: 200 }),
      new Response(JSON.stringify({ error: "A passkey can't be used for this sign-in. Use your authenticator code." }), { status: 400 }),
    ];
    const fetchMock = vi.fn(async () => replies.shift()!);
    vi.stubGlobal("fetch", fetchMock);
    render(<LoginForm />);
    type("email", "priya.test@zoikosuite.com");
    type("password", "Secret123!");
    submit();
    fireEvent.click(await screen.findByTestId("use-passkey"));
    expect(document.getElementById("code")).toBeNull();
    expect(screen.queryByRole("button", { name: "Verify" })).toBeNull();
    await waitFor(() => expect(fetchMock).toHaveBeenLastCalledWith("/api/auth/login", expect.objectContaining({ body: JSON.stringify({ passkey: "begin" }) })));
    expect((await screen.findByRole("alert")).textContent).toBe("A passkey can't be used for this sign-in. Use your authenticator code.");
  });
});
