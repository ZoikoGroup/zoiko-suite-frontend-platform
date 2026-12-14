import { describe, expect, it } from "vitest";
import { isPrincipalId } from "./principal-id";

// Identity issues two principal ID formats: the seeded demo accounts carry
// UUIDs, and every account created since carries a ULID. The authorization
// service stores both as text.
describe("isPrincipalId", () => {
  it("accepts a UUID", () => {
    expect(isPrincipalId("33333333-3333-3333-3333-333333333333")).toBe(true);
    expect(isPrincipalId("5eed0000-0000-4000-8000-00000000A001")).toBe(true);
  });

  it("accepts a ULID", () => {
    expect(isPrincipalId("01M9HRKCBXJ4RNBR2BNQPEPKXT")).toBe(true);
    expect(isPrincipalId("01m9hrkcbxj4rnbr2bnqpepkxt")).toBe(true);
  });

  it("refuses anything else", () => {
    expect(isPrincipalId("")).toBe(false);
    expect(isPrincipalId("arjun.test@zoikosuite.com")).toBe(false);
    expect(isPrincipalId("01M9HRKCBXJ4RNBR2BNQPEPKX")).toBe(false); // 25 characters
    expect(isPrincipalId("01M9HRKCBXJ4RNBR2BNQPEPKXTU")).toBe(false); // 27 characters
    expect(isPrincipalId("01M9HRKCBXJ4RNBR2BNQPEPKXI")).toBe(false); // I is not Crockford base32
    expect(isPrincipalId("33333333-3333-3333-3333-33333333333")).toBe(false);
  });
});
