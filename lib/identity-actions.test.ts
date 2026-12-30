// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";

// Unlock account (11 Dec 2026): a password locked after too many wrong tries
// holds until an administrator unlocks it from the Identity drawer.

const unlock = vi.fn();

vi.mock("next/headers", () => ({ cookies: async () => ({ get: () => ({ value: "session" }) }) }));
vi.mock("@/lib/auth", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/auth")>()),
  decodeSession: () => ({ email: "admin@zoikosuite.com", principalId: "P-ADMIN", tenantId: "T-1" }),
  toIdentity: (s: unknown) => s,
}));
vi.mock("@/lib/api/identity", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/api/identity")>()),
  unlockPrincipalPassword: (...args: unknown[]) => unlock(...args),
}));

import { identityCommand } from "@/app/admin/identity/actions";

const IDLE = { status: "idle" as const, message: "" };

function form(fields: Record<string, string>): FormData {
  const fd = new FormData();
  for (const [k, v] of Object.entries(fields)) fd.set(k, v);
  return fd;
}

beforeEach(() => unlock.mockReset());

describe("identityCommand password_unlock", () => {
  it("needs a reason", async () => {
    const r = await identityCommand(IDLE, form({ command: "password_unlock", id: "P-ALICE" }));
    expect(r.status).toBe("error");
    expect(unlock).not.toHaveBeenCalled();
  });

  it("unlocks with the reason and says they can sign in again", async () => {
    unlock.mockResolvedValue({ ok: true, status: 200, data: { principal_id: "P-ALICE", unlocked: true } });
    const r = await identityCommand(IDLE, form({ command: "password_unlock", id: "P-ALICE", reason_code: "IDENTITY_CONFIRMED" }));
    expect(unlock).toHaveBeenCalledWith(expect.objectContaining({ principalId: "P-ADMIN" }), "P-ALICE", "IDENTITY_CONFIRMED", expect.any(String));
    expect(r).toEqual({ status: "done", message: "Unlocked. They can sign in with their password now." });
  });

  it("says so when nothing was locked", async () => {
    unlock.mockResolvedValue({ ok: true, status: 200, data: { principal_id: "P-ALICE", unlocked: false } });
    const r = await identityCommand(IDLE, form({ command: "password_unlock", id: "P-ALICE", reason_code: "IDENTITY_CONFIRMED" }));
    expect(r).toEqual({ status: "done", message: "Not locked: their password was not locked. Nothing changed." });
  });

  it("asks for the administrator's own code when the service wants a fresh second factor", async () => {
    unlock.mockResolvedValue({
      ok: false,
      error: { kind: "http", status: 403, message: "step_up_required", body: { code: "step_up_required" } },
    });
    const r = await identityCommand(IDLE, form({ command: "password_unlock", id: "P-ALICE", reason_code: "IDENTITY_CONFIRMED" }));
    expect(r.status).toBe("step_up");
  });
});
