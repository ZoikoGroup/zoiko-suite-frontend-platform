import { describe, expect, it } from "vitest";
import type { Intent, TemplateVersion } from "@/lib/api/ncd";
import {
  approvalPlan,
  communicationMoves,
  contractText,
  idFrom,
  noticeMoves,
  parseVariableContract,
  parseVariables,
  placeholders,
  purposeDefaults,
  templateMoves,
  words,
} from "./ncd-console";

const tv = (id: string, status: string, author = "maker"): TemplateVersion => ({
  template_version_id: id,
  template_id: "t",
  version: 1,
  intent_id: "i",
  intent_version: 1,
  channel: "EMAIL",
  locale: "en-GB",
  subject: "",
  body: "",
  content_hash: "",
  status,
  created_by_principal_id: author,
  created_at: "",
});

const intent = (status: string, author = "maker") => ({ intent_id: "i", version: 1, status, created_by_principal_id: author }) as unknown as Intent;

describe("parseVariables", () => {
  it("reads name=value lines, skipping blanks and comments", () => {
    expect(parseVariables("name = Priya\n\n# note\namount=£12 = paid")).toEqual({ ok: true, variables: { name: "Priya", amount: "£12 = paid" } });
  });
  it("names the bad line", () => {
    expect(parseVariables("ok=1\njust text")).toEqual({ ok: false, error: "Line 2: write each value as name=value." });
    expect(parseVariables("1x=2").ok).toBe(false);
  });
});

describe("parseVariableContract", () => {
  it("reads required, optional and typed variables", () => {
    const r = parseVariableContract("name, due:date\namount?:money");
    expect(r).toEqual({
      ok: true,
      contract: [
        { name: "name", type: "string", required: true, sensitivity: "S0" },
        { name: "due", type: "date", required: true, sensitivity: "S0" },
        { name: "amount", type: "money", required: false, sensitivity: "S0" },
      ],
    });
    expect(r.ok && contractText(r.contract)).toBe("name, due:date, amount?:money");
  });
  it("refuses duplicates and unknown types", () => {
    expect(parseVariableContract("a, a").ok).toBe(false);
    expect(parseVariableContract("a:blob").ok).toBe(false);
    expect(parseVariableContract("").ok).toBe(true);
  });
});

describe("placeholders and defaults", () => {
  it("lists the {{names}} a template uses once each", () => {
    expect(placeholders("Hi {{name}}, {{ name }} owes {{amount}}")).toEqual(["name", "amount"]);
  });
  it("gives a regulated notice evidence E2 or higher", () => {
    expect(purposeDefaults("REGULATED_RIGHTS_AFFECTING").evidence >= "E2").toBe(true);
    expect(purposeDefaults("OPERATIONAL_WORKFLOW")).toEqual({ sensitivity: "S1", urgency: "U1", evidence: "E1" });
  });
});

describe("templateMoves", () => {
  it("never offers approval to the author", () => {
    expect(templateMoves(tv("1", "REVIEW"), "maker")).toEqual([]);
    expect(templateMoves(tv("1", "REVIEW"), "checker")).toEqual(["approve", "reject"]);
    expect(templateMoves(tv("1", "DRAFT"), "maker")).toEqual(["validate"]);
    expect(templateMoves(tv("1", "PUBLISHED"), "x")).toEqual(["retire"]);
  });
});

describe("approvalPlan", () => {
  it("activates, approves and publishes what a checker may", () => {
    const p = approvalPlan(intent("DRAFT"), [tv("a", "REVIEW"), tv("b", "APPROVED"), tv("c", "DRAFT"), tv("d", "REVIEW", "checker")], "checker");
    expect(p).toEqual({ activate: true, approve: ["a"], publish: ["a", "b"], blockedOwn: 1, anything: true });
  });
  it("does nothing for the maker's own drafts", () => {
    const p = approvalPlan(intent("DRAFT"), [tv("a", "REVIEW")], "maker");
    expect(p.anything).toBe(false);
    expect(p.blockedOwn).toBe(2);
  });
});

describe("moves by state", () => {
  it("offers communication moves by lifecycle", () => {
    expect(communicationMoves({ lifecycle_state: "CREATED" })).toMatchObject({ prepare: true, dispatch: false, cancel: true, resend: false });
    expect(communicationMoves({ lifecycle_state: "PREPARED" })).toMatchObject({ dispatch: true, cancel: true });
    expect(communicationMoves({ lifecycle_state: "COMPLETED" })).toMatchObject({ cancel: false, resend: true, misdelivery: true });
  });
  it("leaves NCD-owned deliveries to the communication", () => {
    expect(noticeMoves("FAILED", "FAILED", false)).toEqual({ cancel: false, resend: true, resolve: false });
    expect(noticeMoves("DELIVERY_UNKNOWN", "PENDING_UNKNOWN", false)).toEqual({ cancel: false, resend: false, resolve: true });
    expect(noticeMoves("FAILED", "FAILED", true)).toEqual({ cancel: false, resend: false, resolve: false });
    expect(noticeMoves("RETRY_SCHEDULED", "PENDING", false).cancel).toBe(true);
  });
});

describe("idFrom and words", () => {
  it("takes a bare id or a console link", () => {
    const id = "19ff4906-12ac-41aa-a413-6a09779901ad";
    expect(idFrom(` ${id.toUpperCase()} `)).toBe(id);
    expect(idFrom(`http://localhost:3000/admin/notifications/deliveries?tab=sends&approval=${id}`)).toBe(id);
    expect(idFrom("nope")).toBeNull();
  });
  it("turns states into words", () => {
    expect(words("DELIVERED_TO_INBOX")).toBe("Delivered to inbox");
    expect(words(undefined)).toBe("—");
  });
});
