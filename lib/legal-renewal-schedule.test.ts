import { describe, expect, it } from "vitest";
import { renewalNoticeText, renewalScheduleLines, type RenewalScheduleItem } from "./api/legal-registers";

const item = (over: Partial<RenewalScheduleItem> = {}): RenewalScheduleItem => ({ permit_id: "P1", title: "Operating permit", authority: "City council", jurisdiction_id: "GB", status: "ACTIVE", expires_on: "2027-03-01", days_to_expiry: 70, lead_days: 90, lead_source: "DEFAULT", notice_from: "2026-12-01", renewal_applied: false, date_basis: "DATE_ONLY", ...over });

describe("permit renewal schedule", () => {
  it("says where the lead time came from, and that it is not a legal period", () => {
    expect(renewalScheduleLines(item()).join(" ")).toContain("the default, no setting made");
    expect(renewalScheduleLines(item({ lead_source: "JURISDICTION_PROFILE" })).join(" ")).toContain("your setting for this jurisdiction");
    expect(renewalScheduleLines(item({ lead_source: "ENTITY_PROFILE" })).join(" ")).toContain("your setting for the entity");
  });

  it("always states the date is as stored and not verified", () => {
    expect(renewalScheduleLines(item()).join(" ")).toContain("not verified with the authority");
  });

  it("shows the renewal application reference as not verified", () => {
    const t = renewalScheduleLines(item({ renewal_applied: true, renewal_application_ref: "APP-9" })).join(" ");
    expect(t).toContain("APP-9 (not verified)");
    expect(renewalScheduleLines(item()).join(" ")).toContain("no renewal application recorded");
  });

  it("classifies the notice from the register's dates only", () => {
    expect(renewalNoticeText(item({ notice_from: "2027-01-10" }), "2026-12-21")).toBe("notice from 2027-01-10");
    expect(renewalNoticeText(item({ notice_from: "2026-12-21" }), "2026-12-21")).toBe("notice due today");
    expect(renewalNoticeText(item({ notice_from: "2026-12-01" }), "2026-12-21")).toBe("notice date passed");
    expect(renewalNoticeText(item({ renewal_applied: true }), "2026-12-21")).toBe("renewal applied for");
    expect(renewalNoticeText(item({ days_to_expiry: -3 }), "2026-12-21")).toBe("expired 3 days ago");
  });
});
