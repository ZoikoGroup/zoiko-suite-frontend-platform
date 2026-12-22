// Sign-in from the console's own /login form, through identity-context-svc's
// authorization-code login — one page for the reader.
//
// The reader types email and password (and a two-step code when the account
// has one) into the console form. This server then walks the identity
// service's hosted login on their behalf — GET /oauth2/authorize, POST
// /oauth2/login, POST /oauth2/login/mfa — and exchanges the resulting code
// exactly as the browser callback would. The session is the same as the
// hosted page produces: an envelope plus a refresh token that proxy.ts renews
// it with, so it lasts its full eight hours.
//
// TRADE-OFF, CHOSEN DELIBERATELY (10 Nov 2026): the console server handles the
// password, which IAM §18 discourages for clients. What it costs:
//   - Passkey-only accounts and enterprise SSO cannot sign in on this form;
//     they are pointed at /api/auth/oidc/start (the identity service's page).
//   - identity-context-svc's per-IP login throttle (AUTH_RATE_IP_PER_MINUTE,
//     AUTH_FAIL_IP_LIMIT) sees every console sign-in as this server's address,
//     so failures by different people count against one budget.
//
// SERVER-ONLY.

import crypto from "crypto";
import type { SessionPayload } from "@/lib/auth";
import { REQUEST_TIMEOUT_MS } from "@/lib/api/config";
import {
  authorizeParams,
  backchannel,
  exchangeCode,
  newLoginTransaction,
  sessionFromTokens,
  type LoginTransaction,
  type OidcConfig,
} from "@/lib/oidc";

/** The hosted login's CSRF cookie (identity-context-svc internal/oidc/authorize.go). */
const CSRF_COOKIE = "zoiko_login_csrf";

export type RefusalReason =
  | "invalid_credentials"
  /** Too many wrong passwords: locked until an administrator unlocks it (11 Dec 2026). */
  | "account_locked"
  | "invalid_code"
  | "throttled"
  | "passkey_required"
  | "mfa_not_enrolled"
  | "not_interactive"
  | "expired";

export type PasswordSignInOutcome =
  | { kind: "signed_in"; session: SessionPayload }
  /**
   * The account has two-step: ask for the code, or the passkey, or either
   * (`methods`, from the hosted login's own second-factor page). `tx` must be
   * kept for the next step.
   */
  | { kind: "second_factor"; tx: LoginTransaction; methods: { code: boolean; passkey: boolean } }
  /**
   * The account has no authenticator and the tenant requires one (new, or
   * reset after a lost phone): show the secret and its QR code, then ask for
   * the first code from the app. Nothing is signed in until that code works.
   */
  | { kind: "enrol"; tx: LoginTransaction; secret: string; otpauthUri: string }
  /**
   * `attemptsLeft` is set on a wrong password only when the identity service
   * warns (2 or 1 tries left before the lock), never on the first tries.
   */
  | { kind: "refused"; reason: RefusalReason; tx?: LoginTransaction; attemptsLeft?: number }
  | { kind: "unavailable" }
  | { kind: "failed"; error: "signin_failed" | "context_unresolved" };

const timeout = () => AbortSignal.timeout(Math.max(REQUEST_TIMEOUT_MS, 8000));

/** Step one: open an authorization at the identity service and submit the password to it. */
export async function beginPasswordSignIn(
  cfg: OidcConfig,
  origin: string,
  email: string,
  password: string,
): Promise<PasswordSignInOutcome> {
  const tx = newLoginTransaction("/admin", `${origin}/api/auth/callback`);

  let res: Response;
  try {
    res = await fetch(backchannel(`/oauth2/authorize?${authorizeParams(cfg, tx, email).toString()}`), {
      redirect: "manual",
      headers: { "X-Correlation-ID": crypto.randomUUID() },
      signal: timeout(),
    });
  } catch {
    return { kind: "unavailable" };
  }
  const html = await res.text().catch(() => "");
  const pending = formValue(html, "pending");
  const csrf = formValue(html, "csrf");
  if (res.status !== 200 || !pending || !csrf) {
    console.warn("[login] identity service did not open a sign-in", { status: res.status, text: errorText(html) });
    return res.status >= 500 || res.status === 200 ? { kind: "unavailable" } : { kind: "failed", error: "signin_failed" };
  }

  return submit(cfg, { ...tx, pending, csrf }, "/oauth2/login", { email, password });
}

/**
 * Step two: submit the authenticator code — to the code step, or to the
 * setup step when the authenticator is being set up inside this sign-in.
 */
export async function continueWithCode(
  cfg: OidcConfig,
  tx: LoginTransaction,
  code: string,
): Promise<PasswordSignInOutcome> {
  if (!tx.pending || !tx.csrf) return { kind: "refused", reason: "expired" };
  return submit(cfg, tx, tx.step === "enrol" ? "/oauth2/login/enrol" : "/oauth2/login/mfa", { code });
}

async function submit(
  cfg: OidcConfig,
  tx: LoginTransaction,
  path: "/oauth2/login" | "/oauth2/login/mfa" | "/oauth2/login/enrol",
  fields: Record<string, string>,
): Promise<PasswordSignInOutcome> {
  let res: Response;
  try {
    res = await fetch(backchannel(path), {
      method: "POST",
      redirect: "manual",
      headers: {
        "Content-Type": "application/x-www-form-urlencoded",
        Cookie: `${CSRF_COOKIE}=${tx.csrf}`,
        "X-Correlation-ID": crypto.randomUUID(),
      },
      body: new URLSearchParams({ pending: tx.pending ?? "", csrf: tx.csrf ?? "", ...fields }).toString(),
      signal: timeout(),
    });
  } catch {
    return { kind: "unavailable" };
  }

  // Login complete: the identity service redirects to the callback with a code.
  if (res.status >= 300 && res.status < 400) {
    return finish(cfg, tx, res.headers.get("location"));
  }

  const html = await res.text().catch(() => "");
  const error = errorText(html);

  // The page asked for a second factor (or re-asked after a wrong code).
  if (html.includes('action="/oauth2/login/mfa"')) {
    const next: LoginTransaction = {
      ...tx,
      pending: formValue(html, "pending") ?? tx.pending,
      csrf: formValue(html, "csrf") ?? tx.csrf,
      step: "code",
    };
    if (path === "/oauth2/login/mfa" && error) return { kind: "refused", reason: "invalid_code", tx: next };
    return { kind: "second_factor", tx: next, methods: { code: true, passkey: html.includes('id="pk"') } };
  }
  // No authenticator yet and the tenant requires one: set it up here. The
  // secret is on the page only when the step starts; a wrong code re-shows
  // the step without it (the reader keeps what they were first given).
  if (html.includes('action="/oauth2/login/enrol"')) {
    const next: LoginTransaction = {
      ...tx,
      pending: formValue(html, "pending") ?? tx.pending,
      csrf: formValue(html, "csrf") ?? tx.csrf,
      step: "enrol",
    };
    if (path === "/oauth2/login/enrol") return { kind: "refused", reason: "invalid_code", tx: next };
    const secret = attrValue(html, "data-secret");
    const otpauthUri = attrValue(html, "data-otpauth-uri");
    if (!secret || !otpauthUri?.startsWith("otpauth://")) {
      console.warn("[login] identity service asked for authenticator setup without its secret");
      return { kind: "failed", error: "signin_failed" };
    }
    return { kind: "enrol", tx: next, secret, otpauthUri };
  }
  // A passkey is the only second factor: the page carries no code form, and
  // its pending id and CSRF token sit in the page's passkey script instead.
  if (html.includes('id="pk"')) {
    const pending = scriptValue(html, "pending") ?? tx.pending;
    const csrf = scriptValue(html, "csrf") ?? tx.csrf;
    if (!pending || !csrf) return { kind: "refused", reason: "passkey_required" };
    return { kind: "second_factor", tx: { ...tx, pending, csrf, step: "code" }, methods: { code: false, passkey: true } };
  }
  if (res.status === 429) return { kind: "refused", reason: "throttled" };
  if (res.status >= 500) return { kind: "unavailable" };

  const text = error ?? "";
  if (/none is enrolled/i.test(text)) return { kind: "refused", reason: "mfa_not_enrolled" };
  if (/cannot sign in interactively/i.test(text)) return { kind: "refused", reason: "not_interactive" };
  if (/start again|expired/i.test(text)) return { kind: "refused", reason: "expired" };
  // The page marks a lock and a warning on its error line (identity-context-svc
  // internal/oidc explainRefusal); the plain refusal carries neither.
  if (attrValue(html, "data-account-locked") === "true") return { kind: "refused", reason: "account_locked" };
  if (res.status === 401 || /sign-in failed|wrong email or password/i.test(text)) {
    const left = Number(attrValue(html, "data-attempts-left"));
    return Number.isInteger(left) && left > 0
      ? { kind: "refused", reason: "invalid_credentials", attemptsLeft: left }
      : { kind: "refused", reason: "invalid_credentials" };
  }

  console.warn("[login] identity service answered the sign-in unexpectedly", { status: res.status, text });
  return { kind: "failed", error: "signin_failed" };
}

/** Passkey, step one: the request options for navigator.credentials.get (POST /oauth2/login/passkey/begin). */
export async function passkeyBegin(
  tx: LoginTransaction,
): Promise<{ ok: true; options: { publicKey: Record<string, unknown> }; session: string } | { ok: false; reason: RefusalReason | "unavailable" }> {
  if (!tx.pending || !tx.csrf) return { ok: false, reason: "expired" };
  let res: Response;
  try {
    res = await fetch(backchannel("/oauth2/login/passkey/begin"), {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded", Cookie: `${CSRF_COOKIE}=${tx.csrf}`, "X-Correlation-ID": crypto.randomUUID() },
      body: new URLSearchParams({ pending: tx.pending, csrf: tx.csrf }).toString(),
      signal: timeout(),
    });
  } catch {
    return { ok: false, reason: "unavailable" };
  }
  const body = (await res.json().catch(() => ({}))) as { options?: { publicKey: Record<string, unknown> }; session?: string; error?: string };
  if (res.ok && body.options && body.session) return { ok: true, options: body.options, session: body.session };
  if (body.error === "expired" || body.error === "csrf") return { ok: false, reason: "expired" };
  return { ok: false, reason: res.status >= 500 ? "unavailable" : "passkey_required" };
}

/**
 * Passkey, step two: hand the browser's assertion to the hosted login
 * (POST /oauth2/login/passkey/finish); on success it answers the redirect a
 * browser would follow, which is exchanged here exactly as after a code.
 */
export async function passkeyFinish(cfg: OidcConfig, tx: LoginTransaction, assertion: string, session: string): Promise<PasswordSignInOutcome> {
  if (!tx.pending || !tx.csrf) return { kind: "refused", reason: "expired" };
  let res: Response;
  try {
    res = await fetch(backchannel("/oauth2/login/passkey/finish"), {
      method: "POST",
      headers: {
        "Content-Type": "application/x-www-form-urlencoded",
        Cookie: `${CSRF_COOKIE}=${tx.csrf}`,
        "X-Passkey-Session": session,
        "X-Correlation-ID": crypto.randomUUID(),
      },
      body: new URLSearchParams({ pending: tx.pending, csrf: tx.csrf, assertion }).toString(),
      signal: timeout(),
    });
  } catch {
    return { kind: "unavailable" };
  }
  const body = (await res.json().catch(() => ({}))) as { redirect?: string; error?: string };
  if (res.ok && body.redirect) return finish(cfg, tx, body.redirect);
  if (res.status === 429) return { kind: "refused", reason: "throttled" };
  if (res.status >= 500) return { kind: "unavailable" };
  if (body.error === "too_many_attempts" || body.error === "expired" || body.error === "csrf") return { kind: "refused", reason: "expired" };
  return { kind: "refused", reason: "invalid_code", tx };
}

/** A value the hosted login's passkey script holds (`pending:"…"`, `csrf:"…"`). */
function scriptValue(html: string, name: string): string | undefined {
  return html.match(new RegExp(`${name}:"([^"]+)"`))?.[1];
}

/** Read the redirect the identity service sent the "browser" to, and exchange its code. */
async function finish(cfg: OidcConfig, tx: LoginTransaction, location: string | null): Promise<PasswordSignInOutcome> {
  let params: URLSearchParams;
  try {
    params = new URL(location ?? "").searchParams;
  } catch {
    return { kind: "failed", error: "signin_failed" };
  }
  const iss = params.get("iss");
  if (params.get("state") !== tx.state || (iss && iss !== cfg.issuer) || params.get("error")) {
    console.warn("[login] identity service redirect was refused", { error: params.get("error"), iss });
    return { kind: "failed", error: "signin_failed" };
  }
  const code = params.get("code");
  if (!code) return { kind: "failed", error: "signin_failed" };

  const tokens = await exchangeCode(cfg, code, tx);
  if (!tokens.ok) {
    console.warn("[login] authorization code exchange failed", { error: tokens.error });
    return tokens.kind === "unavailable" ? { kind: "unavailable" } : { kind: "failed", error: "signin_failed" };
  }
  const signed = await sessionFromTokens(cfg, tokens.data, tx.nonce);
  if (signed.ok) return { kind: "signed_in", session: signed.session };
  return signed.error === "identity_unavailable" ? { kind: "unavailable" } : { kind: "failed", error: signed.error };
}

/** A hidden input's value on the hosted login page. Its tokens are base64url, so no entity decoding is needed. */
function formValue(html: string, name: string): string | undefined {
  return html.match(new RegExp(`name="${name}" value="([^"]+)"`))?.[1];
}

/** An attribute's value on the hosted login page, with html/template's entity escaping undone. */
function attrValue(html: string, name: string): string | undefined {
  const raw = html.match(new RegExp(`${name}="([^"]*)"`))?.[1];
  return raw
    ?.replace(/&#43;/g, "+")
    .replace(/&#39;/g, "'")
    .replace(/&#34;|&quot;/g, '"')
    .replace(/&amp;/g, "&");
}

/** The hosted page's error line, if it shows one. */
function errorText(html: string): string | undefined {
  const raw = html.match(/<p class="err" role="alert"[^>]*>([\s\S]*?)<\/p>/)?.[1] ?? html.match(/<p>([\s\S]*?)<\/p>/)?.[1];
  return raw
    ?.replace(/&#39;/g, "'")
    .replace(/&#34;|&quot;/g, '"')
    .replace(/&amp;/g, "&")
    .trim();
}
