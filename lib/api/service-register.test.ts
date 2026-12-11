import { describe, expect, it } from "vitest";
import { REGISTER_DOMAINS, ownerCountMismatch, summarize, type RegisterService } from "./service-register";

describe("service register", () => {
  it("has the thirteen domains of the design, numbered in order", () => {
    expect(REGISTER_DOMAINS).toHaveLength(13);
    expect(REGISTER_DOMAINS.map((d) => d.number)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13]);
    expect(REGISTER_DOMAINS[11].key).toBe("privacy");
    expect(REGISTER_DOMAINS[12].key).toBe("payments-p2p");
  });

  it("lists every service once", () => {
    const names = REGISTER_DOMAINS.flatMap((d) => d.services.map((s) => s.service));
    expect(new Set(names).size).toBe(names.length);
    expect(names.every((n) => n.endsWith("-svc"))).toBe(true);
  });

  it("owner counts add up to each domain's services", () => {
    for (const d of REGISTER_DOMAINS) {
      expect(ownerCountMismatch(d), d.label).toBeNull();
    }
  });

  it("Payments & Procure-to-Pay is unassigned and release-blocked, and says what is missing", () => {
    const p2p = REGISTER_DOMAINS.find((d) => d.key === "payments-p2p")!;
    expect(p2p.owners).toEqual([]);
    expect(p2p.release.blocked).toBe(true);
    expect(p2p.gap).toMatch(/14 services/);
  });

  it("states the Identity owner split it cannot resolve", () => {
    const identity = REGISTER_DOMAINS.find((d) => d.key === "identity-foundation")!;
    expect(identity.owners.map((o) => o.name)).toEqual(["Shashi", "Rohit"]);
    expect(identity.gap).toMatch(/without naming/);
  });
});

function svc(service: string, domainKey: string, port: number | null, state: RegisterService["state"] = "ready"): RegisterService {
  const d = REGISTER_DOMAINS.find((x) => x.key === domainKey)!;
  return {
    service, label: service, key: null, state, sharedWith: [], domainNumber: d.number, domainKey, domainLabel: d.label,
    owner: null, ownerConfirmation: "confirmed", port,
  };
}

describe("summarize", () => {
  it("computes assignment, shared ports, readiness and owners from the data", () => {
    const services = [
      svc("a-svc", "finance", 8098),
      svc("b-svc", "finance", 8130, "not-ready"),
      svc("c-svc", "tax-compliance", 8130),
      svc("d-svc", "payments-p2p", null, "unconfigured"),
    ];
    const s = summarize(REGISTER_DOMAINS, services);
    expect(s.services).toBe(4);
    expect(s.unassigned).toBe(1);
    expect(s.assigned).toBe(3);
    expect(s.sharedPorts).toEqual([{ port: 8130, services: ["b-svc", "c-svc"] }]);
    expect(s.monitored).toBe(3);
    expect(s.ready).toBe(2);
    expect(s.owners.find((o) => o.name === "Vasu")!.services).toBe(37);
    expect(s.owners.reduce((n, o) => n + o.services, 0)).toBe(92); // 91 in the design's cards + workforce-console-svc
  });

  it("over the real register, assignment is the design's owners and 13 domains", () => {
    const services = REGISTER_DOMAINS.flatMap((d) => d.services.map((x) => svc(x.service, d.key, null, "unconfigured")));
    const s = summarize(REGISTER_DOMAINS, services);
    expect(s.domains).toBe(13);
    expect(s.assigned).toBe(92); // 91 in the design's cards + workforce-console-svc (see OWNERS)
    expect(s.unassigned).toBe(11);
    expect(s.services).toBe(103);
  });
});
