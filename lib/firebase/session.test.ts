// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { MAX_SIGN_IN_AGE_SECONDS, principalFromUid, readClaim, sessionFromToken, type FirebaseIdentity } from "./session";
import { firebaseMessage } from "./client";
import { firebaseWebConfig } from "./config";

const NOW = Date.UTC(2026, 11, 2, 9);
const nowSec = NOW / 1000;

function token(over: Partial<FirebaseIdentity> = {}): FirebaseIdentity {
  return {
    uid: "uid-123",
    email: "Shashi@Example.test",
    email_verified: true,
    name: "Shashi",
    auth_time: nowSec - 10,
    firebase: { sign_in_provider: "google.com" },
    zoiko: { role: "Platform Administrator" },
    ...over,
  };
}

describe("sessionFromToken", () => {
  it("issues a console session for a granted account", () => {
    const r = sessionFromToken(token(), NOW);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.session).toMatchObject({
      email: "shashi@example.test",
      name: "Shashi",
      role: "Platform Administrator",
      tenantId: "11111111-1111-1111-1111-111111111111",
      legalEntityId: "22222222-2222-2222-2222-222222222222",
      authProvider: "firebase",
      firebaseUid: "uid-123",
      iat: NOW,
    });
    expect(r.session.principalId).toBe(principalFromUid("uid-123"));
  });

  it("uses the ids and name the grant names", () => {
    const r = sessionFromToken(
      token({
        zoiko: {
          role: "Tax Officer",
          name: "Tax Desk",
          principalId: "33333333-3333-3333-3333-333333333333",
          tenantId: "44444444-4444-4444-4444-444444444444",
          legalEntityId: "55555555-5555-5555-5555-555555555555",
        },
      }),
      NOW,
    );
    expect(r.ok && r.session).toMatchObject({
      name: "Tax Desk",
      role: "Tax Officer",
      principalId: "33333333-3333-3333-3333-333333333333",
      tenantId: "44444444-4444-4444-4444-444444444444",
      legalEntityId: "55555555-5555-5555-5555-555555555555",
    });
  });

  it("refuses an account with no console grant", () => {
    const r = sessionFromToken(token({ zoiko: undefined }), NOW);
    expect(r).toMatchObject({ ok: false, status: 403 });
    expect(sessionFromToken(token({ zoiko: { role: "  " } }), NOW)).toMatchObject({ ok: false, status: 403 });
  });

  it("refuses an unverified email/password account even when granted", () => {
    const r = sessionFromToken(token({ email_verified: false, firebase: { sign_in_provider: "password" } }), NOW);
    expect(r).toMatchObject({ ok: false, status: 403, reason: "unverified" });
    // A provider account vouches for its own email.
    expect(sessionFromToken(token({ email_verified: false, firebase: { sign_in_provider: "microsoft.com" } }), NOW).ok).toBe(true);
  });

  it("refuses a token from an old sign-in", () => {
    const r = sessionFromToken(token({ auth_time: nowSec - MAX_SIGN_IN_AGE_SECONDS - 1 }), NOW);
    expect(r).toMatchObject({ ok: false, status: 401 });
  });

  it("refuses an account with no email", () => {
    expect(sessionFromToken(token({ email: undefined }), NOW)).toMatchObject({ ok: false, status: 403 });
  });

  it("ignores grant ids that are not UUIDs", () => {
    const r = sessionFromToken(token({ zoiko: { role: "Viewer", principalId: "not-a-uuid" } }), NOW);
    expect(r.ok && r.session.principalId).toBe(principalFromUid("uid-123"));
  });
});

describe("helpers", () => {
  it("derives a stable UUID per uid", () => {
    expect(principalFromUid("a")).toBe(principalFromUid("a"));
    expect(principalFromUid("a")).not.toBe(principalFromUid("b"));
    expect(principalFromUid("a")).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-5[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  });

  it("reads only a claim with a role", () => {
    expect(readClaim(null)).toBeNull();
    expect(readClaim({ name: "x" })).toBeNull();
    expect(readClaim({ role: "Admin", extra: 1 })).toEqual({ role: "Admin", name: undefined, principalId: undefined, tenantId: undefined, legalEntityId: undefined });
  });

  it("explains Firebase errors in plain words", () => {
    expect(firebaseMessage("auth/invalid-credential")).toBe("Invalid email or password.");
    expect(firebaseMessage("auth/operation-not-allowed", "apple")).toBe("Sign-in with Apple is not set up for this console yet.");
    expect(firebaseMessage("auth/something-new")).toBe("Sign-in did not complete. Try again.");
  });
});

// ── routes ───────────────────────────────────────────────────────────────────

const verifySignIn = vi.fn();
vi.mock("@/lib/firebase/admin", () => ({ verifySignIn: (t: string) => verifySignIn(t) }));

const FIREBASE_ENV = {
  NEXT_PUBLIC_ZOIKO_AUTH_PROVIDER: "firebase",
  NEXT_PUBLIC_FIREBASE_API_KEY: "key",
  NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN: "demo.firebaseapp.com",
  NEXT_PUBLIC_FIREBASE_PROJECT_ID: "demo",
};

function post(path: string, body: unknown) {
  return new NextRequest(`http://localhost${path}`, { method: "POST", body: JSON.stringify(body), headers: { "Content-Type": "application/json" } });
}

describe("Firebase mode", () => {
  beforeEach(() => {
    for (const [k, v] of Object.entries(FIREBASE_ENV)) vi.stubEnv(k, v);
    verifySignIn.mockReset();
  });
  afterEach(() => vi.unstubAllEnvs());

  it("reads the web config only when switched on", () => {
    expect(firebaseWebConfig()).toEqual({ apiKey: "key", authDomain: "demo.firebaseapp.com", projectId: "demo" });
    vi.stubEnv("NEXT_PUBLIC_ZOIKO_AUTH_PROVIDER", "");
    expect(firebaseWebConfig()).toBeNull();
  });

  it("/api/auth/firebase sets the session cookie for a granted account", async () => {
    verifySignIn.mockResolvedValue({ ok: true, token: token({ auth_time: Date.now() / 1000 - 5 }) });
    const { POST } = await import("@/app/api/auth/firebase/route");
    const res = await POST(post("/api/auth/firebase", { idToken: "t" }));
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ success: true, identityProvider: "firebase" });
    expect(res.cookies.get("zoiko_session")?.value).toBeTruthy();
    expect(verifySignIn).toHaveBeenCalledWith("t");
  });

  it("/api/auth/firebase refuses an ungranted account and sets no cookie", async () => {
    verifySignIn.mockResolvedValue({ ok: true, token: token({ zoiko: undefined, auth_time: Date.now() / 1000 - 5 }) });
    const { POST } = await import("@/app/api/auth/firebase/route");
    const res = await POST(post("/api/auth/firebase", { idToken: "t" }));
    expect(res.status).toBe(403);
    expect(res.cookies.get("zoiko_session")).toBeUndefined();
    expect((await res.json()).reason).toBeUndefined();
  });

  it("/api/auth/firebase marks an unverified password account so the login page can resend the link", async () => {
    verifySignIn.mockResolvedValue({
      ok: true,
      token: token({ email_verified: false, firebase: { sign_in_provider: "password" }, auth_time: Date.now() / 1000 - 5 }),
    });
    const { POST } = await import("@/app/api/auth/firebase/route");
    const res = await POST(post("/api/auth/firebase", { idToken: "t" }));
    expect(res.status).toBe(403);
    expect(await res.json()).toMatchObject({ reason: "unverified" });
    expect(res.cookies.get("zoiko_session")).toBeUndefined();
  });

  it("/api/auth/firebase answers 401 for a bad token and 503 when Firebase is unreachable", async () => {
    const { POST } = await import("@/app/api/auth/firebase/route");
    verifySignIn.mockResolvedValue({ ok: false, kind: "invalid", detail: "auth/argument-error" });
    expect((await POST(post("/api/auth/firebase", { idToken: "t" }))).status).toBe(401);
    verifySignIn.mockResolvedValue({ ok: false, kind: "unavailable", detail: "ENOTFOUND" });
    expect((await POST(post("/api/auth/firebase", { idToken: "t" }))).status).toBe(503);
    expect((await POST(post("/api/auth/firebase", {}))).status).toBe(400);
  });

  it("/api/auth/login refuses passwords: Firebase is the only door", async () => {
    const { POST } = await import("@/app/api/auth/login/route");
    const res = await POST(post("/api/auth/login", { email: "admin@zoikosuite.com", password: "Zoiko@Governance1" }));
    expect(res.status).toBe(409);
    expect(res.cookies.get("zoiko_session")).toBeUndefined();
  });

  it("/api/auth/firebase is off when Firebase is not switched on", async () => {
    vi.stubEnv("NEXT_PUBLIC_ZOIKO_AUTH_PROVIDER", "");
    const { POST } = await import("@/app/api/auth/firebase/route");
    expect((await POST(post("/api/auth/firebase", { idToken: "t" }))).status).toBe(404);
    expect(verifySignIn).not.toHaveBeenCalled();
  });
});
