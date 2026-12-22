// Which services this deployment is expected to run, so a readiness probe can
// tell "deployed and failing" from "never deployed here".
//
// A probe alone cannot: through the gateway a crashed service and one that was
// never started both come back 502 (or no answer at all). Only the deployment
// knows which it meant to run, so it says so:
//
//   ZOIKO_DEPLOYMENT_PROFILE=blocks-6-10        the 37 Blocks 6-10 services
//   ZOIKO_DEPLOYED_SERVICES=workflow-svc,...    more services the deployment runs
//
// Unset (the default, and every production deployment) means every service is
// expected: any failure is a failure. An unknown profile name is treated the
// same way, so a typo can never quietly turn real outages into "not deployed".
// The profile only decides how a *missing* service is labelled: a service that
// answers is always read from its own answer, in scope or not.

import { SERVICES } from "@/components/admin/service-inputs/services";

export const DEPLOYMENT_PROFILES: Readonly<Record<string, readonly string[]>> = {
  "blocks-6-10": SERVICES.map((s) => s.name),
};

export type DeploymentScope = {
  /** The profile's name, as configured. */
  profile: string;
  /** Every service the deployment is expected to run. */
  services: ReadonlySet<string>;
};

const list = (v: string | undefined) =>
  (v ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);

/** The configured scope, or null when every service is expected. Server-side only. */
export function deploymentScope(env: Readonly<Record<string, string | undefined>> = process.env): DeploymentScope | null {
  const profile = env.ZOIKO_DEPLOYMENT_PROFILE?.trim();
  if (!profile) return null;
  const base = DEPLOYMENT_PROFILES[profile];
  if (!base) return null;
  return { profile, services: new Set([...base, ...list(env.ZOIKO_DEPLOYED_SERVICES)]) };
}
