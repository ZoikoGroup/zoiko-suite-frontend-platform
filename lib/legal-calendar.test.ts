import { describe, expect, it } from "vitest";
import { buildLegalCalendar, stateOf } from "./legal-calendar";

const ok = <T,>(data: T) => ({ ok: true as const, data });
const down = { ok: false as const, error: { kind: "unreachable" as const, status: 0, message: "contract-lifecycle-svc is unreachable" } };
const today = "2026-12-15";

describe("legal calendar", () => {
  it("judges a date against today", () => {
    expect(stateOf("2026-12-14", today)).toBe("OVERDUE");
    expect(stateOf("2026-12-15", today)).toBe("DUE_SOON");
    expect(stateOf("2027-01-14", today)).toBe("DUE_SOON");
    expect(stateOf("2027-01-15", today)).toBe("OPEN");
  });

  it("merges the four sources, overdue first, and drops what is not owed", () => {
    const cal = buildLegalCalendar({
      today,
      matters: ok({ deadlines: [{ deadline_id: "d1", matter_id: "m1", matter_title: "Acme v Zoiko", title: "File defence", due_date: "2026-12-20", basis: "order", effective_status: "OPEN" }] }),
      fees: ok({ fees: [
        { fee_id: "f1", asset_id: "a1", asset_title: "ZOIKO mark", fee_type: "RENEWAL", description: "Year 6", amount: "450.00", currency: "GBP", due_date: "2026-12-17", status: "DUE", effective_status: "DUE", payment_verified: false },
        { fee_id: "f2", asset_id: "a1", fee_type: "ANNUITY", description: "Paid already", amount: "10.00", currency: "GBP", due_date: "2026-12-10", status: "PAID", effective_status: "PAID", payment_verified: false },
      ] }),
      ip: ok({ deadlines: [{ deadline_id: "d2", asset_id: "a1", asset_title: "ZOIKO mark", kind: "RENEWAL", title: "Renew", due_date: "2026-12-01", effective_status: "OVERDUE" }] }),
      conditions: ok({ conditions: [
        { condition_id: "c1", permit_id: "p1", permit_title: "Operating permit", description: "Annual return", due_date: "2027-06-01", effective_status: "OPEN" },
        { condition_id: "c2", permit_id: "p1", description: "Standing", effective_status: "OPEN" },
        { condition_id: "c3", permit_id: "p1", description: "Done", due_date: "2026-11-01", effective_status: "MET" },
      ] }),
      permits: ok({ permits: [
        { permit_id: "p1", permit_type: "OPERATING_PERMIT", title: "Operating permit", authority: "A", jurisdiction_id: "GB", status: "ACTIVE", effective_status: "ACTIVE", expires_on: "2027-03-01", authority_verified: false },
        { permit_id: "p2", permit_type: "OTHER", title: "Revoked", authority: "A", jurisdiction_id: "GB", status: "REVOKED", effective_status: "REVOKED", expires_on: "2027-03-01", authority_verified: false },
      ] }),
    });
    expect(cal.items.map((i) => i.key)).toEqual(["i-d2", "f-f1", "m-d1", "p-p1", "c-c1"]);
    expect(cal.items[0].state).toBe("OVERDUE");
    expect(cal.sources.every((s) => s.ok)).toBe(true);
  });

  it("reports a source that failed instead of treating it as empty", () => {
    const cal = buildLegalCalendar({ today, matters: down, ip: ok({ deadlines: [] }), fees: ok({ fees: [] }), conditions: ok({ conditions: [] }), permits: ok({ permits: [] }) });
    const matters = cal.sources.find((s) => s.source === "MATTER")!;
    expect(matters.ok).toBe(false);
    expect(matters.error).toContain("unreachable");
    expect(cal.items).toEqual([]);
  });
});

describe("paused matters", () => {
  it("shows a deadline on a paused matter as PAUSED, not overdue, and ranks it last", () => {
    const cal = buildLegalCalendar({
      today: "2026-12-15",
      matters: ok({ deadlines: [{ deadline_id: "d1", matter_id: "m1", title: "File", due_date: "2026-11-01", basis: "order", effective_status: "ON_HOLD" }] }),
      ip: ok({ deadlines: [{ deadline_id: "d2", asset_id: "a1", kind: "RENEWAL", title: "Renew", due_date: "2027-09-01", effective_status: "OPEN" }] }),
      fees: ok({ fees: [] }),
      conditions: ok({ conditions: [] }),
      permits: ok({ permits: [] }),
    });
    expect(cal.items.map((i) => [i.key, i.state])).toEqual([["i-d2", "OPEN"], ["m-d1", "PAUSED"]]);
  });
});

describe("register dates beyond deadlines", () => {
  const base = { today: "2026-12-15", matters: ok({ deadlines: [] }), ip: ok({ deadlines: [] }), fees: ok({ fees: [] }), conditions: ok({ conditions: [] }), permits: ok({ permits: [] }) };
  const asset = (over: object) => ({ asset_id: "a1", ip_type: "TRADEMARK", title: "ZOIKO", status: "REGISTERED", effective_status: "REGISTERED", registry_verified: false, ...over });
  const officer = (over: object) => ({ appointment_id: "o1", legal_entity_id: "E", person_id: "alice", office_category: "DIRECTOR", office_title: "Director", status: "APPOINTED", effective_status: "ACTIVE", term_start: "2026-01-01", person_identity: "UNVERIFIED", eligibility: "NOT_CHECKED", ...over });

  it("adds a registered right's expiry and an appointed officer's term end, each saying what it rests on", () => {
    const cal = buildLegalCalendar({
      ...base,
      ipAssets: ok({ assets: [asset({ expires_on: "2027-01-10", expiry_basis: "DATE_ONLY" }), asset({ asset_id: "a2", status: "EXPIRED", expires_on: "2026-01-01" }), asset({ asset_id: "a3" })] }),
      officers: ok({ officers: [officer({ term_end: "2026-12-31" }), officer({ appointment_id: "o2", status: "RESIGNED", term_end: "2026-12-31" }), officer({ appointment_id: "o3" })] }),
    });
    expect(cal.items.map((i) => i.key)).toEqual(["o-o1", "x-a1"]);
    const x = cal.items.find((i) => i.key === "x-a1")!;
    expect(x.source).toBe("IP_EXPIRY");
    expect(x.note).toContain("not the issuing office's own finding");
    const o = cal.items.find((i) => i.key === "o-o1")!;
    expect(o.tab).toBe("officers");
    expect(o.note).toContain("resignation or removal");
  });

  it("states no basis on an expiry the office or authority recorded", () => {
    const cal = buildLegalCalendar({ ...base, ipAssets: ok({ assets: [asset({ expires_on: "2027-01-10", expiry_basis: "AUTHORITY_EVIDENCE" })] }) });
    expect(cal.items[0].note).toBeUndefined();
  });

  it("reports an unreadable register, and adds the sources only when they were read", () => {
    const failed = buildLegalCalendar({ ...base, ipAssets: down, officers: ok({ officers: [] }) });
    expect(failed.sources.find((s) => s.source === "IP_EXPIRY")!.ok).toBe(false);
    expect(failed.sources.find((s) => s.source === "OFFICER_TERM")!.ok).toBe(true);
    expect(buildLegalCalendar(base).sources.map((s) => s.source)).not.toContain("IP_EXPIRY");
  });
});
