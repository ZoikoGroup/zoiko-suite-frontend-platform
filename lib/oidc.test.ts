// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createDemoSession, decodeSession, type SessionPayload } from "@/lib/auth";
import {
  authorizeUrl,
  codeChallenge,
  decodeLoginTransaction,
  defaultLegalEntity,
  encodeLoginTransaction,
  envelopeExpired,
  envelopeNeedsRenewal,
  identityAnswering,
  isOutageSignIn,
  newLoginTransaction,
  oidcConfig,
  readIdToken,
  renewSession,
  resetRenewalStateForTests,
  safeRedirect,
  sessionLiveness,
} from "@/lib/oidc";

const ISSUER = "http://localhost:8080";

function jwt(payload: Record<string, unknown>): string {
  const b64 = (v: unknown) => Buffer.from(JSON.stringify(v)).toString("base64url");
  return `${b64({ alg: "RS256", typ: "JWT" })}.${b64(payload)}.c2ln`;
}

function nowSeconds(): number {
  return Math.floor(Date.now() / 1000);
}

function oidcSession(overrides: Partial<SessionPayload> = {}): SessionPayload {
  return {
    ...createDemoSession(),
    envelopeJwt: jwt({ exp: nowSeconds() - 10 }),
    envelopeExpiresAt: nowSeconds() - 10,
    refreshToken: "refresh-1",
    ...overrides,
  };
}

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
}

/** A fake identity-context-svc: token endpoint + resolve, with call counts. */
function fakeIdentity(opts: { token?: () => Response | Promise<Response>; resolve?: (init?: RequestInit) => Response } = {}) {
  const calls = { token: [] as URLSearchParams[], resolve: 0 };
  const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    if (url.endsWith("/oauth2/token")) {
      calls.token.push(new URLSearchParams(String(init?.body)));
      // Let concurrent callers pile up before the first answer arrives.
      await new Promise((r) => setTimeout(r, 20));
      return opts.token
        ? opts.token()
        : json({ access_token: "access-2", token_type: "Bearer", expires_in: 300, refresh_token: "refresh-2" });
    }
    if (url.endsWith("/v1/context/resolve")) {
      calls.resolve++;
      if (opts.resolve) return opts.resolve(init);
      const exp = nowSeconds() + 300;
      return json({
        envelope_jwt: jwt({ exp, session_trust_posture: { session_context_id: "ctx-2" } }),
        session_context_id: "ctx-2",
        expires_at: exp,
      });
    }
    throw new Error(`unexpected fetch ${url}`);
  });
  vi.stubGlobal("fetch", fetchMock);
  return calls;
}

beforeEach(() => {
  vi.stubEnv("IDENTITY_CONSOLE_CLIENT_ID", "zoiko-console");
  vi.stubEnv("IDENTITY_CONSOLE_CLIENT_SECRET", "local-dev-console-client-secret");
  vi.stubEnv("ZOIKO_OIDC_ISSUER", ISSUER);
  resetRenewalStateForTests();
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("PKCE and the login transaction", () => {
  it("derives the S256 challenge exactly as RFC 7636 Appendix B does", () => {
    expect(codeChallenge("dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk")).toBe(
      "E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM",
    );
  });

  it("round-trips a signed transaction and rejects an edited or stale one", () => {
    const tx = newLoginTransaction("/admin/authorization", "http://localhost:3000/api/auth/callback");
    const value = encodeLoginTransaction(tx);

    expect(decodeLoginTransaction(value)).toEqual(tx);

    const [body, sig] = value.split(".");
    const edited = Buffer.from(
      JSON.stringify({ ...JSON.parse(Buffer.from(body, "base64url").toString()), redirect: "/admin/x" }),
    ).toString("base64url");
    expect(decodeLoginTransaction(`${edited}.${sig}`)).toBeNull();

    expect(decodeLoginTransaction(value, tx.createdAt + 11 * 60_000)).toBeNull();
  });

  it("keeps the post-login redirect inside the console", () => {
    expect(safeRedirect("/admin/legal")).toBe("/admin/legal");
    expect(safeRedirect("https://evil.example/admin")).toBe("/admin");
    expect(safeRedirect("//evil.example")).toBe("/admin");
    expect(safeRedirect(null)).toBe("/admin");
  });

  it("asks for offline_access with PKCE S256 and the tenant hint", () => {
    const cfg = oidcConfig()!;
    const tx = newLoginTransaction("/admin", "http://localhost:3000/api/auth/callback");
    const url = new URL(authorizeUrl(cfg, tx, "admin@zoikosuite.com"));

    expect(url.origin + url.pathname).toBe(`${ISSUER}/oauth2/authorize`);
    expect(url.searchParams.get("client_id")).toBe("zoiko-console");
    expect(url.searchParams.get("scope")?.split(" ")).toContain("offline_access");
    expect(url.searchParams.get("code_challenge")).toBe(codeChallenge(tx.verifier));
    expect(url.searchParams.get("code_challenge_method")).toBe("S256");
    expect(url.searchParams.get("state")).toBe(tx.state);
    expect(url.searchParams.get("nonce")).toBe(tx.nonce);
    expect(url.searchParams.get("tenant")).toBe("11111111-1111-1111-1111-111111111111");
    expect(url.searchParams.get("login_hint")).toBe("admin@zoikosuite.com");
  });

  it("is off without the confidential client", () => {
    vi.stubEnv("IDENTITY_CONSOLE_CLIENT_SECRET", "");
    expect(oidcConfig()).toBeNull();
  });
});

describe("the legal entity for a person outside the console's account list", () => {
  it("is ZOIKO_DEFAULT_LEGAL_ENTITY_ID when set", () => {
    vi.stubEnv("ZOIKO_DEFAULT_LEGAL_ENTITY_ID", "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa");
    expect(defaultLegalEntity()).toBe("aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa");
  });

  it("falls back to the demo entity outside production, like the tenant hint", () => {
    vi.stubEnv("ZOIKO_DEFAULT_LEGAL_ENTITY_ID", undefined);
    vi.stubEnv("NODE_ENV", "development");
    expect(defaultLegalEntity()).toBe("22222222-2222-2222-2222-222222222222");
  });

  it("treats an empty variable as unset", () => {
    vi.stubEnv("ZOIKO_DEFAULT_LEGAL_ENTITY_ID", "");
    vi.stubEnv("NODE_ENV", "development");
    expect(defaultLegalEntity()).toBe("22222222-2222-2222-2222-222222222222");
  });

  it("is empty in production when unset, so identity refuses rather than guesses", () => {
    vi.stubEnv("ZOIKO_DEFAULT_LEGAL_ENTITY_ID", undefined);
    vi.stubEnv("NODE_ENV", "production");
    expect(defaultLegalEntity()).toBe("");
  });
});

describe("ID token checks", () => {
  const claims = () => ({
    iss: ISSUER,
    aud: "zoiko-console",
    sub: "33333333-3333-3333-3333-333333333333",
    tenant_id: "11111111-1111-1111-1111-111111111111",
    nonce: "n-1",
    exp: nowSeconds() + 300,
  });

  it("accepts the token minted for this client and login", () => {
    expect(readIdToken(jwt(claims()), oidcConfig()!, "n-1")?.sub).toBe(claims().sub);
  });

  it.each([
    ["another nonce", { nonce: "n-2" }],
    ["another audience", { aud: "local-dev-cli" }],
    ["another issuer", { iss: "http://evil.example" }],
    ["an expired token", { exp: nowSeconds() - 3600 }],
  ])("refuses %s", (_label, change) => {
    expect(readIdToken(jwt({ ...claims(), ...change }), oidcConfig()!, "n-1")).toBeNull();
  });
});

describe("when an envelope needs renewing", () => {
  it("renews inside the last minute and treats a lapsed envelope as expired", () => {
    const at = (exp: number) => oidcSession({ envelopeExpiresAt: exp, envelopeJwt: jwt({ exp }) });

    expect(envelopeNeedsRenewal(at(nowSeconds() + 240))).toBe(false);
    expect(envelopeNeedsRenewal(at(nowSeconds() + 30))).toBe(true);
    expect(envelopeExpired(at(nowSeconds() + 30))).toBe(false);
    expect(envelopeExpired(at(nowSeconds() - 1))).toBe(true);
  });

  it("never touches a session that has no envelope", () => {
    const session = createDemoSession();
    expect(envelopeNeedsRenewal(session)).toBe(false);
    expect(envelopeExpired(session)).toBe(false);
  });
});

describe("renewSession", () => {
  it("spends the refresh token once however many requests ask at the same moment", async () => {
    const calls = fakeIdentity();
    const session = oidcSession();

    const outcomes = await Promise.all(Array.from({ length: 8 }, () => renewSession(session)));

    expect(calls.token).toHaveLength(1);
    expect(calls.token[0].get("grant_type")).toBe("refresh_token");
    expect(calls.token[0].get("refresh_token")).toBe("refresh-1");
    expect(new Set(outcomes.map((o) => (o.ok ? o.cookie : "")))).toHaveProperty("size", 1);

    const first = outcomes[0];
    expect(first.ok).toBe(true);
    if (!first.ok) return;
    const decoded = decodeSession(first.cookie)!;
    expect(decoded.refreshToken).toBe("refresh-2");
    expect(decoded.sessionContextId).toBe("ctx-2");
    expect(envelopeNeedsRenewal(decoded)).toBe(false);
    expect(decoded.iat).toBe(session.iat);
  });

  it("replays the result to a late request still carrying the spent token", async () => {
    const calls = fakeIdentity();
    const session = oidcSession();

    const first = await renewSession(session);
    const late = await renewSession(session);

    expect(calls.token).toHaveLength(1);
    expect(late).toEqual(first);
  });

  it("ends the session when the provider refuses the refresh token", async () => {
    fakeIdentity({ token: () => json({ error: "invalid_grant", error_description: "the login session has ended" }, 400) });

    expect(await renewSession(oidcSession())).toEqual({ ok: false, reason: "ended" });
  });

  it("reports an outage without ending the session, and retries soon after", async () => {
    const calls = fakeIdentity({ token: () => json({ error: "temporarily_unavailable" }, 503) });

    expect(await renewSession(oidcSession())).toEqual({ ok: false, reason: "unavailable" });
    await renewSession(oidcSession(), Date.now() + 10_000);
    expect(calls.token).toHaveLength(2);
  });

  it("keeps the rotated refresh token when the envelope cannot be resolved yet", async () => {
    fakeIdentity({ resolve: () => json({ error: "upstream_unavailable" }, 503) });
    const session = oidcSession();

    const outcome = await renewSession(session);

    expect(outcome.ok).toBe(true);
    if (!outcome.ok) return;
    const decoded = decodeSession(outcome.cookie)!;
    expect(decoded.refreshToken).toBe("refresh-2");
    expect(decoded.envelopeJwt).toBe(session.envelopeJwt);
  });

  it("ends a session with no refresh token without calling anything", async () => {
    const calls = fakeIdentity();

    expect(await renewSession(oidcSession({ refreshToken: undefined }))).toEqual({ ok: false, reason: "ended" });
    expect(calls.token).toHaveLength(0);
  });
});

// A support agent working under a grant (11 Dec 2026): the envelope is resolved
// with X-Support-Context-Id, and renewal keeps doing so while the grant is
// live. Once identity refuses the grant (ended, expired), renewal drops it and
// the agent carries on under their own access instead of being signed out.
describe("renewSession under a support grant", () => {
  const supportHeader = (init?: RequestInit) => new Headers(init?.headers).get("X-Support-Context-Id");
  const envelope = () => {
    const exp = nowSeconds() + 300;
    return json({ envelope_jwt: jwt({ exp, support_context_id: "sup-1" }), session_context_id: "ctx-3", expires_at: exp });
  };

  it("keeps working under the grant while identity accepts it", async () => {
    const seen: (string | null)[] = [];
    fakeIdentity({ resolve: (init) => (seen.push(supportHeader(init)), envelope()) });

    const outcome = await renewSession(oidcSession({ supportContextId: "sup-1", supportSubjectId: "P-PRIYA" }));

    expect(seen).toEqual(["sup-1"]);
    expect(outcome.ok).toBe(true);
    if (!outcome.ok) return;
    const decoded = decodeSession(outcome.cookie)!;
    expect(decoded.supportContextId).toBe("sup-1");
    expect(decoded.supportSubjectId).toBe("P-PRIYA");
  });

  it("drops an ended grant and keeps the person signed in", async () => {
    const seen: (string | null)[] = [];
    fakeIdentity({
      resolve: (init) => {
        seen.push(supportHeader(init));
        return supportHeader(init)
          ? json({ code: "BREAK_GLASS_REQUIRED", detail: "support context not found" }, 401)
          : json({ envelope_jwt: jwt({ exp: nowSeconds() + 300 }), session_context_id: "ctx-4", expires_at: nowSeconds() + 300 });
      },
    });

    const outcome = await renewSession(oidcSession({ supportContextId: "sup-1", supportSubjectId: "P-PRIYA" }));

    expect(seen).toEqual(["sup-1", null]);
    expect(outcome.ok).toBe(true);
    if (!outcome.ok) return;
    const decoded = decodeSession(outcome.cookie)!;
    expect(decoded.supportContextId).toBeUndefined();
    expect(decoded.supportSubjectId).toBeUndefined();
    expect(decoded.sessionContextId).toBe("ctx-4");
  });

  it("drops an expired grant the same way", async () => {
    fakeIdentity({
      resolve: (init) =>
        supportHeader(init)
          ? json({ code: "BREAK_GLASS_EXPIRED", detail: "support context expired" }, 401)
          : json({ envelope_jwt: jwt({ exp: nowSeconds() + 300 }), session_context_id: "ctx-5", expires_at: nowSeconds() + 300 }),
    });
    const outcome = await renewSession(oidcSession({ supportContextId: "sup-1", supportSubjectId: "P-PRIYA" }));
    expect(outcome.ok && decodeSession(outcome.cookie)!.supportContextId).toBeUndefined();
  });

  it("still ends the session when identity refuses the person, not the grant", async () => {
    fakeIdentity({ resolve: () => json({ code: "session_invalid", detail: "the session has ended" }, 401) });
    expect(await renewSession(oidcSession({ supportContextId: "sup-1" }))).toEqual({ ok: false, reason: "ended" });
  });
});

describe("outage sign-ins", () => {
  it("a local session made during an identity outage (or before the reason was recorded) counts; others do not", () => {
    const local = createDemoSession();
    expect(isOutageSignIn({ ...local, localSignIn: "identity_unreachable" })).toBe(true);
    expect(isOutageSignIn(local)).toBe(true); // legacy cookie: no envelope, no reason
    // The identity service answered but does not know the account: ending it
    // would send the reader back to /login on every page.
    expect(isOutageSignIn({ ...local, localSignIn: "not_in_identity" })).toBe(false);
    expect(isOutageSignIn({ ...local, envelopeJwt: jwt({ exp: 1 }) })).toBe(false);
    expect(isOutageSignIn({ ...local, refreshToken: "rt" })).toBe(false);
  });

  it("probes identity-context-svc /health once per 15 s, shared by concurrent callers", async () => {
    const fetchMock = vi.fn(async () => new Response("{}", { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    const t = 10_000_000;
    const [a, b] = await Promise.all([identityAnswering(t), identityAnswering(t)]);
    expect([a, b]).toEqual([true, true]);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(String((fetchMock.mock.calls[0] as unknown[])[0])).toMatch(/\/health$/);
    vi.unstubAllGlobals();
  });
});

// Found live on 10 Dec 2026: an administrator ended a person's session from the
// Identity Context console, and the person kept using the console until their
// envelope came up for renewal (up to five minutes), because proxy.ts asked
// identity nothing while the envelope was current.
describe("sessionLiveness", () => {
  function introspect(answer: () => Response | Promise<Response>) {
    const bodies: string[] = [];
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (!url.endsWith("/v1/context/session/introspect")) throw new Error(`unexpected fetch ${url}`);
      bodies.push(String(init?.body));
      return answer();
    });
    vi.stubGlobal("fetch", fetchMock);
    return { fetchMock, bodies };
  }
  const current = () => oidcSession({ envelopeJwt: jwt({ exp: nowSeconds() + 240 }), envelopeExpiresAt: nowSeconds() + 240 });

  it("asks identity-context-svc about the session's own envelope and reports a live one", async () => {
    const s = current();
    const { bodies } = introspect(() => json({ active: true }));
    expect(await sessionLiveness(s)).toBe("live");
    expect(JSON.parse(bodies[0])).toEqual({ token: s.envelopeJwt });
  });

  it("reports a session an administrator or a risk escalation ended as ended", async () => {
    for (const reason of ["ADMIN_REVOKE", "RISK_ESCALATION", "LOGOUT", "PRINCIPAL_NOT_ACTIVE"]) {
      resetRenewalStateForTests();
      introspect(() => json({ active: false, reason }));
      expect(await sessionLiveness(current())).toBe("ended");
    }
  });

  it("does not end a session when it cannot tell: an outage, or a token identity cannot verify (renewal decides that)", async () => {
    introspect(() => json({ error: "session_status_unavailable" }, 503));
    expect(await sessionLiveness(current())).toBe("unknown");
    resetRenewalStateForTests();
    introspect(() => Promise.reject(new Error("ECONNREFUSED")));
    expect(await sessionLiveness(current())).toBe("unknown");
    resetRenewalStateForTests();
    introspect(() => json({ active: false, reason: "INVALID_TOKEN" }));
    expect(await sessionLiveness(current())).toBe("unknown");
  });

  it("asks once per envelope per 10 s, shared by a page load's concurrent requests", async () => {
    const s = current();
    const { fetchMock } = introspect(() => json({ active: true }));
    const t = 20_000_000;
    expect(await Promise.all([sessionLiveness(s, t), sessionLiveness(s, t)])).toEqual(["live", "live"]);
    expect(await sessionLiveness(s, t + 9_000)).toBe("live");
    expect(fetchMock).toHaveBeenCalledTimes(1);
    await sessionLiveness(s, t + 10_001);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("asks nothing for a session with no envelope", async () => {
    const { fetchMock } = introspect(() => json({ active: true }));
    expect(await sessionLiveness(createDemoSession())).toBe("unknown");
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
