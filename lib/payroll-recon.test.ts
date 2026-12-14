import { describe, expect, it } from "vitest";
import type { ReconException, ReconRun } from "@/lib/api/payroll";
import {
  certifiableRun,
  latestReconRun,
  reconState,
} from "@/lib/payroll-recon";

const run = (over: Partial<ReconRun> = {}): ReconRun => ({
  recon_run_id: "a",
  run_ref_id: "rr",
  outcome: "MATCHED",
  population_hash: "h",
  assertions: [],
  exception_count: 0,
  executed_by: "p1",
  executed_at: "2026-12-01T10:00:00Z",
  ...over,
});
const exc = (state: string): ReconException => ({
  exception_id: "e" + state,
  run_ref_id: "rr",
  recon_run_id: "a",
  code: "C",
  subject_key: "s",
  severity: "HIGH",
  detail: "",
  state,
  raised_by: "p1",
  created_at: "",
});

describe("reconState", () => {
  it("not run when there is no run", () => {
    expect(reconState([], [])).toEqual({ kind: "not_run" });
  });
  it("uses the latest run, not the first", () => {
    const runs = [
      run({ recon_run_id: "old", outcome: "BREAK" }),
      run({ recon_run_id: "new", executed_at: "2026-12-02T10:00:00Z" }),
    ];
    expect(latestReconRun(runs)?.recon_run_id).toBe("new");
    expect(reconState(runs, []).kind).toBe("awaiting_certification");
  });
  it("a break, or any open exception, is a break", () => {
    expect(reconState([run({ outcome: "BREAK" })], [])).toMatchObject({
      kind: "break",
    });
    expect(reconState([run()], [exc("OPEN"), exc("ASSIGNED")])).toEqual({
      kind: "break",
      open: 2,
    });
  });
  it("resolved or waived exceptions do not break a matched run", () => {
    expect(reconState([run()], [exc("RESOLVED"), exc("WAIVED")]).kind).toBe(
      "awaiting_certification",
    );
  });
  it("certified only once the service recorded a certification", () => {
    expect(
      reconState(
        [run({ certified_at: "2026-12-02T00:00:00Z", certified_by: "p2" })],
        [],
      ),
    ).toEqual({ kind: "certified", by: "p2" });
  });
});

describe("certifiableRun", () => {
  it("is the latest run only when MATCHED and not yet certified", () => {
    expect(certifiableRun([run()])?.recon_run_id).toBe("a");
    expect(certifiableRun([run({ outcome: "BREAK" })])).toBeNull();
    expect(
      certifiableRun([run({ certified_at: "2026-12-02T00:00:00Z" })]),
    ).toBeNull();
    expect(certifiableRun([])).toBeNull();
  });
});
