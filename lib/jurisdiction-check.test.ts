import { describe, expect, it } from "vitest";
import { ipFacts, jurisdictionCheckText } from "@/lib/api/legal-registers";

describe("jurisdiction code checks", () => {
  it("reads only the registry's own confirmation as known", () => {
    expect(jurisdictionCheckText("VERIFIED")).toBe("Known to the jurisdiction registry");
    expect(jurisdictionCheckText("UNKNOWN_TO_RULES_SERVICE")).toBe("Not known to the jurisdiction registry");
    expect(jurisdictionCheckText("RETIRED")).toBe("Retired in the jurisdiction registry");
    expect(jurisdictionCheckText("AMBIGUOUS")).toBe("Ambiguous in the jurisdiction registry");
    expect(jurisdictionCheckText("NOT_APPLICABLE")).toBe("Whole entity");
  });

  it("never turns a missing or unrecognised value into a confirmation", () => {
    expect(jurisdictionCheckText("NOT_CHECKED")).toBe("Not checked");
    expect(jurisdictionCheckText(undefined)).toBe("Not checked");
    expect(jurisdictionCheckText("")).toBe("Not checked");
    expect(jurisdictionCheckText("MAYBE")).toBe("Not checked");
  });

  it("states the check of a priority country on the asset facts", () => {
    const facts = ipFacts({ ip_type: "TRADEMARK", priority_date: "2024-01-10", priority_country: "GB", priority_application_no: "A1", priority_country_check: "VERIFIED" });
    const priority = facts.find(([k]) => k === "Priority")?.[1] ?? "";
    expect(priority).toContain("country: known to the jurisdiction registry");
    const unchecked = ipFacts({ ip_type: "TRADEMARK", priority_date: "2024-01-10", priority_country: "GB", priority_application_no: "A1" });
    expect(unchecked.find(([k]) => k === "Priority")?.[1]).toContain("country: not checked");
  });
});
