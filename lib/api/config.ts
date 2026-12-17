// Backend service registry — ZoikoSuite admin console.
// Comprehensive microservices registry: Blocks 1–10 + Identity, Gateways & Integrations.
//
// Every service listens on its own port and, in a real deployment, is reachable
// only through the Traefik gateway on :80. Locally the ports ARE published, so
// we talk to services directly.
//
// Switching to the gateway later is a two-line change: point GATEWAY_URL at it
// and set ZOIKO_USE_GATEWAY=true. Everything downstream reads serviceUrl().
//
// IMPORTANT: ServiceName is derived as `keyof Omit<typeof DEFAULTS, "gateway">`.
// Adding a service to DEFAULTS automatically widens the type — no manual union
// maintenance required. Never cast a string literal to ServiceName; add it here.

const DEFAULTS = {
  // ── BLOCK 1 · Platform Identity & Core Governance ────────────────────────
  governance:                 "http://127.0.0.1:8083",  // governance-decision-log-svc
  policy:                     "http://127.0.0.1:8085",  // policy-svc
  configuration:              "http://127.0.0.1:8086",  // configuration-feature-flag-svc
  secretVault:                "http://127.0.0.1:8087",  // secret-vault-integration-svc
  obligations:                "http://127.0.0.1:8088",  // obligations-svc
  authorization:              "http://127.0.0.1:8089",  // authorization-svc
  // 8137 and 8136 are what the backend's own compose publishes for these two
  // (deployments/docker-compose.access-control.yml and docker-compose.yml).
  // They were moved to 8181/8180 to dodge reconciliationIntel (8137) and
  // complianceRiskScoring (8136) further down — but nothing listens on
  // 8180/8181, so both Domain 1 pages read "unreachable" against a backend
  // that was up. Since 8 Dec 2026 the two Domain 8 defaults use the host ports
  // the backend compose publishes for them (8177, 8193), so no pair shares a
  // port (lib/api/domain-health.test.ts).
  accessControl:              "http://127.0.0.1:8137",  // access-control-svc
  delegatedAuthority:         "http://127.0.0.1:8136",  // delegated-authority-svc
  documentVault:              "http://127.0.0.1:8094",  // document-vault-svc
  auditEventStore:            "http://127.0.0.1:8084",  // audit-event-store-svc
  tenantRegistry:             "http://127.0.0.1:8081",  // tenant-entity-registry-svc
  identityContext:            "http://127.0.0.1:8080",  // identity-context-svc
  // 8092, not identity's 8080. The ForwardAuth callout listens on its own port;
  // pointing it at 8080 sent /verify to identity-context-svc, which has no such
  // route.
  gatewayAuth:                "http://127.0.0.1:8092",  // gateway-auth-svc
  schemaRegistry:             "http://127.0.0.1:8093",  // schema-registry-svc

  // ── BLOCK 2 · General Ledger & Finance Hub ───────────────────────────────
  generalLedger:              "http://127.0.0.1:8098",  // general-ledger-svc
  accountsPayable:            "http://127.0.0.1:8099",  // accounts-payable-svc
  accountsReceivable:         "http://127.0.0.1:8101",  // accounts-receivable-svc
  bankReconciliation:         "http://127.0.0.1:8102",  // bank-reconciliation-svc
  financialClose:             "http://127.0.0.1:8104",  // financial-close-svc
  treasury:                   "http://127.0.0.1:8103",  // treasury-svc
  intercompanyAccounting:     "http://127.0.0.1:8105",  // intercompany-accounting-svc
  consolidation:              "http://127.0.0.1:8106",  // consolidation-svc
  invoiceApproval:            "http://127.0.0.1:8107",  // invoice-approval-svc

  // ── BLOCK 3 · HR & Workforce Management ──────────────────────────────────
  employeeMaster:             "http://127.0.0.1:8108",  // employee-master-svc
  employmentContracts:        "http://127.0.0.1:8109",  // employment-contracts-svc
  payrollRun:                 "http://127.0.0.1:8110",  // payroll-run-svc
  compensation:               "http://127.0.0.1:8111",  // compensation-svc
  benefits:                   "http://127.0.0.1:8112",  // benefits-svc
  payrollTax:                 "http://127.0.0.1:8113",  // payroll-tax-svc
  payrollExceptions:          "http://127.0.0.1:8114",  // payroll-exceptions-svc
  leaveAbsence:               "http://127.0.0.1:8115",  // leave-absence-svc
  orgStructure:               "http://127.0.0.1:8116",  // org-structure-svc
  offboardingSeverance:       "http://127.0.0.1:8117",  // offboarding-severance-svc
  workforceCompliance:        "http://127.0.0.1:8118",  // workforce-compliance-svc
  // Host 8193 is reconciliation-intelligence-svc's in the backend compose
  // ("8193:8137"), so the console takes the free host port 8206. The backend
  // compose entry for workforce-console-svc must publish "8206:8193" to match.
  workforceConsole:           "http://127.0.0.1:8206",  // workforce-console-svc
  // Compose publishes performance-review-svc on 8139. (8182 is
  // reconciliation-engine-svc there, so this must not point at it.)
  performanceReview:          "http://127.0.0.1:8139",  // performance-review-svc

  // ── BLOCK 6 · Legal, Corporate & Commercial ─────────────────────────────
  contracts:                  "http://127.0.0.1:8119",  // contract-lifecycle-svc
  clauseTemplate:             "http://127.0.0.1:8120",  // clause-template-svc
  obligationTracking:         "http://127.0.0.1:8121",  // obligation-tracking-svc
  boardResolutions:           "http://127.0.0.1:8122",  // board-resolutions-svc
  corporateActions:           "http://127.0.0.1:8123",  // corporate-actions-svc
  counterparty:               "http://127.0.0.1:8124",  // counterparty-management-svc
  purchaseRequest:            "http://127.0.0.1:8100",  // purchase-request-svc
  purchaseOrder:              "http://127.0.0.1:8129",  // purchase-order-svc (compose publishes 8129; 8150 is source-authority-svc)
  spendControls:              "http://127.0.0.1:8131",  // spend-controls-svc
  vendorDueDiligence:         "http://127.0.0.1:8135",  // vendor-due-diligence-svc (compose publishes 8135; 8132 is compliance-status-svc)
  procurementWorkflow:        "http://127.0.0.1:8134",  // procurement-workflow-svc

  // ── BLOCK 7 · Tax & Compliance ──────────────────────────────────────────
  taxRules:                   "http://127.0.0.1:8125",  // tax-rules-svc
  taxDetermination:           "http://127.0.0.1:8126",  // tax-determination-svc
  vatGst:                     "http://127.0.0.1:8127",  // vat-gst-svc
  corporateTax:               "http://127.0.0.1:8128",  // corporate-tax-svc
  withholdingTax:             "http://127.0.0.1:8202",  // withholding-tax-svc (compose host 8202 -> container 8129; host 8129 is purchase-order-svc)
  // 8176 is what the backend compose publishes; 8130 is evidence-requirements-svc's.
  filingPreparation:          "http://127.0.0.1:8176",  // filing-preparation-svc
  evidence:                   "http://127.0.0.1:8130",  // evidence-requirements-svc (same host)
  evidenceManifest:           "http://127.0.0.1:8095",  // evidence-manifest-svc
  filingTracker:              "http://127.0.0.1:8204",  // filing-tracker-svc (compose maps 8204 -> 8131)
  complianceStatus:           "http://127.0.0.1:8152",  // compliance-status-svc
  // Host 8205 -> container 8133 in the backend compose; host 8133 is notification-svc's.
  exceptionEscalation:        "http://127.0.0.1:8205",  // exception-escalation-svc

  // ── BLOCK 8 · Intelligence & Reporting ──────────────────────────────────
  anomalyDetection:           "http://127.0.0.1:8190",  // anomaly-detection-svc
  forecasting:                "http://127.0.0.1:8191",  // forecasting-svc
  complianceRiskScoring:      "http://127.0.0.1:8192",  // compliance-risk-scoring-svc
  reconciliationIntel:        "http://127.0.0.1:8196",  // reconciliation-intelligence-svc
  reportingOrchestration:     "http://127.0.0.1:8194",  // reporting-orchestration-svc
  decisionSupport:            "http://127.0.0.1:8197",  // decision-support-svc
  migrationIntegrity:         "http://127.0.0.1:8195",  // migration-integrity-svc

  // ── BLOCK 9 · Security & Trust ──────────────────────────────────────────
  mtlsManagement:             "http://127.0.0.1:8140",  // mtls-management-svc
  siemIntegration:            "http://127.0.0.1:8141",  // siem-integration-svc
  carta:                      "http://127.0.0.1:8142",  // carta-svc
  keyManagement:              "http://127.0.0.1:8143",  // key-management-svc
  // Was 8146, colliding with hrisConnector below (which has a real container
  // running locally; this one doesn't). Reassigned to a free port.
  aiGovernance:               "http://127.0.0.1:8183",  // ai-governance-svc

  // ── BLOCK 10 · Integration & Extensibility ──────────────────────────────
  connectivityBridge:         "http://127.0.0.1:8144",  // connectivity-api-bridge-svc
  bankingConnector:           "http://127.0.0.1:8145",  // banking-connector-svc
  paymentStatus:              "http://127.0.0.1:8163",  // payment-status-svc (settlement and finality)
  hrisConnector:              "http://127.0.0.1:8146",  // hris-connector-svc
  taxAuthorityInterface:      "http://127.0.0.1:8147",  // tax-authority-interface-svc
  // Host 8200, not 8148: the backend compose maps 8200 -> container 8148 because
  // retention-registry-svc publishes 8148 on the host. 8148 here reached the
  // retention registry, not e-signature.
  esignature:                 "http://127.0.0.1:8200",  // esignature-integration-svc
  externalDataFeed:           "http://127.0.0.1:8149",  // external-data-feed-svc

  // ── Integration & Intelligence Aliases ──────────────────────────────────
  connectivityApiBridge:      "http://127.0.0.1:8144",  // connectivity-api-bridge-svc
  esignatureIntegration:      "http://127.0.0.1:8200",  // esignature-integration-svc
  reconciliationIntelligence: "http://127.0.0.1:8196",  // reconciliation-intelligence-svc

  // ── Additional Domain Services ──────────────────────────────────────────
  // jurisdiction-rules-svc, notification-svc, search-indexer-svc and
  // workflow-svc below use the ports the backend compose publishes. The
  // 816x/817x values they had were never bound by anything.
  jurisdictionRules:          "http://127.0.0.1:8082",  // jurisdiction-rules-svc
  notification:               "http://127.0.0.1:8133",  // notification-svc
  payeeBankingIdentity:       "http://127.0.0.1:8166",  // payee-banking-identity-svc
  privacyConsent:             "http://127.0.0.1:8165",  // privacy-consent-svc
  privacyTransfer:            "http://127.0.0.1:8166",  // privacy-transfer-svc
  // Evidence & Audit ports below are the ones deployments/docker-compose.yml
  // publishes. retention-registry-svc was 8167 (asset-management-svc's port) and
  // source-authority-svc was 8171 (financial-control-svc's), so both pages read
  // "unreachable" against a backend that was up.
  retentionRegistry:          "http://127.0.0.1:8148",  // retention-registry-svc
  searchIndexer:              "http://127.0.0.1:8096",  // search-indexer-svc
  opensearch:                 "http://127.0.0.1:9200",  // opensearch (direct)
  sourceAuthority:            "http://127.0.0.1:8150",  // source-authority-svc

  // ── Workflow Services ────────────────────────────────────────────────────
  workflow:                   "http://127.0.0.1:8090",  // workflow-svc
  // 8097, not 8173 (fiscal-calendar-svc's port).
  workflowHistory:            "http://127.0.0.1:8097",  // workflow-history-svc

  // ── Evidence & Audit registries and the Commercial Plane ─────────────────
  // The backend compose publishes these on host 8149, 8147, 8144 and 8145,
  // which this console gives to Block 10 (external-data-feed, tax-authority,
  // connectivity-bridge, banking-connector). They take free host ports here; a
  // deployment reaching them directly must publish "8207:8149", "8208:8147",
  // "8209:8144" and "8210:8145". Through the gateway only the prefix counts.
  metricRegistry:             "http://127.0.0.1:8207",  // metric-registry-svc
  killSwitchRegistry:         "http://127.0.0.1:8208",  // kill-switch-registry-svc
  commercialAccount:          "http://127.0.0.1:8209",  // commercial-account-svc
  capabilityRegistry:         "http://127.0.0.1:8210",  // capability-registry-svc

  // ── Gateway ──────────────────────────────────────────────────────────────
  gateway:                    "http://127.0.0.1:8000",
} as const;

/** All valid service names — derived from the runtime map so they can never diverge. */
export type ServiceName = keyof Omit<typeof DEFAULTS, "gateway">;

/** Backward-compatibility alias for ServiceName */
export type ApiService = ServiceName;

/**
 * Gateway routing prefix per service, used when ZOIKO_USE_GATEWAY is on.
 * These MUST match the container_name values in docker-compose.services.yml.
 */
const GATEWAY_PREFIX: Record<ServiceName, string> = {
  // Platform & Core
  governance:                 "/governance-decision-log-svc",
  policy:                     "/policy-svc",
  configuration:              "/configuration-feature-flag-svc",
  // Full service names, as Traefik's all-services.yml routes them. The short
  // forms these had (/secret-vault-svc, and obligation-tracking-svc's prefix —
  // a different Domain 6 service) 404'd at the gateway.
  secretVault:                "/secret-vault-integration-svc",
  obligations:                "/obligations-svc",
  authorization:              "/authorization-svc",
  accessControl:              "/access-control-svc",
  delegatedAuthority:         "/delegated-authority-svc",
  documentVault:              "/document-vault-svc",
  auditEventStore:            "/audit-event-store-svc",
  tenantRegistry:             "/tenant-entity-registry-svc",
  identityContext:            "/identity-context-svc",
  gatewayAuth:                "/gateway-auth-svc",
  schemaRegistry:             "/schema-registry-svc",

  // Finance
  generalLedger:              "/general-ledger-svc",
  accountsPayable:            "/accounts-payable-svc",
  accountsReceivable:         "/accounts-receivable-svc",
  bankReconciliation:         "/bank-reconciliation-svc",
  financialClose:             "/financial-close-svc",
  treasury:                   "/treasury-svc",
  intercompanyAccounting:     "/intercompany-accounting-svc",
  consolidation:              "/consolidation-svc",
  invoiceApproval:            "/invoice-approval-svc",

  // HR & Workforce
  employeeMaster:             "/employee-master-svc",
  employmentContracts:        "/employment-contracts-svc",
  payrollRun:                 "/payroll-run-svc",
  compensation:               "/compensation-svc",
  benefits:                   "/benefits-svc",
  payrollTax:                 "/payroll-tax-svc",
  payrollExceptions:          "/payroll-exceptions-svc",
  leaveAbsence:               "/leave-absence-svc",
  orgStructure:               "/org-structure-svc",
  offboardingSeverance:       "/offboarding-severance-svc",
  workforceConsole:           "/workforce-console-svc",
  workforceCompliance:        "/workforce-compliance-svc",
  performanceReview:          "/performance-review-svc",

  // Block 6
  contracts:                  "/contract-lifecycle-svc",
  clauseTemplate:             "/clause-template-svc",
  obligationTracking:         "/obligation-tracking-svc",
  boardResolutions:           "/board-resolutions-svc",
  corporateActions:           "/corporate-actions-svc",
  counterparty:               "/counterparty-management-svc",
  purchaseRequest:            "/purchase-request-svc",
  purchaseOrder:              "/purchase-order-svc",
  spendControls:              "/spend-controls-svc",
  vendorDueDiligence:         "/vendor-due-diligence-svc",
  procurementWorkflow:        "/procurement-workflow-svc",

  // Block 7
  taxRules:                   "/tax-rules-svc",
  taxDetermination:           "/tax-determination-svc",
  vatGst:                     "/vat-gst-svc",
  corporateTax:               "/corporate-tax-svc",
  withholdingTax:             "/withholding-tax-svc",
  filingPreparation:          "/filing-preparation-svc",
  evidence:                   "/evidence-requirements-svc",
  evidenceManifest:           "/evidence-manifest-svc",
  filingTracker:              "/filing-tracker-svc",
  complianceStatus:           "/compliance-status-svc",
  exceptionEscalation:        "/exception-escalation-svc",

  // Block 8
  anomalyDetection:           "/anomaly-detection-svc",
  forecasting:                "/forecasting-svc",
  complianceRiskScoring:      "/compliance-risk-scoring-svc",
  reconciliationIntel:        "/reconciliation-intelligence-svc",
  reportingOrchestration:     "/reporting-orchestration-svc",
  decisionSupport:            "/decision-support-svc",
  migrationIntegrity:         "/migration-integrity-svc",

  // Block 9
  mtlsManagement:             "/mtls-management-svc",
  siemIntegration:            "/siem-integration-svc",
  carta:                      "/carta-svc",
  keyManagement:              "/key-management-svc",
  aiGovernance:               "/ai-governance-svc",

  // Block 10
  connectivityBridge:         "/connectivity-api-bridge-svc",
  bankingConnector:           "/banking-connector-svc",
  paymentStatus:              "/payment-status-svc",
  hrisConnector:              "/hris-connector-svc",
  taxAuthorityInterface:      "/tax-authority-interface-svc",
  esignature:                 "/esignature-integration-svc",
  externalDataFeed:           "/external-data-feed-svc",

  // Additional services & Aliases
  connectivityApiBridge:      "/connectivity-api-bridge-svc",
  esignatureIntegration:      "/esignature-integration-svc",
  reconciliationIntelligence: "/reconciliation-intelligence-svc",
  jurisdictionRules:          "/jurisdiction-rules-svc",
  notification:               "/notification-svc",
  payeeBankingIdentity:       "/payee-banking-identity-svc",
  privacyConsent:             "/privacy-consent-svc",
  privacyTransfer:            "/privacy-transfer-svc",
  retentionRegistry:          "/retention-registry-svc",
  searchIndexer:              "/search-indexer-svc",
  opensearch:                 "/opensearch",
  sourceAuthority:            "/source-authority-svc",
  workflow:                   "/workflow-svc",
  workflowHistory:            "/workflow-history-svc",
  metricRegistry:             "/metric-registry-svc",
  killSwitchRegistry:         "/kill-switch-registry-svc",
  commercialAccount:          "/commercial-account-svc",
  capabilityRegistry:         "/capability-registry-svc",
};

const useGateway = process.env.ZOIKO_USE_GATEWAY === "true";

/**
 * The backend's own name for a service, for error messages.
 * Derived from the gateway prefix so there is only one place a name can be wrong.
 */
export function serviceLabel(service: ServiceName): string {
  return GATEWAY_PREFIX[service].slice(1);
}

/**
 * Resolve the base URL for a backend service.
 * Reads env first so deployments can override without a rebuild.
 * NOT NEXT_PUBLIC_* — the browser must never hold backend URLs.
 */
export function serviceUrl(service: ServiceName): string {
  if (useGateway) {
    const gateway = process.env.ZOIKO_GATEWAY_URL ?? DEFAULTS.gateway;
    return stripTrailingSlash(gateway) + GATEWAY_PREFIX[service];
  }
  return stripTrailingSlash(process.env[envKeyFor(service)] ?? DEFAULTS[service]);
}

/**
 * The local port a service is registered on (its DEFAULTS address), or null when
 * the address carries none. This is the registry's port, not a live reading: an
 * environment override (ZOIKO_*_URL) may point the service elsewhere.
 */
export function servicePort(service: ServiceName): number | null {
  try {
    const port = new URL(DEFAULTS[service]).port;
    return port ? Number(port) : null;
  } catch {
    return null;
  }
}

/**
 * The local port of every registered service. The developer dispatch routes
 * accept only these, so they cannot be pointed at an arbitrary local port.
 */
export function registeredServicePorts(): ReadonlySet<number> {
  return new Set(
    Object.entries(DEFAULTS)
      .filter(([name]) => name !== "gateway")
      .map(([, url]) => Number(new URL(url).port)),
  );
}

/** `purchaseOrder` → `ZOIKO_PURCHASE_ORDER_URL` */
function envKeyFor(service: ServiceName): string {
  const snake = service.replace(/([a-z0-9])([A-Z])/g, "$1_$2").toUpperCase();
  return `ZOIKO_${snake}_URL`;
}

function stripTrailingSlash(url?: string): string {
  if (!url) return "";
  return url.endsWith("/") ? url.slice(0, -1) : url;
}

/** Per-request timeout. Dashboard panels degrade to an empty state on timeout. */
export const REQUEST_TIMEOUT_MS = Number(process.env.ZOIKO_API_TIMEOUT_MS ?? 1500);

/**
 * Timeout for state-changing requests. Longer than reads: a write that is cut off
 * client-side may still commit, so a short timeout reports failure for work that
 * succeeded. Writes carry an idempotency key, so a retry after a timeout is safe.
 */
export const WRITE_TIMEOUT_MS = Number(process.env.ZOIKO_API_WRITE_TIMEOUT_MS ?? 15000);
