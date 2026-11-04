// lib/api/integration.ts
// Server-side typed API client for Group 10: Integration & Extensibility services.
// All functions return ApiResult<T> and never throw; a failed read is returned
// as an error for the caller to show, never as an empty list.
//
// Routes, query parameters and response shapes are the services' own
// (fix/blocks-6-10-final; docs/architecture/blocks-8-10-frontend-contract-handoff.md
// in the backend repo), checked against the running services. The tenant comes
// from the X-Tenant-Id header the identity sets.
//
// None of these connectors has a real provider adapter yet (bank APIs, HRIS,
// DocuSign/Adobe, market data). They fail closed with 503 rather than simulate
// success; the panels show that refusal as it is.

import { apiGet, apiPost, type ApiResult, type Identity } from "./client";

function listOf<T>(res: ApiResult<Record<string, unknown>>, key: string, label: string): ApiResult<T[]> {
  if (!res.ok) return res;
  const items = res.data?.[key];
  if (!Array.isArray(items)) {
    return { ok: false, error: { kind: "malformed", message: `${label} answered without a "${key}" list` } };
  }
  return { ok: true, data: items as T[] };
}

const entityQuery = (identity: Identity) => ({ legal_entity_id: identity.legalEntityId });

// ── Connectivity API Bridge ──────────────────────────────────────────────────

export type BridgeEndpoint = {
  bridge_id: string;
  connection_id: string;
  tenant_id: string;
  legal_entity_id: string;
  bridge_name: string;
  provider_name: string;
  protocol: string;
  endpoint_url: string;
  auth_type: string;
  status: string;
  sync_mode: string;
  destination_host: string;
  version: number;
  created_at: string;
  updated_at: string;
};

export async function listBridges(identity: Identity) {
  const res = await apiGet<Record<string, unknown>>("connectivityApiBridge", "/v1/bridges", {
    identity,
    query: entityQuery(identity),
  });
  return listOf<BridgeEndpoint>(res, "bridges", "connectivity-api-bridge-svc");
}

// ── Banking Connector ────────────────────────────────────────────────────────

export type BankConnection = {
  connection_id: string;
  account_id: string;
  tenant_id: string;
  legal_entity_id: string;
  bank_name: string;
  bic: string;
  /** Masked by the service, e.g. "****5678". */
  account_number: string;
  /** Masked by the service. */
  iban: string;
  currency: string;
  status: string;
  health_status: string;
  created_at: string;
  updated_at: string;
};

export async function listBankConnections(identity: Identity) {
  const res = await apiGet<Record<string, unknown>>("bankingConnector", "/v1/banking/connections", {
    identity,
    query: entityQuery(identity),
  });
  return listOf<BankConnection>(res, "connections", "banking-connector-svc");
}

// ── HRIS Connector ───────────────────────────────────────────────────────────

export type HrisIntegration = {
  integration_id: string;
  sync_id: string;
  tenant_id: string;
  legal_entity_id: string;
  provider_name: string;
  api_endpoint: string;
  status: string;
  created_at: string;
  updated_at: string;
};

export async function listHrisIntegrations(identity: Identity) {
  const res = await apiGet<Record<string, unknown>>("hrisConnector", "/v1/hris/integrations", {
    identity,
    query: entityQuery(identity),
  });
  return listOf<HrisIntegration>(res, "integrations", "hris-connector-svc");
}

/** POST /v1/hris/sync. Fails closed (503) until a real HRIS adapter is configured. */
export async function triggerHrisSync(identity: Identity, integrationId: string, syncType = "EMPLOYEES") {
  return apiPost<Record<string, unknown>>(
    "hrisConnector",
    "/v1/hris/sync",
    { integration_id: integrationId, sync_type: syncType },
    { identity, purposeContext: "integration.hris.sync" },
  );
}

// ── eSignature Integration ──────────────────────────────────────────────────

export type EsignatureEnvelope = {
  envelope_id: string;
  tenant_id: string;
  legal_entity_id: string;
  provider: string;
  document_title: string;
  signer_email: string;
  signer_name: string;
  status: "PENDING" | "SENT" | "DELIVERED" | "SIGNED" | "VOIDED";
  external_ref: string;
  created_at: string;
  updated_at: string;
};

export async function listEsignatureEnvelopes(identity: Identity) {
  const res = await apiGet<Record<string, unknown>>("esignatureIntegration", "/v1/esignature/envelopes", {
    identity,
    query: entityQuery(identity),
  });
  return listOf<EsignatureEnvelope>(res, "envelopes", "esignature-integration-svc");
}

// ── External Data Feeds ──────────────────────────────────────────────────────

export type ExternalDataFeedSubscription = {
  feed_id: string;
  tenant_id: string;
  legal_entity_id: string;
  provider: string;
  feed_type: "MARKET_DATA" | "CREDIT_SCORE" | "COMPANY_INFO" | "FX_RATE" | "ESG_DATA";
  symbol: string;
  status: string;
  created_at: string;
  updated_at: string;
};

export async function listExternalDataFeeds(identity: Identity) {
  const res = await apiGet<Record<string, unknown>>(
    "externalDataFeed",
    "/v1/external-data-feeds/subscriptions",
    { identity, query: entityQuery(identity) },
  );
  return listOf<ExternalDataFeedSubscription>(res, "subscriptions", "external-data-feed-svc");
}
