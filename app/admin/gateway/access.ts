// Who may open the Gateway Authentication page and use its verify tool.
//
// The page explains how the edge decides: which identity headers services
// trust, what the edge strips, and when a check fails open (the risk engine
// down on a read, the stale tenant-context window). That is operator
// knowledge, so it is behind GATEWAY_DIAGNOSTICS_READ (access-control 000078),
// asked of authorization-svc on every page load and every verify. Anything but
// GRANTED keeps the page closed: a refusal, and equally an authorization plane
// that could not answer (governance fails closed). gateway-auth-svc's own
// probes stay public; this guards the explanation, not the service.

import { cache } from "react";
import { authorize, PLATFORM_SCOPE_SENTINEL } from "@/lib/api/authorization";
import type { SessionIdentity } from "@/lib/auth";

export const GATEWAY_DIAGNOSTICS_ACTION = "GATEWAY_DIAGNOSTICS_READ";

export type GatewayAccess =
  | { kind: "granted" }
  | { kind: "denied"; decisionId?: string }
  | { kind: "unavailable"; detail: string };

/** Once per request: the page and anything it renders share one decision. */
export const gatewayAccess = cache(async (identity: SessionIdentity): Promise<GatewayAccess> => {
  const res = await authorize({
    identity,
    principalId: identity.principalId,
    legalEntityId: identity.legalEntityId || PLATFORM_SCOPE_SENTINEL,
    actionType: GATEWAY_DIAGNOSTICS_ACTION,
  });
  if (res.ok) {
    return res.data.decision_outcome === "GRANTED"
      ? { kind: "granted" }
      : { kind: "denied", decisionId: res.data.access_decision_id };
  }
  // 401/403 are the authorization plane refusing this caller outright (for
  // example a scope it does not serve): still a refusal, not an outage.
  if (res.error.kind === "http" && (res.error.status === 401 || res.error.status === 403)) {
    return { kind: "denied" };
  }
  return { kind: "unavailable", detail: res.error.message || "authorization-svc did not answer" };
});
