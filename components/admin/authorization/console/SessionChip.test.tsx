// The session chip's Sign in link returns the reader to the page that showed
// it, not to the Authorization console the chip was first written for.

import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { SessionPayload } from "@/lib/auth";

const trust = vi.hoisted(() => ({ value: { signed: false, mfa: false, renews: false } as Record<string, unknown> }));

// The real sessionTrust lives in a server module (next/headers); the chip only needs its verdict.
vi.mock("@/lib/authz-inbox", () => ({ sessionTrust: () => trust.value }));

import { SessionChip } from "./SessionChip";

const session = { email: "a@example.com", name: "A", role: "admin", iat: 0 } as SessionPayload;

afterEach(cleanup);

describe("SessionChip", () => {
  it("sends an unsigned session to sign in and back to the page it was on", () => {
    trust.value = { signed: false, mfa: false, renews: false };
    render(<SessionChip session={session} now={Date.now()} returnTo="/admin/identity" />);
    expect(screen.getByText(/Not signed in through identity service/)).toBeTruthy();
    expect(screen.getByRole("link", { name: "Sign in" }).getAttribute("href")).toBe("/login?redirect=%2Fadmin%2Fidentity");
  });

  it("sends an ended session back to its own page too", () => {
    const now = Date.now();
    trust.value = { signed: true, mfa: true, renews: false, expiresAt: Math.floor(now / 1000) - 60 };
    render(<SessionChip session={session} now={now} returnTo="/admin/account/security" />);
    expect(screen.getByText(/Secure session ended/)).toBeTruthy();
    expect(screen.getByRole("link", { name: "Sign in" }).getAttribute("href")).toBe("/login?redirect=%2Fadmin%2Faccount%2Fsecurity");
  });
});
