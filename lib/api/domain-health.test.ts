import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { DOMAIN_DEPENDENCIES } from "./domain-health";
import { serviceUrl } from "./config";

// A ready answer on an address two services share cannot say which one
// replied. On 8 Dec 2026 reconciliation-intelligence-svc read "Ready" because
// access-control-svc answered on :8137, so Intelligence showed Degraded with
// no intelligence service running.
describe("Domain Health probe addresses", () => {
  const saved: Record<string, string | undefined> = {};

  // The defaults are under test, not a developer's .env overrides.
  beforeEach(() => {
    for (const k of Object.keys(process.env)) {
      if (/^ZOIKO_.*_URL$/.test(k)) {
        saved[k] = process.env[k];
        delete process.env[k];
      }
    }
  });
  afterEach(() => {
    for (const [k, v] of Object.entries(saved)) process.env[k] = v;
  });

  it("gives every probed service an address of its own", () => {
    const owners = new Map<string, Set<string>>();
    for (const deps of Object.values(DOMAIN_DEPENDENCIES)) {
      for (const dep of deps) {
        if (!dep.key) continue;
        const url = serviceUrl(dep.key);
        owners.set(url, (owners.get(url) ?? new Set()).add(dep.service));
      }
    }
    const shared = [...owners].filter(([, s]) => s.size > 1).map(([url, s]) => `${url}: ${[...s].join(", ")}`);
    expect(shared).toEqual([]);
  });
});
