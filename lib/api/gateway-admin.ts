// gateway-auth-svc's read-only query surface (ZS-SVC-M-001 INT-01), served on
// its second port (:8192) behind a bearer token: GetGatewayDecision,
// ListDeniedRequests, GetClientUsage, GetRateLimitState, GetRouteVersionStatus.
//
// The token is a machine credential. It is read on the console's server from
// the file ZOIKO_GATEWAY_ADMIN_TOKEN_FILE names (never from the environment
// value itself, never sent to a browser), and only after the page has asked
// authorization-svc whether the person may see gateway diagnostics. Every
// answer covers ONE replica's recent memory: behind a load balancer another
// replica holds other decisions, and fleet-wide history is in SIEM / Grafana.

import { readFile } from "node:fs/promises";
import type { ApiResult } from "./client";

export type GatewayDecision = {
  decision_id: string;
  at: string;
  tenant_id?: string;
  principal_id?: string;
  client_key: string;
  method: string;
  path: string;
  api_version?: string;
  outcome: string;
  code: string;
  status: number;
  detail?: string;
  correlation_id?: string;
};

export type GatewayUsage = { allowed: number; denied: number; rate_limited: number; shed: number; since: string };
export type RateLimitState = { enabled: boolean; remaining_tokens?: number; burst?: number; tokens_per_second?: number; scope?: string };
export type RouteVersions = { supported_versions: string[]; version_admission: boolean; max_body_bytes: number; compressed_bodies: boolean; max_compressed_body_size: number };

/** Configured, or why not (the panel says so instead of failing). */
export async function adminConfigured(): Promise<{ ok: true; url: string; token: string } | { ok: false; reason: string }> {
  const file = process.env.ZOIKO_GATEWAY_ADMIN_TOKEN_FILE;
  if (!file) return { ok: false, reason: "ZOIKO_GATEWAY_ADMIN_TOKEN_FILE is not set on the console's server" };
  try {
    const token = (await readFile(file, "utf8")).trim();
    if (token.length < 24) return { ok: false, reason: "the admin token file holds no usable token" };
    return { ok: true, url: (process.env.ZOIKO_GATEWAY_ADMIN_URL ?? "http://127.0.0.1:8192").replace(/\/$/, ""), token };
  } catch {
    return { ok: false, reason: "the admin token file could not be read" };
  }
}

async function adminGet<T>(path: string): Promise<ApiResult<T>> {
  const cfg = await adminConfigured();
  if (!cfg.ok) return { ok: false, error: { kind: "unreachable", message: cfg.reason } };
  let res: Response;
  try {
    res = await fetch(`${cfg.url}/internal/v1/gateway${path}`, {
      headers: { Authorization: `Bearer ${cfg.token}`, Accept: "application/json" },
      cache: "no-store",
      signal: AbortSignal.timeout(Number(process.env.ZOIKO_API_TIMEOUT_MS ?? 5000)),
    });
  } catch (e) {
    const timeout = e instanceof Error && e.name === "TimeoutError";
    return { ok: false, error: { kind: timeout ? "timeout" : "unreachable", message: timeout ? "gateway-auth-svc's admin port did not answer in time" : "gateway-auth-svc's admin port could not be reached" } };
  }
  if (!res.ok) {
    const body = (await res.json().catch(() => ({}))) as { detail?: string; code?: string };
    return { ok: false, error: { kind: "http", status: res.status, message: body.detail ?? body.code ?? `HTTP ${res.status}`, body } };
  }
  return { ok: true, data: (await res.json()) as T };
}

export const getGatewayDecision = (id: string) => adminGet<GatewayDecision>(`/decisions/${encodeURIComponent(id)}`);

export async function listDeniedRequests(tenantId?: string, limit = 200): Promise<ApiResult<GatewayDecision[]>> {
  const q = new URLSearchParams({ limit: String(limit), ...(tenantId ? { tenant_id: tenantId } : {}) });
  const r = await adminGet<{ decisions: GatewayDecision[] | null }>(`/denied?${q}`);
  return r.ok ? { ok: true, data: r.data.decisions ?? [] } : r;
}

export async function getTenantUsage(tenantId: string): Promise<ApiResult<GatewayUsage | null>> {
  const r = await adminGet<{ usage: GatewayUsage }>(`/usage/${encodeURIComponent(tenantId)}`);
  if (!r.ok && r.error.status === 404) return { ok: true, data: null };
  return r.ok ? { ok: true, data: r.data.usage } : r;
}

export const getRateLimitState = (scope: "client" | "tenant", key: string) => adminGet<RateLimitState>(`/rate-limit/${scope}/${encodeURIComponent(key)}`);

export const getRouteVersions = () => adminGet<RouteVersions>("/routes/versions");
