import { describe, expect, it } from "vitest";
import { passwordRefusal } from "@/lib/sign-in-refusal";

// Decided 11 Dec 2026: 1st and 2nd wrong passwords say only "try again"; the
// 3rd warns that 2 tries are left, the 4th that 1 is left; the 5th locks the
// account until an administrator unlocks it. The count comes from the
// identity service, never from a number fixed here.
describe("passwordRefusal", () => {
  it("says only 'try again' when no warning is due", () => {
    expect(passwordRefusal("invalid_credentials")).toEqual({ status: 401, error: "Wrong email or password. Try again." });
  });

  it("warns at 2 tries left", () => {
    expect(passwordRefusal("invalid_credentials", 2)).toEqual({
      status: 401,
      error: "Wrong email or password. Try again. You have 2 tries left before your account is locked.",
      attemptsLeft: 2,
    });
  });

  it("warns at 1 try left", () => {
    expect(passwordRefusal("invalid_credentials", 1)).toEqual({
      status: 401,
      error: "Wrong email or password. You have 1 try left before your account is locked.",
      attemptsLeft: 1,
    });
  });

  it("reports the lock and who can lift it", () => {
    expect(passwordRefusal("account_locked")).toEqual({
      status: 423,
      error: "Your account is locked after too many wrong passwords. Contact your administrator.",
      locked: true,
    });
  });

  it("keeps the other refusals as they were", () => {
    expect(passwordRefusal("throttled").status).toBe(429);
    expect(passwordRefusal("expired").error).toBe("That sign-in took too long. Enter your email and password again.");
  });
});
