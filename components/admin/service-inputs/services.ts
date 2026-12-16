/**
 * Sample inputs for the 37 Blocks 6-10 services. Each domain page shows its
 * own services through DomainServiceInputs; the requests go through
 * /api/backend/dispatch, which sets the identity headers from the session.
 */

export interface ServiceDef {
  id: number;
  block: string;
  domain: string;
  name: string;
  port: number;
  method: "GET" | "POST" | "PATCH" | "DELETE";
  path: string;
  description: string;
  input: Record<string, unknown>;
}

export const SERVICES: ServiceDef[] = [
  // ── BLOCK 6 · LEGAL, CORPORATE & COMMERCIAL (11) ──────────────────────────
  {
    id: 1,
    block: "Block 6",
    domain: "Legal, Corporate & Commercial",
    name: "contract-lifecycle-svc",
    port: 8119,
    method: "POST",
    path: "/api/v1/contracts",
    description: "Enterprise Master Services Agreement draft & lifecycle orchestration",
    input: {
      title: "Enterprise Master Services Agreement - GlobalCloud Inc",
      contract_type: "MSA",
      counterparty_id: "cp-globalcloud-01",
      counterparty_name: "GlobalCloud Inc",
      currency: "GBP",
      total_value: 320000,
      effective_from: "2026-10-01T00:00:00Z",
      status: "DRAFT"
    }
  },
  {
    id: 2,
    block: "Block 6",
    domain: "Legal, Corporate & Commercial",
    name: "clause-template-svc",
    port: 8120,
    method: "POST",
    path: "/api/v1/clauses",
    description: "Standard legal clause library and jurisdictional template engine",
    input: {
      title: "UK GDPR Standard Model Clauses 2026",
      category: "DATA_PROTECTION",
      body: "The Data Processor shall process personal data solely in accordance with documented instructions of the Data Controller.",
      jurisdiction_id: "GB",
      is_standard: true,
      status: "APPROVED"
    }
  },
  {
    id: 3,
    block: "Block 6",
    domain: "Legal, Corporate & Commercial",
    name: "obligation-tracking-svc",
    port: 8121,
    method: "POST",
    path: "/api/v1/obligations",
    description: "Contractual obligation deadlines, audit milestones and compliance covenants",
    input: {
      contract_id: "c-001",
      title: "Annual ISO 27001 SOC-2 Type II Audit Certification",
      description: "Deliver renewed SOC-2 Type II certification report to counterparty",
      due_date: "2026-12-15T00:00:00Z",
      risk_level: "HIGH",
      status: "PENDING"
    }
  },
  {
    id: 4,
    block: "Block 6",
    domain: "Legal, Corporate & Commercial",
    name: "board-resolutions-svc",
    port: 8122,
    method: "POST",
    path: "/api/v1/meetings",
    description: "Schedule executive board resolutions and governance committee meetings",
    input: {
      meeting_type: "BOARD_OF_DIRECTORS",
      title: "Q3 2026 Strategic Expansion & Subsidiary Funding Meeting",
      scheduled_date: "2026-10-15T14:00:00Z",
      location: "London HQ / Virtual Boardroom",
      quorum_required: 3,
      status: "SCHEDULED"
    }
  },
  {
    id: 5,
    block: "Block 6",
    domain: "Legal, Corporate & Commercial",
    name: "corporate-actions-svc",
    port: 8123,
    method: "POST",
    path: "/api/v1/corporate-actions",
    description: "Propose corporate restructuring, share issuance or dividend actions",
    input: {
      action_type: "EQUITY_INCENTIVE_GRANT",
      description: "Approve 2026 Employee Stock Option Scheme Allotment",
      authorized_shares: 250000,
      share_class: "ORDINARY_B",
      status: "PROPOSED"
    }
  },
  {
    id: 6,
    block: "Block 6",
    domain: "Legal, Corporate & Commercial",
    name: "counterparty-management-svc",
    port: 8124,
    method: "GET",
    path: "/api/v1/counterparties",
    description: "List all KYC-verified counterparties and corporate affiliations",
    input: {
      status: "VERIFIED",
      jurisdiction_id: "GB",
      risk_classification: "TIER_1",
      limit: 50
    }
  },
  {
    id: 7,
    block: "Block 6",
    domain: "Legal, Corporate & Commercial",
    name: "purchase-request-svc",
    port: 8100,
    method: "POST",
    path: "/api/v1/purchase-requests",
    description: "Submit a commercial procurement requisition for departmental approval",
    input: {
      title: "Core Infrastructure High-Performance Compute Cluster",
      department: "Engineering",
      estimated_amount: 45000,
      currency: "GBP",
      priority: "HIGH",
      justification: "Critical multi-tenant throughput scaling"
    }
  },
  {
    id: 8,
    block: "Block 6",
    domain: "Legal, Corporate & Commercial",
    name: "purchase-order-svc",
    port: 8129,
    method: "POST",
    path: "/api/v1/purchase-orders",
    description: "Raise an authorized vendor purchase order",
    input: {
      po_number: "PO-2026-189",
      vendor_name: "CloudVault Infrastructure Ltd",
      description: "Annual Enterprise Cloud Storage & Compute Reserved Instances",
      amount: 96000,
      currency: "GBP",
      status: "APPROVED"
    }
  },
  {
    id: 9,
    block: "Block 6",
    domain: "Legal, Corporate & Commercial",
    name: "spend-controls-svc",
    port: 8131,
    method: "POST",
    path: "/api/v1/spend-controls/limits",
    description: "Set departmental spend limits and multi-tiered approval ceilings",
    input: {
      category: "Software & Cloud Infrastructure",
      department: "Engineering",
      annual_limit_amount: 400000,
      currency: "GBP",
      approval_threshold: 25000,
      period: "ANNUAL"
    }
  },
  {
    id: 10,
    block: "Block 6",
    domain: "Legal, Corporate & Commercial",
    name: "vendor-due-diligence-svc",
    port: 8135,
    method: "GET",
    path: "/api/v1/vendors",
    description: "Query vendor due diligence status, sanction screening, and risk scores",
    input: {
      vendor_id: "v-cloudvault-01",
      risk_tier: "LOW",
      sanctions_screened: true,
      compliance_status: "APPROVED"
    }
  },
  {
    id: 11,
    block: "Block 6",
    domain: "Legal, Corporate & Commercial",
    name: "procurement-workflow-svc",
    port: 8134,
    method: "POST",
    path: "/api/v1/procurement/workflows",
    description: "Initiate multi-tier procurement approval lifecycle",
    input: {
      requisition_id: "req-2026-902",
      workflow_type: "TWO_TIER_EXECUTIVE",
      approval_chain: ["finance_director", "procurement_lead"],
      status: "ACTIVE"
    }
  },

  // ── BLOCK 7 · TAX & COMPLIANCE (9) ────────────────────────────────────────
  {
    id: 12,
    block: "Block 7",
    domain: "Tax & Compliance",
    name: "tax-rules-svc",
    port: 8125,
    method: "POST",
    path: "/api/v1/tax-rules",
    description: "Register statutory tax rate rule and exemptions schedule",
    input: {
      jurisdiction_id: "GB",
      rule_code: "UK-VAT-STANDARD-20",
      name: "UK Standard VAT 20%",
      category: "VAT",
      tax_rate_percentage: 20.0,
      standard_deductions: 0,
      exemptions_json: "{\"domestic_energy\":false}",
      status: "ACTIVE",
      version: 1,
      effective_from: "2026-09-01T00:00:00Z"
    }
  },
  {
    id: 13,
    block: "Block 7",
    domain: "Tax & Compliance",
    name: "tax-determination-svc",
    port: 8126,
    method: "POST",
    path: "/api/v1/tax-determinations",
    description: "Real-time tax determination and Nexus evaluation for cross-border trades",
    input: {
      transaction_id: "tx-inv-2026-8841",
      source_module: "ACCOUNTS_PAYABLE",
      legal_entity_id: "(your session)",
      jurisdiction_id: "GB",
      tax_category: "VAT",
      gross_amount: 150000,
      taxable_amount: 150000,
      currency: "GBP",
      status: "CALCULATED"
    }
  },
  {
    id: 14,
    block: "Block 7",
    domain: "Tax & Compliance",
    name: "vat-gst-svc",
    port: 8127,
    method: "POST",
    path: "/api/v1/vat-returns",
    description: "Submit quarterly VAT/GST return filing with input/output tax reconciliations",
    input: {
      legal_entity_id: "(your session)",
      jurisdiction_id: "GB",
      tax_registration_number: "GB998877665",
      tax_period: "2026-Q3",
      total_sales_amount: 520000,
      total_purchase_amount: 210000,
      output_tax_amount: 104000,
      input_tax_amount: 42000,
      currency: "GBP"
    }
  },
  {
    id: 15,
    block: "Block 7",
    domain: "Tax & Compliance",
    name: "corporate-tax-svc",
    port: 8128,
    method: "POST",
    path: "/api/v1/corporate-tax-returns",
    description: "Compute and file statutory corporate income tax obligations",
    input: {
      legal_entity_id: "(your session)",
      jurisdiction_id: "GB",
      tax_registration_number: "GB-CT-443322",
      fiscal_year: 2026,
      accounting_period_start: "2026-01-01",
      accounting_period_end: "2026-12-31",
      gross_revenue: 3500000,
      allowable_deductions: 2100000,
      taxable_income: 1400000,
      tax_rate_percent: 25.0,
      currency: "GBP"
    }
  },
  {
    id: 16,
    block: "Block 7",
    domain: "Tax & Compliance",
    name: "withholding-tax-svc",
    port: 8202,
    method: "POST",
    path: "/api/v1/withholding-tax",
    description: "Calculate and apply cross-border withholding tax deductions",
    input: {
      legal_entity_id: "(your session)",
      jurisdiction_id: "DE",
      counterparty_id: "cp-acme-gmbh-01",
      payment_reference: "PAY-DE-2026-09",
      payment_type: "ROYALTIES",
      gross_payment_amount: 85000,
      taxable_base_amount: 85000,
      withholding_rate_percent: 15.0,
      withheld_amount: 12750,
      currency: "EUR"
    }
  },
  {
    id: 17,
    block: "Block 7",
    domain: "Tax & Compliance",
    name: "filing-preparation-svc",
    port: 8176,
    method: "POST",
    path: "/api/v1/filing-preparation/drafts",
    description: "Generate structured electronic drafts for jurisdictional tax submissions",
    input: {
      legal_entity_id: "(your session)",
      jurisdiction_id: "GB",
      filing_type: "VAT_RETURN",
      period_key: "2026-Q3",
      due_date: "2026-10-31T00:00:00Z",
      payload_data: "{\"box1\":104000,\"box4\":42000,\"box5\":62000}",
      notes: "Q3 2026 VAT filing draft processed via Zoiko console"
    }
  },
  {
    id: 18,
    block: "Block 7",
    domain: "Tax & Compliance",
    name: "filing-tracker-svc",
    port: 8204,
    method: "POST",
    path: "/api/v1/filing-tracker/requirements",
    description: "Register mandatory regulatory filing schedule and SLA deadlines",
    input: {
      obligation: "UK Companies House Annual Confirmation Statement",
      jurisdiction: "GB",
      authority: "Companies House",
      due_date: "2026-11-30",
      status: "PENDING"
    }
  },
  {
    id: 19,
    block: "Block 7",
    domain: "Tax & Compliance",
    name: "compliance-status-svc",
    port: 8152,
    method: "GET",
    path: "/api/v1/compliance-status",
    description: "Multi-jurisdiction corporate compliance posture and audit indicators",
    input: {
      domain: "GLOBAL_GOVERNANCE",
      jurisdiction: "GB",
      status_filter: "ALL",
      include_metrics: true
    }
  },
  {
    id: 20,
    block: "Block 7",
    domain: "Tax & Compliance",
    name: "exception-escalation-svc",
    port: 8205,
    method: "POST",
    path: "/api/v1/exception-escalation/exceptions",
    description: "Raise a compliance exception case (opens OPEN; another principal resolves it)",
    input: {
      exception_type: "MISSED_DEADLINE",
      severity_level: "HIGH",
      linked_object_type: "FILING",
      linked_object_id: "6f1c2a9e-4b7d-4e2a-9c3f-1a2b3c4d5e6f",
      assigned_to_role: "COMPLIANCE_LEAD"
    }
  },

  // ── BLOCK 8 · INTELLIGENCE & REPORTING (6) ────────────────────────────────
  {
    id: 21,
    block: "Block 8",
    domain: "Intelligence & Reporting",
    name: "anomaly-detection-svc",
    port: 8190,
    method: "GET",
    path: "/api/v1/anomalies",
    description: "AI-driven transaction anomaly detector and suspicious event detector",
    input: {
      timeframe: "LAST_30_DAYS",
      sensitivity: "HIGH",
      threshold_score: 0.85,
      limit: 20
    }
  },
  {
    id: 22,
    block: "Block 8",
    domain: "Intelligence & Reporting",
    name: "forecasting-svc",
    port: 8191,
    method: "GET",
    path: "/api/v1/forecasts",
    description: "Predictive cash flow, capital expenditure and tax liability projections",
    input: {
      forecast_horizon_months: 12,
      scenario: "BASE_GROWTH",
      currency: "GBP",
      include_confidence_bands: true
    }
  },
  {
    id: 23,
    block: "Block 8",
    domain: "Intelligence & Reporting",
    name: "compliance-risk-scoring-svc",
    port: 8192,
    method: "GET",
    path: "/api/v1/compliance/risk-scores",
    description: "Dynamic risk scoring based on regulatory exposure and filing velocity",
    input: {
      jurisdiction_id: "GB",
      legal_entity_id: "(your session)",
      risk_model: "DYNAMIC_WEIGHTED_V2",
      include_historical: true
    }
  },
  {
    id: 24,
    block: "Block 8",
    domain: "Intelligence & Reporting",
    name: "reconciliation-intelligence-svc",
    port: 8196,
    method: "GET",
    path: "/api/v1/reconciliation/intelligence",
    description: "Automated fuzzy transaction matching and unallocated balance resolver",
    input: {
      tolerance_pct: 0.05,
      match_rule: "EXACT_AND_FUZZY",
      unmatched_only: true,
      period: "2026-09"
    }
  },
  {
    id: 25,
    block: "Block 8",
    domain: "Intelligence & Reporting",
    name: "reporting-orchestration-svc",
    port: 8194,
    method: "POST",
    path: "/api/v1/reports/orchestrate",
    description: "Generate end-to-end statutory and board governance report packages",
    input: {
      report_type: "QUARTERLY_EXECUTIVE_SUMMARY",
      period: "2026-Q3",
      format: "JSON_AND_PDF",
      include_audit_trail: true
    }
  },
  {
    id: 26,
    block: "Block 8",
    domain: "Intelligence & Reporting",
    name: "decision-support-svc",
    port: 8197,
    method: "GET",
    path: "/api/v1/decision-support",
    description: "Algorithmic governance recommendations and policy simulation",
    input: {
      policy_domain: "STATUTORY_TAX",
      confidence_floor: 0.9,
      jurisdiction: "GB",
      mode: "RECOMMENDATION"
    }
  },

  // ── BLOCK 9 · SECURITY & SETTINGS (5) ─────────────────────────────────────
  {
    id: 27,
    block: "Block 8",
    domain: "Intelligence & Reporting",
    name: "migration-integrity-svc",
    port: 8195,
    method: "GET",
    path: "/api/v1/migrations/integrity",
    description: "Verify cryptographic state verification and schema upgrade integrity",
    input: {
      migration_batch: "BATCH-2026-09",
      verify_checksums: true,
      audit_ledger: "ACTIVE"
    }
  },
  {
    id: 28,
    block: "Block 9",
    domain: "Security & Settings",
    name: "mtls-management-svc",
    port: 8140,
    method: "GET",
    path: "/api/v1/mtls/certificates",
    description: "Manage service-to-service mutual TLS x509 certificates and trust bundles",
    input: {
      ca_bundle_version: "v3.2",
      include_expired: false,
      min_days_remaining: 60
    }
  },
  {
    id: 29,
    block: "Block 9",
    domain: "Security & Settings",
    name: "siem-integration-svc",
    port: 8141,
    method: "POST",
    path: "/api/v1/siem/events",
    description: "Transmit security telemetry and policy violation events to corporate SIEM",
    input: {
      event_type: "ADMIN_SECURITY_AUDIT",
      source: "ZOIKO_CONSOLE",
      severity: "INFO",
      details: "Privileged administrator active session verified"
    }
  },
  {
    id: 30,
    block: "Block 9",
    domain: "Security & Settings",
    name: "carta-svc",
    port: 8142,
    method: "GET",
    path: "/api/v1/carta/captable",
    description: "Synchronize shareholder equity ledgers and Carta cap table ownership",
    input: {
      legal_entity_id: "(your session)",
      share_class: "COMMON_AND_PREFERRED",
      as_of_date: "2026-09-25"
    }
  },
  {
    id: 31,
    block: "Block 9",
    domain: "Security & Settings",
    name: "key-management-svc",
    port: 8143,
    method: "GET",
    path: "/api/v1/keys",
    description: "Hardware Security Module (HSM) key rotation and cryptographic envelope keys",
    input: {
      key_ring: "zoiko-vault-master",
      status: "ENABLED",
      algorithm: "AES-256-GCM"
    }
  },

  // ── BLOCK 10 · INTEGRATION & EXTENSIBILITY (6) ───────────────────────────
  {
    id: 32,
    block: "Block 10",
    domain: "Integration & Extensibility",
    name: "connectivity-api-bridge-svc",
    port: 8144,
    method: "GET",
    path: "/api/v1/bridge/connections",
    description: "External API gateway bridge and third-party webhook router",
    input: {
      bridge_type: "WEBHOOK_INGRESS",
      protocol: "REST_HTTPS",
      health_only: false
    }
  },
  {
    id: 33,
    block: "Block 10",
    domain: "Integration & Extensibility",
    name: "banking-connector-svc",
    port: 8145,
    method: "GET",
    path: "/api/v1/banking/connectors",
    description: "OpenBanking ISO 20022 and SWIFT transactional feeds",
    input: {
      connector_type: "OPEN_BANKING_UK",
      settlement_network: "BACS_AND_CHAPS",
      active: true
    }
  },
  {
    id: 34,
    block: "Block 10",
    domain: "Integration & Extensibility",
    name: "hris-connector-svc",
    port: 8146,
    method: "GET",
    path: "/api/v1/hris/connections",
    description: "Bi-directional employee sync with Workday, BambooHR, and HiBob",
    input: {
      provider: "WORKDAY_GLOBAL",
      sync_direction: "BI_DIRECTIONAL",
      include_contractors: true
    }
  },
  {
    id: 35,
    block: "Block 10",
    domain: "Integration & Extensibility",
    name: "tax-authority-interface-svc",
    port: 8147,
    method: "POST",
    path: "/api/v1/tax-authority/interfaces",
    description: "Configure direct electronic connection to tax authority gateways",
    input: {
      jurisdiction_id: "GB",
      authority_code: "HMRC-MTD-VAT",
      authority_name: "HMRC Making Tax Digital (MTD)",
      api_endpoint: "https://api.service.hmrc.gov.uk/organisations/vat",
      auth_type: "OAUTH2",
      protocol: "REST"
    }
  },
  {
    id: 36,
    block: "Block 10",
    domain: "Integration & Extensibility",
    name: "esignature-integration-svc",
    port: 8200,
    method: "POST",
    path: "/api/v1/esignature/envelopes",
    description: "Dispatch DocuSign / Adobe Sign legal signature packets",
    input: {
      document_id: "doc-msa-2026-001",
      signers: [
        { name: "", email: "", role: "SIGNATORY" }
      ],
      expiration_days: 7
    }
  },
  {
    id: 37,
    block: "Block 10",
    domain: "Integration & Extensibility",
    name: "external-data-feed-svc",
    port: 8149,
    method: "GET",
    path: "/api/v1/feeds",
    description: "Foreign exchange rate indices, inflation metrics, and benchmark rates",
    input: {
      feed_type: "FX_AND_STATUTORY_BENCHMARK",
      base_currency: "GBP",
      frequency: "HOURLY"
    }
  }
];

/** The domain page each block's services appear on. */
export type DomainPage = "legal" | "tax" | "intelligence" | "security" | "integration";

const BLOCK_PAGE: Record<string, DomainPage> = {
  "Block 6": "legal",
  "Block 7": "tax",
  "Block 8": "intelligence",
  "Block 9": "security",
  "Block 10": "integration",
};

export function servicesFor(page: DomainPage): ServiceDef[] {
  return SERVICES.filter((s) => BLOCK_PAGE[s.block] === page);
}

const WORDS: Record<string, string> = {
  api: "API", vat: "VAT", gst: "GST", siem: "SIEM", hris: "HRIS", mtls: "mTLS", carta: "CARTA", esignature: "eSignature",
};

/** "contract-lifecycle-svc" -> "Contract Lifecycle", "vat-gst-svc" -> "VAT / GST". */
export function serviceLabel(name: string): string {
  if (name === "vat-gst-svc") return "VAT / GST";
  return name
    .replace(/-svc$/, "")
    .split("-")
    .map((w) => WORDS[w] ?? w.charAt(0).toUpperCase() + w.slice(1))
    .join(" ");
}
