import { describe, expect, it } from "vitest";
import type { ServiceHistory } from "./api/prometheus";
import { downFirst, everyService } from "./domain-health-timeline";

const row = (job: string, values: (number | null)[], health: "up" | "down" | null = null): ServiceHistory => ({
  job,
  values,
  target: health ? { job, health, lastError: "", lastScrape: null } : null,
});

const jobs = (rows: ServiceHistory[]) => rows.map((r) => r.job);

describe("downFirst", () => {
  it("puts every service that is not running above the running ones, whatever their domain", () => {
    const series = [
      row("audit-event-store-svc", [1, 0, 0], "down"),
      row("policy-svc", [null, 0, 0], "down"),
      row("authorization-svc", [null, 1, 1], "up"),
      row("gateway-auth-svc", [null, 0, 0], "down"),
      row("identity-context-svc", [null, 1, 1], "up"),
    ];
    const ready = new Set(["authorization-svc", "identity-context-svc"]);
    expect(jobs(downFirst(series, ready, ready))).toEqual([
      // The stopped ones, least available first.
      "gateway-auth-svc",
      "policy-svc",
      "audit-event-store-svc",
      // Then the running ones.
      "authorization-svc",
      "identity-context-svc",
    ]);
  });

  it("reads running from the live probe, not Prometheus's last scrape", () => {
    const series = [row("policy-svc", [0, 0], "down"), row("workflow-svc", [1, 1], "up")];
    const ready = new Set(["policy-svc"]);
    const probed = new Set(["policy-svc", "workflow-svc"]);
    expect(jobs(downFirst(series, ready, probed))).toEqual(["workflow-svc", "policy-svc"]);
  });

  it("uses Prometheus's scrape health for a job the page does not probe", () => {
    const series = [row("a-exporter", [0.5, 1], "up"), row("b-exporter", [0, 0], "down")];
    expect(jobs(downFirst(series, new Set(), new Set()))).toEqual(["b-exporter", "a-exporter"]);
  });

  it("does not reorder the input", () => {
    const series = [row("b", [0], "down"), row("a", [1], "up")];
    downFirst(series, new Set(), new Set());
    expect(jobs(series)).toEqual(["b", "a"]);
  });
});

describe("everyService", () => {
  it("gives each probed service Prometheus does not scrape an empty row", () => {
    const series = [row("policy-svc", [1, 1], "up")];
    const out = everyService(series, ["policy-svc", "treasury-svc", "benefits-svc"], 2);
    expect(jobs(out)).toEqual(["policy-svc", "treasury-svc", "benefits-svc"]);
    expect(out[1]).toEqual({ job: "treasury-svc", values: [null, null], target: null });
  });

  it("keeps a scraped job the page does not probe, and adds no service twice", () => {
    const series = [row("node-exporter", [1], "up"), row("policy-svc", [0.5], "up")];
    const out = everyService(series, ["policy-svc", "policy-svc"], 1);
    expect(jobs(out)).toEqual(["node-exporter", "policy-svc"]);
    expect(out[1].values).toEqual([0.5]);
  });

  it("does not change the input", () => {
    const series = [row("policy-svc", [1], "up")];
    everyService(series, ["treasury-svc"], 1);
    expect(jobs(series)).toEqual(["policy-svc"]);
  });
});
