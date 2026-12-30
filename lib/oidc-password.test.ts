// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { beginPasswordSignIn, continueWithCode } from "@/lib/oidc-password";
import { oidcConfig } from "@/lib/oidc";

const ISSUER = "http://localhost:8080";
const ORIGIN = "http://localhost:3000";
const PRINCIPAL = "33333333-3333-3333-3333-333333333333";
const TENANT = "11111111-1111-1111-1111-111111111111";

function jwt(payload: Record<string, unknown>): string {
  const b64 = (v: unknown) => Buffer.from(JSON.stringify(v)).toString("base64url");
  return `${b64({ alg: "RS256" })}.${b64(payload)}.c2ln`;
}

const loginPage = (pending: string, csrf: string, error = "", attrs = "") =>
  `<form method="post" action="/oauth2/login"><input type="hidden" name="pending" value="${pending}">` +
  `<input type="hidden" name="csrf" value="${csrf}"></form>${error ? `<p class="err" role="alert"${attrs}>${error}</p>` : ""}`;
const mfaPage = (pending: string, csrf: string, error = "") =>
  `<form method="post" action="/oauth2/login/mfa" autocomplete="off"><input type="hidden" name="pending" value="${pending}">` +
  `<input type="hidden" name="csrf" value="${csrf}"></form>${error ? `<p class="err" role="alert">${error}</p>` : ""}`;

// The hosted page's "set up your authenticator" step (LOGIN_MFA=required, no
// factor yet), as identity-context-svc renders it: the secret and the otpauth
// address only when the step starts, html-escaped as html/template writes them.
const SETUP_SECRET = "JBSWY3DPEHPK3PXP";
const SETUP_URI = `otpauth://totp/ZoikoSuite:priya%40zoikosuite.com?secret=${SETUP_SECRET}&issuer=ZoikoSuite`;
const enrolPage = (pending: string, csrf: string, withSecret: boolean, error = "") =>
  `<p>Your organisation requires an authenticator app. Set one up to continue.</p>` +
  (withSecret ? `<div id="enrol" data-secret="${SETUP_SECRET}" data-otpauth-uri="${SETUP_URI.replace(/&/g, "&amp;")}"></div>` : "") +
  `<form method="post" action="/oauth2/login/enrol" autocomplete="off"><input type="hidden" name="pending" value="${pending}">` +
  `<input type="hidden" name="csrf" value="${csrf}"></form>${error ? `<p class="err" role="alert">${error}</p>` : ""}`;

/** A fake identity-context-svc hosted login, token endpoint and resolve. */
function fakeIdentity(opts: { password?: string; totp?: string; enrol?: string; refusal?: { error: string; attrs: string } } = {}) {
  const password = opts.password ?? "right";
  let authorize: URLSearchParams | null = null;
  const seen: { path: string; cookie: string | null; form: URLSearchParams }[] = [];

  const redirectWithCode = () => {
    const target = new URL(authorize!.get("redirect_uri")!);
    target.searchParams.set("code", "code-1");
    target.searchParams.set("iss", ISSUER);
    target.searchParams.set("state", authorize!.get("state")!);
    return new Response(null, { status: 302, headers: { Location: target.toString() } });
  };

  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = new URL(String(input));
      const form = new URLSearchParams(String(init?.body ?? ""));
      const cookie = new Headers(init?.headers).get("cookie");
      seen.push({ path: url.pathname, cookie, form });
      switch (url.pathname) {
        case "/oauth2/authorize":
          authorize = url.searchParams;
          return new Response(loginPage("p-1", "c-1"), { status: 200 });
        case "/oauth2/login":
          if (form.get("password") !== password) {
            const r = opts.refusal ?? { error: "Wrong email or password. Try again.", attrs: "" };
            return new Response(loginPage("p-1", "c-1", r.error, r.attrs), { status: 401 });
          }
          if (opts.enrol) return new Response(enrolPage("p-1", "c-1", true), { status: 200 });
          return opts.totp ? new Response(mfaPage("p-1", "c-1"), { status: 200 }) : redirectWithCode();
        case "/oauth2/login/enrol":
          if (form.get("code") !== opts.enrol) {
            return new Response(enrolPage("p-1", "c-1", false, "That code was not accepted. Enter the current code from your authenticator app."), {
              status: 401,
            });
          }
          return redirectWithCode();
        case "/oauth2/login/mfa":
          if (form.get("code") !== opts.totp) {
            return new Response(mfaPage("p-1", "c-1", "That code was not accepted. Try the current code."), { status: 200 });
          }
          return redirectWithCode();
        case "/oauth2/token":
          return Response.json({
            access_token: "access-1",
            token_type: "Bearer",
            expires_in: 300,
            refresh_token: "refresh-1",
            id_token: jwt({
              iss: ISSUER,
              aud: "zoiko-console",
              sub: PRINCIPAL,
              tenant_id: TENANT,
              email: "admin@zoikosuite.com",
              nonce: authorize!.get("nonce"),
              exp: Math.floor(Date.now() / 1000) + 300,
            }),
          });
        case "/v1/context/resolve":
          return Response.json({ envelope_jwt: jwt({ exp: Math.floor(Date.now() / 1000) + 300 }), session_context_id: "ctx-1" });
        default:
          throw new Error(`unexpected ${url.pathname}`);
      }
    }),
  );
  return seen;
}

beforeEach(() => {
  vi.stubEnv("IDENTITY_CONSOLE_CLIENT_ID", "zoiko-console");
  vi.stubEnv("IDENTITY_CONSOLE_CLIENT_SECRET", "local-dev-console-client-secret");
  vi.stubEnv("ZOIKO_OIDC_ISSUER", ISSUER);
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("console-form sign-in through the identity service", () => {
  it("signs in with email and password and keeps a refresh token", async () => {
    const seen = fakeIdentity();

    const outcome = await beginPasswordSignIn(oidcConfig()!, ORIGIN, "admin@zoikosuite.com", "right");

    expect(outcome.kind).toBe("signed_in");
    if (outcome.kind !== "signed_in") return;
    expect(outcome.session.refreshToken).toBe("refresh-1");
    expect(outcome.session.principalId).toBe(PRINCIPAL);
    expect(outcome.session.role).toBe("Platform Administrator");
    // The hosted form's CSRF cookie and token were presented, and the code
    // was exchanged with the PKCE verifier for the registered callback.
    const login = seen.find((s) => s.path === "/oauth2/login")!;
    expect(login.cookie).toBe("zoiko_login_csrf=c-1");
    expect(login.form.get("pending")).toBe("p-1");
    const token = seen.find((s) => s.path === "/oauth2/token")!;
    expect(token.form.get("redirect_uri")).toBe(`${ORIGIN}/api/auth/callback`);
    expect(token.form.get("code_verifier")).toBeTruthy();
  });

  it("reports a wrong password as invalid credentials", async () => {
    fakeIdentity();

    const outcome = await beginPasswordSignIn(oidcConfig()!, ORIGIN, "admin@zoikosuite.com", "wrong");

    expect(outcome).toEqual({ kind: "refused", reason: "invalid_credentials" });
  });

  // Decided 11 Dec 2026: the 3rd and 4th wrong passwords warn how many tries
  // are left; the 5th locks the account until an administrator unlocks it.
  it("passes on how many tries are left before the lock", async () => {
    fakeIdentity({
      refusal: {
        error: "Wrong email or password. You have 1 try left before your account is locked.",
        attrs: ' data-attempts-left="1"',
      },
    });

    const outcome = await beginPasswordSignIn(oidcConfig()!, ORIGIN, "admin@zoikosuite.com", "wrong");

    expect(outcome).toEqual({ kind: "refused", reason: "invalid_credentials", attemptsLeft: 1 });
  });

  it("reports a locked account as locked", async () => {
    fakeIdentity({
      refusal: {
        error: "Your account is locked after too many wrong passwords. Contact your administrator.",
        attrs: ' data-account-locked="true"',
      },
    });

    const outcome = await beginPasswordSignIn(oidcConfig()!, ORIGIN, "admin@zoikosuite.com", "right-but-locked");

    expect(outcome).toEqual({ kind: "refused", reason: "account_locked" });
  });

  it("asks for the two-step code, refuses a wrong one, and signs in with the right one", async () => {
    fakeIdentity({ totp: "123456" });

    const first = await beginPasswordSignIn(oidcConfig()!, ORIGIN, "admin@zoikosuite.com", "right");
    expect(first.kind).toBe("second_factor");
    if (first.kind !== "second_factor") return;
    expect(first.tx.pending).toBe("p-1");

    const wrong = await continueWithCode(oidcConfig()!, first.tx, "000000");
    expect(wrong.kind).toBe("refused");
    if (wrong.kind !== "refused") return;
    expect(wrong.reason).toBe("invalid_code");

    const right = await continueWithCode(oidcConfig()!, wrong.tx!, "123456");
    expect(right.kind).toBe("signed_in");
  });

  // Decided 10 Dec 2026: a person with no authenticator (new, or reset after a
  // lost phone) sets one up inside the sign-in; no session before it works.
  it("sets up an authenticator inside the sign-in when the account has none, and signs in with its first code", async () => {
    const seen = fakeIdentity({ enrol: "654321" });

    const first = await beginPasswordSignIn(oidcConfig()!, ORIGIN, "priya.test@zoikosuite.com", "right");
    expect(first.kind).toBe("enrol");
    if (first.kind !== "enrol") return;
    expect(first.secret).toBe(SETUP_SECRET);
    expect(first.otpauthUri).toBe(SETUP_URI);
    expect(first.tx.step).toBe("enrol");

    const wrong = await continueWithCode(oidcConfig()!, first.tx, "000000");
    expect(wrong.kind).toBe("refused");
    if (wrong.kind !== "refused") return;
    expect(wrong.reason).toBe("invalid_code");
    expect(wrong.tx?.step).toBe("enrol");

    const right = await continueWithCode(oidcConfig()!, wrong.tx!, "654321");
    expect(right.kind).toBe("signed_in");
    expect(seen.filter((s) => s.path === "/oauth2/login/enrol")).toHaveLength(2);
    expect(seen.some((s) => s.path === "/oauth2/login/mfa")).toBe(false);
  });

  it("is unavailable when the identity service does not answer", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => Promise.reject(new TypeError("fetch failed"))));

    expect(await beginPasswordSignIn(oidcConfig()!, ORIGIN, "a@b.c", "x")).toEqual({ kind: "unavailable" });
  });
});
