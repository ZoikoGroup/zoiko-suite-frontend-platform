// Live readiness of every business domain, for the Domain Health console.
//
// The eleven domains are docs/ZOIKOSUITE_PLATFORM_BRIEF.md §3 (BUSINESS_DOMAINS
// in lib/constants.ts). Each lists the services the brief names for it. A
// service with a registry entry in ./config.ts is probed on /readyz (or its own
// readiness route, `readyPath`) each time
// the page loads; one without an entry (the brief names it, the console has no
// address for it) is shown as "Out of scope", never as up or down.
//
// A service outside the deployment profile (./deployment-profile.ts) that does
// not answer at all is "Not deployed", not a failure: this deployment never ran
// it. One inside the profile, or one that answers with an error of its own, is
// a failure whatever the profile says.
//
// lib/api/health.ts keeps the older per-page DOMAINS probes behind the
// Executive Dashboard's domain cards; this module does not change them.

import { BUSINESS_DOMAINS } from "@/lib/constants";
import { serviceUrl, type ServiceName } from "./config";
import { deploymentScope, type DeploymentScope } from "./deployment-profile";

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
    d("evidence-manifest-svc", "Evidence Manifests", "evidenceManifest"),
    d("workflow-history-svc", "Workflow History", "workflowHistory"),
    d("schema-registry-svc", "Schema Registry", "schemaRegistry"),
    d("retention-registry-svc", "Retention Registry", "retentionRegistry"),
    d("metric-registry-svc", "Metric Registry", "metricRegistry"),
    d("source-authority-svc", "Source Authority", "sourceAuthority"),
    d("kill-switch-registry-svc", "Kill Switch Registry", "killSwitchRegistry"),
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
    d("commercial-account-svc", "Commercial Accounts", "commercialAccount"),
    d("capability-registry-svc", "Capability Registry", "capabilityRegistry"),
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

/** The reader's name for a service the brief lists, or the service name itself. */
export function serviceDisplayName(service: string): string {
  for (const deps of Object.values(DOMAIN_DEPENDENCIES)) {
    const hit = deps.find((dep) => dep.service === service);
    if (hit) return hit.label;
  }
  return service;
}

// ── probes ───────────────────────────────────────────────────────────────────

export type ProbeState =
  | "ready"
  | "not-ready"
  | "unreachable"
  /** Answered, and its own reason says configuration or credentials are missing. */
  | "config-required"
  /** Outside the deployment profile, and nothing answered for it: never deployed here. */
  | "not-deployed"
  /** No console address: outside this console's scope. */
  | "unconfigured";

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

/**
 * A status widget, not a data read: a service slower than this is not ready to serve.
 *
 * The clock starts when the probe is sent, but the answer is only read once the
 * server's event loop is free. Under `next dev` a page render can hold the loop
 * for well over 1.5 s, so a 1.5 s limit expired before answers that had already
 * arrived were read, and every domain showed "Down". 5 s clears a dev render;
 * ZOIKO_PROBE_TIMEOUT_MS overrides it.
 */
export const PROBE_TIMEOUT_MS = Number(process.env.ZOIKO_PROBE_TIMEOUT_MS) || 5000;

/**
 * What one probe saw. `answered` is false when nothing behind the address
 * replied: no connection, no reply in time, or the gateway's own 502/504 (or a
 * non-JSON 503) for a route with no live upstream. A service's own refusal —
 * any other status, or a JSON body — is an answer: something is deployed there.
 */
export type Answer = Pick<Probe, "state" | "httpStatus" | "reason" | "latencyMs"> & { answered: boolean };

/** A readiness reason that names missing configuration or credentials. */
export const CONFIG_REASON = /not[\s_-]?configured|configuration[\s_-]?required|missing[\s_-]?(?:config|configuration|credentials?)|credentials?[\s_-]?(?:missing|required)/i;

export async function probe(target: string): Promise<Answer> {
  const started = Date.now();
  try {
    const res = await fetch(target, { signal: AbortSignal.timeout(PROBE_TIMEOUT_MS), cache: "no-store" });
    const latencyMs = Date.now() - started;
    if (res.ok) return { state: "ready", latencyMs, answered: true };
    let reason: string | undefined;
    let json = false;
    try {
      const body = (await res.json()) as { reason?: unknown; status?: unknown; error?: unknown };
      json = true;
      if (typeof body.reason === "string") reason = body.reason;
      else if (typeof body.error === "string") reason = body.error;
      else if (typeof body.status === "string") reason = body.status;
    } catch {
      // A non-JSON refusal: the status code says enough.
    }
    const noUpstream = !json && (res.status === 502 || res.status === 503 || res.status === 504);
    if (noUpstream) {
      return { state: "unreachable", httpStatus: res.status, reason: `Gateway has no live upstream (HTTP ${res.status})`, latencyMs, answered: false };
    }
    if (reason && CONFIG_REASON.test(reason)) {
      return { state: "config-required", httpStatus: res.status, reason, latencyMs, answered: true };
    }
    return { state: "not-ready", httpStatus: res.status, reason, latencyMs, answered: true };
  } catch (err) {
    const timedOut = err instanceof Error && (err.name === "TimeoutError" || err.name === "AbortError");
    return {
      state: "unreachable",
      reason: timedOut ? `No answer within ${PROBE_TIMEOUT_MS / 1000} s` : "Connection refused",
      answered: false,
    };
  }
}

/**
 * A probe's state under the deployment scope. Only a service the scope leaves
 * out, and for which nothing answered, becomes "not-deployed"; everything else
 * keeps what the probe saw. With no scope every service is expected.
 */
export function classify(service: string, answer: Answer, scope: DeploymentScope | null): Pick<Probe, "state" | "httpStatus" | "reason" | "latencyMs"> {
  const { answered, ...seen } = answer;
  if (seen.state === "ready" || answered || !scope || scope.services.has(service)) return seen;
  return {
    state: "not-deployed",
    reason: `Not in the ${scope.profile} deployment profile, and nothing answered (${seen.reason ?? "no answer"})`,
  };
}

export type DomainState = "operational" | "degraded" | "config-required" | "unavailable" | "not-deployed" | "unmonitored";

export type DomainReading = {
  key: string;
  label: string;
  description: string;
  /** The domain's page in this console, when it has one. */
  href: string | null;
  state: DomainState;
  probes: Probe[];
  /** Services deployed here (every probed one but "not-deployed"). */
  monitored: number;
  ready: number;
  /** Services the deployment profile leaves out and that did not answer. */
  notDeployed: number;
  /** One line on what the probes saw. */
  condition: string;
};

/** A domain's state from its probes: only deployed services count toward health. */
export function domainStateOf(probes: Probe[]): DomainState {
  const deployed = probes.filter((p) => p.state !== "unconfigured" && p.state !== "not-deployed");
  const ready = deployed.filter((p) => p.state === "ready").length;
  if (deployed.length === 0) return probes.some((p) => p.state === "not-deployed") ? "not-deployed" : "unmonitored";
  if (ready === deployed.length) return "operational";
  const failing = deployed.filter((p) => p.state !== "ready");
  if (failing.every((p) => p.state === "config-required")) return "config-required";
  return ready === 0 ? "unavailable" : "degraded";
}

function describe(state: DomainState, probes: Probe[]): string {
  const monitored = probes.filter((p) => p.state !== "unconfigured" && p.state !== "not-deployed");
  const failing = monitored.filter((p) => p.state !== "ready");
  const notDeployed = probes.filter((p) => p.state === "not-deployed").length;
  const unconnected = probes.filter((p) => p.state === "unconfigured").length;
  const tail = [notDeployed && `${notDeployed} not deployed`, unconnected && `${unconnected} out of scope`].filter(Boolean).join(" · ");
  const withTail = (s: string) => (tail ? `${s} · ${tail}` : s);
  switch (state) {
    case "unmonitored":
      return "No service in this domain has a probe address";
    case "not-deployed":
      return withTail("No service in this domain is deployed here");
    case "operational":
      return withTail(`All ${monitored.length} ${notDeployed ? "deployed" : "monitored"} services ready`);
    case "config-required":
      return withTail(
        failing.length > 1
          ? `${failing[0].label} needs configuration · ${failing.length - 1} more`
          : `${failing[0].label} needs configuration`,
      );
    case "unavailable":
      return withTail(
        monitored.every((p) => p.state === "unreachable")
          ? `None of ${monitored.length} services answered`
          : `None of ${monitored.length} services ready`,
      );
    case "degraded": {
      const first = failing.find((p) => p.state !== "config-required") ?? failing[0];
      const what =
        first.state === "unreachable"
          ? "unreachable"
          : first.state === "config-required"
            ? "needs configuration"
            : `not ready${first.httpStatus ? ` (HTTP ${first.httpStatus})` : ""}`;
      return withTail(failing.length > 1 ? `${first.label} ${what} · ${failing.length - 1} more` : `${first.label} ${what}`);
    }
  }
}

/**
 * Probe every connected service once (services sharing an address share one
 * probe) and read each domain off the results.
 *
 * Only deployed services count (see domainStateOf): all ready → operational;
 * the only failures need configuration → config-required; some ready →
 * degraded; none → unavailable; nothing deployed → not-deployed; no probe
 * address at all → unmonitored.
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
  const scope = deploymentScope();

  const domains = BUSINESS_DOMAINS.map((domain): DomainReading => {
    const probes = (DOMAIN_DEPENDENCIES[domain.key] ?? []).map((dep): Probe => {
      if (!dep.key) return { ...dep, state: "unconfigured", sharedWith: [] };
      const url = serviceUrl(dep.key);
      const target = targetOf(dep);
      return {
        ...dep,
        url: target,
        ...classify(dep.service, answers.get(target)!, scope),
        sharedWith: [...(urls.get(url) ?? [])].filter((s) => s !== dep.service),
      };
    });
    const monitored = probes.filter((p) => p.state !== "unconfigured" && p.state !== "not-deployed");
    const ready = monitored.filter((p) => p.state === "ready").length;
    const state = domainStateOf(probes);
    return {
      key: domain.key,
      label: domain.label,
      description: domain.description,
      href: domain.destinations[0]?.href ?? null,
      state,
      probes,
      monitored: monitored.length,
      ready,
      notDeployed: probes.filter((p) => p.state === "not-deployed").length,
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
  const scope = deploymentScope();
  const probes = deps.map((dep): Probe => {
    if (!dep.key) return { ...dep, state: "unconfigured", sharedWith: [] };
    const target = targetOf(dep);
    return {
      ...dep,
      url: target,
      ...classify(dep.service, answers.get(target)!, scope),
      sharedWith: [...(urls.get(serviceUrl(dep.key)) ?? [])].filter((s) => s !== dep.service),
    };
  });
  return { probes, checkedAt: new Date().toISOString() };
}
