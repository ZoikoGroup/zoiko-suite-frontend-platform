// Live readiness of every business domain, for the Domain Health console.
//
// The eleven domains are docs/ZOIKOSUITE_PLATFORM_BRIEF.md §3 (BUSINESS_DOMAINS
// in lib/constants.ts). Each lists the services the brief names for it. A
// service with a registry entry in ./config.ts is probed on /readyz (or its own
// readiness route, `readyPath`) each time
// the page loads; one without an entry (the brief names it, the console has no
// address for it) is shown as "Not connected", never as up or down.
//
// lib/api/health.ts keeps the older per-page DOMAINS probes behind the
// Executive Dashboard's domain cards; this module does not change them.

import { BUSINESS_DOMAINS } from "@/lib/constants";
import { serviceUrl, type ServiceName } from "./config";

export type Dependency = {
  /** The backend's own name (`obligations-svc`). */
  service: string;
  /** What a reader calls it. */
  label: string;
  /** Its registry key, or null when the console has no address for it. */
  key: ServiceName | null;
  /** Its readiness route, when it is not /readyz. */
  readyPath?: string;
};

const d = (service: string, label: string, key: ServiceName | null, readyPath?: string): Dependency => ({
  service,
  label,
  key,
  ...(readyPath ? { readyPath } : {}),
});

/** Services per business domain, in the order the brief lists them. */
export const DOMAIN_DEPENDENCIES: Record<string, Dependency[]> = {
  "identity-foundation": [
    // identity-context-svc mounts its readiness handler on /health only
    // (cmd/server/main.go); /readyz there is a 404, which read as "not ready".
    d("identity-context-svc", "Identity Context", "identityContext", "/health"),
    d("gateway-auth-svc", "Gateway Authentication", "gatewayAuth"),
    d("tenant-entity-registry-svc", "Tenant & Entity Registry", "tenantRegistry"),
    d("delegated-authority-svc", "Delegated Authority", "delegatedAuthority"),
    d("access-control-svc", "Roles & Access", "accessControl"),
    d("secret-vault-integration-svc", "Secret Vault", "secretVault"),
    d("configuration-feature-flag-svc", "Feature Flags & Config", "configuration"),
    d("notification-svc", "Notifications", "notification"),
    d("search-indexer-svc", "Search Indexer", "searchIndexer"),
  ],
  governance: [
    d("authorization-svc", "Authorization", "authorization"),
    d("policy-svc", "Policies & Controls", "policy"),
    d("jurisdiction-rules-svc", "Jurisdictions & Rules", "jurisdictionRules"),
    d("workflow-svc", "Workflows & Approvals", "workflow"),
    d("obligations-svc", "Obligations", "obligations"),
    d("evidence-requirements-svc", "Evidence Requirements", "evidence"),
    d("governance-decision-log-svc", "Governance Decision Log", "governance"),
  ],
  "evidence-audit": [
    d("audit-event-store-svc", "Audit Event Store", "auditEventStore"),
    d("document-vault-svc", "Document Vault", "documentVault"),
    d("evidence-manifest-svc", "Evidence Manifests", null),
    d("workflow-history-svc", "Workflow History", "workflowHistory"),
    d("schema-registry-svc", "Schema Registry", "schemaRegistry"),
    d("retention-registry-svc", "Retention Registry", "retentionRegistry"),
    d("metric-registry-svc", "Metric Registry", null),
    d("source-authority-svc", "Source Authority", "sourceAuthority"),
    d("kill-switch-registry-svc", "Kill Switch Registry", null),
  ],
  finance: [
    d("general-ledger-svc", "General Ledger", "generalLedger"),
    d("accounts-payable-svc", "Accounts Payable", "accountsPayable"),
    d("accounts-receivable-svc", "Accounts Receivable", "accountsReceivable"),
    d("bank-reconciliation-svc", "Bank Reconciliation", "bankReconciliation"),
    d("treasury-svc", "Treasury", "treasury"),
    d("financial-close-svc", "Financial Close", "financialClose"),
    d("intercompany-accounting-svc", "Intercompany Accounting", "intercompanyAccounting"),
    d("consolidation-svc", "Consolidation", "consolidation"),
    d("invoice-approval-svc", "Invoice Approval", "invoiceApproval"),
  ],
  "payroll-workforce": [
    d("employee-master-svc", "Employee Master", "employeeMaster"),
    d("employment-contracts-svc", "Employment Contracts", "employmentContracts"),
    d("payroll-run-svc", "Payroll Run", "payrollRun"),
    d("compensation-svc", "Compensation", "compensation"),
    d("benefits-svc", "Benefits", "benefits"),
    d("payroll-tax-svc", "Payroll Tax", "payrollTax"),
    d("payroll-exceptions-svc", "Payroll Exceptions", "payrollExceptions"),
    d("workforce-console-svc", "Workforce Console", "workforceConsole"),
    d("leave-absence-svc", "Leave & Absence", "leaveAbsence"),
    d("org-structure-svc", "Org Structure", "orgStructure"),
    d("offboarding-severance-svc", "Offboarding & Severance", "offboardingSeverance"),
    d("performance-review-svc", "Performance Review", "performanceReview"),
    d("workforce-compliance-svc", "Workforce Compliance", "workforceCompliance"),
  ],
  "legal-commercial": [
    d("contract-lifecycle-svc", "Contract Lifecycle", "contracts"),
    d("clause-template-svc", "Clauses & Templates", "clauseTemplate"),
    d("obligation-tracking-svc", "Obligation Tracking", "obligationTracking"),
    d("board-resolutions-svc", "Board Resolutions", "boardResolutions"),
    d("corporate-actions-svc", "Corporate Actions", "corporateActions"),
    d("counterparty-management-svc", "Counterparty Management", "counterparty"),
    d("procurement-workflow-svc", "Procurement Workflow", "procurementWorkflow"),
    d("purchase-request-svc", "Purchase Requests", "purchaseRequest"),
    d("purchase-order-svc", "Purchase Orders", "purchaseOrder"),
    d("vendor-due-diligence-svc", "Vendor Due Diligence", "vendorDueDiligence"),
    d("spend-controls-svc", "Spend Controls", "spendControls"),
  ],
  "tax-compliance": [
    d("tax-rules-svc", "Tax Rules", "taxRules"),
    d("tax-determination-svc", "Tax Determination", "taxDetermination"),
    d("vat-gst-svc", "VAT / GST", "vatGst"),
    d("corporate-tax-svc", "Corporate Tax", "corporateTax"),
    d("withholding-tax-svc", "Withholding Tax", "withholdingTax"),
    d("filing-preparation-svc", "Filing Preparation", "filingPreparation"),
    d("filing-tracker-svc", "Filing Tracker", "filingTracker"),
    d("compliance-status-svc", "Compliance Status", "complianceStatus"),
    d("exception-escalation-svc", "Exception & Escalation", "exceptionEscalation"),
  ],
  intelligence: [
    d("anomaly-detection-svc", "Anomaly Detection", "anomalyDetection"),
    d("forecasting-svc", "Forecasting", "forecasting"),
    d("compliance-risk-scoring-svc", "Compliance Risk Scoring", "complianceRiskScoring"),
    d("reconciliation-intelligence-svc", "Reconciliation Intelligence", "reconciliationIntel"),
    d("reporting-orchestration-svc", "Reporting Orchestration", "reportingOrchestration"),
    d("decision-support-svc", "Decision Support", "decisionSupport"),
    d("migration-integrity-svc", "Migration Integrity", "migrationIntegrity"),
  ],
  "security-trust": [
    d("carta-svc", "CARTA Access Risk", "carta"),
    d("siem-integration-svc", "SIEM Integration", "siemIntegration"),
    d("key-management-svc", "Key Management", "keyManagement"),
    d("mtls-management-svc", "mTLS Management", "mtlsManagement"),
  ],
  integration: [
    d("connectivity-api-bridge-svc", "Connectivity API Bridge", "connectivityBridge"),
    d("banking-connector-svc", "Banking Connector", "bankingConnector"),
    d("hris-connector-svc", "HRIS Connector", "hrisConnector"),
    d("tax-authority-interface-svc", "Tax Authority Interface", "taxAuthorityInterface"),
    d("esignature-integration-svc", "eSignature Integration", "esignature"),
    d("external-data-feed-svc", "External Data Feed", "externalDataFeed"),
  ],
  "commercial-plane": [
    d("commercial-account-svc", "Commercial Accounts", null),
    d("capability-registry-svc", "Capability Registry", null),
    d("ai-governance-svc", "AI Governance", "aiGovernance"),
  ],
};

/** A domain's name where a column has room for two words, not five. */
export const SHORT_LABEL: Record<string, string> = {
  "identity-foundation": "Identity & Scope",
  governance: "Governance",
  "evidence-audit": "Evidence & Audit",
  finance: "Finance",
  "payroll-workforce": "Payroll & Workforce",
  "legal-commercial": "Legal & Commercial",
  "tax-compliance": "Tax & Compliance",
  intelligence: "Intelligence",
  "security-trust": "Security & Trust",
  integration: "Integration",
  "commercial-plane": "Commercial Plane",
};

/** The domain a service belongs to (its first listing), for alert owners. */
export function domainOfService(service: string): { key: string; label: string; short: string } | null {
  for (const domain of BUSINESS_DOMAINS) {
    if ((DOMAIN_DEPENDENCIES[domain.key] ?? []).some((dep) => dep.service === service)) {
      return { key: domain.key, label: domain.label, short: SHORT_LABEL[domain.key] ?? domain.label };
    }
  }
  return null;
}

/** The reader's name for a service the brief lists, or the service name itself. */
export function serviceDisplayName(service: string): string {
  for (const deps of Object.values(DOMAIN_DEPENDENCIES)) {
    const hit = deps.find((dep) => dep.service === service);
    if (hit) return hit.label;
  }
  return service;
}

// ── probes ───────────────────────────────────────────────────────────────────

export type ProbeState = "ready" | "not-ready" | "unreachable" | "unconfigured";

export type Probe = Dependency & {
  state: ProbeState;
  /** The /readyz address probed (absent when unconfigured). */
  url?: string;
  /** The HTTP status a not-ready service answered with. */
  httpStatus?: number;
  /** The service's own reason (`db_unreachable`) or why no answer came. */
  reason?: string;
  latencyMs?: number;
  /**
   * Other services whose address resolves to the same URL. A ready answer
   * there may have come from any of them.
   */
  sharedWith: string[];
};

/** A status widget, not a data read: a service slower than this is not ready to serve. */
export const PROBE_TIMEOUT_MS = 1500;

type Answer = Pick<Probe, "state" | "httpStatus" | "reason" | "latencyMs">;

async function probe(target: string): Promise<Answer> {
  const started = Date.now();
  try {
    const res = await fetch(target, { signal: AbortSignal.timeout(PROBE_TIMEOUT_MS), cache: "no-store" });
    const latencyMs = Date.now() - started;
    if (res.ok) return { state: "ready", latencyMs };
    let reason: string | undefined;
    try {
      const body = (await res.json()) as { reason?: unknown; status?: unknown };
      if (typeof body.reason === "string") reason = body.reason;
      else if (typeof body.status === "string") reason = body.status;
    } catch {
      // A non-JSON refusal: the status code says enough.
    }
    return { state: "not-ready", httpStatus: res.status, reason, latencyMs };
  } catch (err) {
    const timedOut = err instanceof Error && (err.name === "TimeoutError" || err.name === "AbortError");
    return {
      state: "unreachable",
      reason: timedOut ? `No answer within ${PROBE_TIMEOUT_MS / 1000} s` : "Connection refused",
    };
  }
}

export type DomainState = "operational" | "degraded" | "unavailable" | "unmonitored";

export type DomainReading = {
  key: string;
  label: string;
  description: string;
  /** The domain's page in this console, when it has one. */
  href: string | null;
  state: DomainState;
  probes: Probe[];
  monitored: number;
  ready: number;
  /** One line on what the probes saw. */
  condition: string;
};

function describe(state: DomainState, probes: Probe[]): string {
  const monitored = probes.filter((p) => p.state !== "unconfigured");
  const failing = monitored.filter((p) => p.state !== "ready");
  const unconnected = probes.length - monitored.length;
  switch (state) {
    case "unmonitored":
      return "No service in this domain has a probe address";
    case "operational":
      return unconnected > 0
        ? `All ${monitored.length} monitored services ready · ${unconnected} not connected`
        : `All ${monitored.length} monitored services ready`;
    case "unavailable":
      return monitored.every((p) => p.state === "unreachable")
        ? `None of ${monitored.length} services answered`
        : `None of ${monitored.length} services ready`;
    case "degraded": {
      const first = failing[0];
      const what = first.state === "unreachable" ? "unreachable" : `not ready${first.httpStatus ? ` (HTTP ${first.httpStatus})` : ""}`;
      return failing.length > 1 ? `${first.label} ${what} · ${failing.length - 1} more` : `${first.label} ${what}`;
    }
  }
}

/**
 * Probe every connected service once (services sharing an address share one
 * probe) and read each domain off the results.
 *
 * All monitored services ready → operational; some → degraded; none →
 * unavailable; no probe address at all → unmonitored.
 */
export async function readDomainHealth(): Promise<{ domains: DomainReading[]; checkedAt: string }> {
  // Services on each base address (for the shared-address warning), and each
  // distinct readiness URL, probed once.
  const urls = new Map<string, Set<string>>();
  const targets = new Set<string>();
  const targetOf = (dep: Dependency) => `${serviceUrl(dep.key!)}${dep.readyPath ?? "/readyz"}`;
  for (const deps of Object.values(DOMAIN_DEPENDENCIES)) {
    for (const dep of deps) {
      if (!dep.key) continue;
      const url = serviceUrl(dep.key);
      if (!urls.has(url)) urls.set(url, new Set());
      urls.get(url)!.add(dep.service);
      targets.add(targetOf(dep));
    }
  }
  const answers = new Map(await Promise.all([...targets].map(async (t) => [t, await probe(t)] as const)));
  const checkedAt = new Date().toISOString();

  const domains = BUSINESS_DOMAINS.map((domain): DomainReading => {
    const probes = (DOMAIN_DEPENDENCIES[domain.key] ?? []).map((dep): Probe => {
      if (!dep.key) return { ...dep, state: "unconfigured", sharedWith: [] };
      const url = serviceUrl(dep.key);
      const target = targetOf(dep);
      return {
        ...dep,
        url: target,
        ...answers.get(target)!,
        sharedWith: [...(urls.get(url) ?? [])].filter((s) => s !== dep.service),
      };
    });
    const monitored = probes.filter((p) => p.state !== "unconfigured");
    const ready = monitored.filter((p) => p.state === "ready").length;
    const state: DomainState =
      monitored.length === 0
        ? "unmonitored"
        : ready === monitored.length
          ? "operational"
          : ready === 0
            ? "unavailable"
            : "degraded";
    return {
      key: domain.key,
      label: domain.label,
      description: domain.description,
      href: domain.destinations[0]?.href ?? null,
      state,
      probes,
      monitored: monitored.length,
      ready,
      condition: describe(state, probes),
    };
  });

  return { domains, checkedAt };
}

/**
 * Probe any list of dependencies the way readDomainHealth does: each distinct
 * readiness URL once, an unaddressed dependency "unconfigured" (never up or
 * down), and every service that shares a base address named on each probe.
 * The Services Control Center uses this for services outside the eleven
 * brief domains (Privacy, Payments & Procure-to-Pay).
 */
export async function probeDependencies(deps: Dependency[]): Promise<{ probes: Probe[]; checkedAt: string }> {
  const urls = new Map<string, Set<string>>();
  const targets = new Set<string>();
  const targetOf = (dep: Dependency) => `${serviceUrl(dep.key!)}${dep.readyPath ?? "/readyz"}`;
  for (const dep of deps) {
    if (!dep.key) continue;
    const url = serviceUrl(dep.key);
    if (!urls.has(url)) urls.set(url, new Set());
    urls.get(url)!.add(dep.service);
    targets.add(targetOf(dep));
  }
  const answers = new Map(await Promise.all([...targets].map(async (t) => [t, await probe(t)] as const)));
  const probes = deps.map((dep): Probe => {
    if (!dep.key) return { ...dep, state: "unconfigured", sharedWith: [] };
    const target = targetOf(dep);
    return {
      ...dep,
      url: target,
      ...answers.get(target)!,
      sharedWith: [...(urls.get(serviceUrl(dep.key)) ?? [])].filter((s) => s !== dep.service),
    };
  });
  return { probes, checkedAt: new Date().toISOString() };
}
