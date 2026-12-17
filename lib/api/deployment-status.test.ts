import http from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { deploymentScope, DEPLOYMENT_PROFILES } from "./deployment-profile";
import { classify, domainStateOf, probe, DOMAIN_DEPENDENCIES, type Answer, type Probe } from "./domain-health";
import { SERVICES } from "@/components/admin/service-inputs/services";

// A deployment that runs only some services must not report the rest as
// failing, and must never report a failing deployed service as healthy.

describe("deployment profile", () => {
  it("is off unless configured, and an unknown profile keeps every service in scope", () => {
    expect(deploymentScope({})).toBeNull();
    expect(deploymentScope({ ZOIKO_DEPLOYMENT_PROFILE: "" })).toBeNull();
    expect(deploymentScope({ ZOIKO_DEPLOYMENT_PROFILE: "blocks-6-1O" })).toBeNull();
  });

  it("blocks-6-10 is exactly the 37 Blocks 6-10 services, plus any extras named", () => {
    const scope = deploymentScope({ ZOIKO_DEPLOYMENT_PROFILE: "blocks-6-10", ZOIKO_DEPLOYED_SERVICES: " workflow-svc, ,policy-svc " })!;
    expect(DEPLOYMENT_PROFILES["blocks-6-10"]).toHaveLength(37);
    expect(new Set(DEPLOYMENT_PROFILES["blocks-6-10"])).toEqual(new Set(SERVICES.map((s) => s.name)));
    expect(scope.services.size).toBe(39);
    expect(scope.services.has("workflow-svc")).toBe(true);
    expect(scope.services.has("contract-lifecycle-svc")).toBe(true);
  });

  it("every Blocks 6-10 service is in the domain registry with a probe address", () => {
    const probed = new Set(Object.values(DOMAIN_DEPENDENCIES).flat().filter((d) => d.key).map((d) => d.service));
    expect(DEPLOYMENT_PROFILES["blocks-6-10"].filter((s) => !probed.has(s))).toEqual([]);
  });

  it("keeps all 87 registry entries, and gives the five once unaddressed services an address", () => {
    const deps = Object.values(DOMAIN_DEPENDENCIES).flat();
    expect(deps).toHaveLength(87);
    const byName = new Map(deps.map((d) => [d.service, d.key]));
    for (const s of ["evidence-manifest-svc", "metric-registry-svc", "kill-switch-registry-svc", "commercial-account-svc", "capability-registry-svc"]) {
      expect(byName.get(s), s).toBeTruthy();
    }
  });
});

describe("classify", () => {
  const scope = deploymentScope({ ZOIKO_DEPLOYMENT_PROFILE: "blocks-6-10" });
  const silent: Answer = { state: "unreachable", reason: "No answer within 5 s", answered: false };
  const refused: Answer = { state: "not-ready", httpStatus: 503, reason: "db ping failed", answered: true };
  const ready: Answer = { state: "ready", latencyMs: 12, answered: true };

  it("a silent service outside the profile is not deployed", () => {
    expect(classify("treasury-svc", silent, scope).state).toBe("not-deployed");
  });

  it("a silent service inside the profile is a failure, never not-deployed", () => {
    expect(classify("contract-lifecycle-svc", silent, scope).state).toBe("unreachable");
  });

  it("with no profile every silent service is a failure", () => {
    expect(classify("treasury-svc", silent, null).state).toBe("unreachable");
  });

  it("a service that answers is read from its answer, in scope or not", () => {
    expect(classify("treasury-svc", refused, scope).state).toBe("not-ready");
    expect(classify("treasury-svc", ready, scope).state).toBe("ready");
    expect(classify("contract-lifecycle-svc", refused, scope).state).toBe("not-ready");
  });
});

describe("domainStateOf", () => {
  const p = (state: Probe["state"]): Probe => ({ service: `${state}-svc`, label: state, key: null, state, sharedWith: [] });

  it("ignores not-deployed services: deployed ones ready is operational", () => {
    expect(domainStateOf([p("ready"), p("ready"), p("not-deployed"), p("not-deployed")])).toBe("operational");
  });
  it("a deployed failure is still degraded, whatever else is not deployed", () => {
    expect(domainStateOf([p("ready"), p("unreachable"), p("not-deployed")])).toBe("degraded");
  });
  it("only missing configuration reads config-required", () => {
    expect(domainStateOf([p("ready"), p("config-required")])).toBe("config-required");
    expect(domainStateOf([p("config-required"), p("not-ready")])).toBe("unavailable");
  });
  it("nothing deployed is not-deployed; nothing addressed is unmonitored", () => {
    expect(domainStateOf([p("not-deployed"), p("unconfigured")])).toBe("not-deployed");
    expect(domainStateOf([p("unconfigured")])).toBe("unmonitored");
  });
  it("no deployed service ready is unavailable", () => {
    expect(domainStateOf([p("unreachable"), p("not-ready")])).toBe("unavailable");
  });
});

describe("probe", () => {
  let server: http.Server;
  let base = "";
  beforeAll(async () => {
    server = http.createServer((req, res) => {
      const route: Record<string, [number, string, string]> = {
        "/ready": [200, "application/json", '{"status":"ready"}'],
        "/db": [503, "application/json", '{"status":"unavailable","reason":"db ping failed"}'],
        "/config": [503, "application/json", '{"status":"unavailable","reason":"esignature_provider_not_configured"}'],
        "/gw502": [502, "text/plain", "Bad Gateway"],
        "/gw503": [503, "text/plain", "Service Unavailable"],
        "/missing": [404, "text/plain", "404 page not found"],
      };
      const [code, type, body] = route[req.url ?? ""] ?? [500, "text/plain", "?"];
      res.writeHead(code, { "content-type": type }).end(body);
    });
    await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
    base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });
  afterAll(() => new Promise<void>((r) => server.close(() => r())));

  it("reads a 2xx as ready", async () => {
    expect(await probe(`${base}/ready`)).toMatchObject({ state: "ready", answered: true });
  });
  it("a service's own refusal is an answer", async () => {
    expect(await probe(`${base}/db`)).toMatchObject({ state: "not-ready", httpStatus: 503, reason: "db ping failed", answered: true });
  });
  it("a reason naming missing configuration is config-required", async () => {
    expect(await probe(`${base}/config`)).toMatchObject({ state: "config-required", answered: true });
  });
  it("the gateway's own 502/503 means nothing answered behind it", async () => {
    expect(await probe(`${base}/gw502`)).toMatchObject({ state: "unreachable", httpStatus: 502, answered: false });
    expect(await probe(`${base}/gw503`)).toMatchObject({ state: "unreachable", httpStatus: 503, answered: false });
  });
  it("a 404 is an answer (a route or a readiness path is wrong), not a missing deployment", async () => {
    expect(await probe(`${base}/missing`)).toMatchObject({ state: "not-ready", httpStatus: 404, answered: true });
  });
  it("a closed port is unreachable and unanswered", async () => {
    const closed = http.createServer();
    await new Promise<void>((r) => closed.listen(0, "127.0.0.1", r));
    const port = (closed.address() as AddressInfo).port;
    await new Promise<void>((r) => closed.close(() => r()));
    expect(await probe(`http://127.0.0.1:${port}/readyz`)).toMatchObject({ state: "unreachable", answered: false });
  });
});
