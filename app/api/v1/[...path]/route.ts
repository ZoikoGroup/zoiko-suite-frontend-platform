import { NextRequest, NextResponse } from "next/server";
import { SESSION_COOKIE, decodeSession } from "@/lib/auth";
import type { CallerIdentity } from "@/lib/api/envelope";
import type { ApiResult, ApiWriteResult } from "@/lib/api/client";

// Active domain imports (Blocks 6–10)
import {
  listTaxRules,
  listTaxDeterminations,
  listVATReturns,
  listCorporateTaxReturns,
  listWithholdingObligations,
  listFilingDrafts,
  listTaxAuthorityInterfaces,
  getTaxSummaryStats,
  listUpcomingTaxDeadlines,
  createTaxRule,
  evaluateTaxDetermination,
  createVATReturn,
  createCorporateTaxReturn,
  createWithholdingObligation,
  createFilingDraft,
  registerTaxAuthorityInterface,
  testTaxAuthorityConnection,
  finalizeFilingDraft,
} from "@/lib/api/tax";

import {
  listContracts,
  listClauses,
  listObligations,
  listBoardMeetings,
  listCorporateActions,
  listCounterparties,
  createClause,
  createBoardMeeting,
  createCorporateAction,
  listBoardResolutions,
} from "@/lib/api/legal";
import { draftContract } from "@/lib/api/contracts";

import { listJournals } from "@/lib/api/general-ledger";
import { listFiscalPeriods } from "@/lib/api/financial-close";
import { listCustomerInvoices } from "@/lib/api/accounts-receivable";
import { listVendorInvoices } from "@/lib/api/accounts-payable";
import { listStatementLines } from "@/lib/api/bank-reconciliation";
import { listIntercompanyEntries } from "@/lib/api/intercompany";

import { listPurchaseOrders, listSpendLimits } from "@/lib/api/commercial-ops";
import { issuePurchaseOrder } from "@/lib/api/purchase-orders";
import { listPurchaseRequests } from "@/lib/api/purchase-requests";
import { createSpendPolicy } from "@/lib/api/spend-controls";
import { listVendorChecks } from "@/lib/api/vendor-due-diligence";

import {
  listFilingRequirements,
  listComplianceEvaluations,
  listEscalatedExceptions,
  createFilingRequirement,
  createEscalatedException,
  evaluateCompliance,
} from "@/lib/api/compliance";

import { listEvidenceRequirements } from "@/lib/api/evidence";
import { listFeatureFlags, listConfigEntries } from "@/lib/api/configuration";
import { listDelegations, getDelegation } from "@/lib/api/delegations";
import { listLeases, listApplicableSecretPolicyVersions, listSecretAudit } from "@/lib/api/secret-vault";
import {
  listMtlsCertificates,
  listSiemEvents,
  listCartaAssessments,
  evaluateCartaAccess,
  listKmsKeys,
  rotateKmsKey,
} from "@/lib/api/security-trust";
import {
  createAIRun,
  setActionRiskClassification,
  registerModelProvider,
} from "@/lib/api/ai-governance";
import {
  listAnomalies,
  listForecasts,
  listRiskScores,
  listReconciliations,
  listReports,
  listRecommendations,
  listMigrationJobs as listIntelligenceMigrationJobs,
} from "@/lib/api/intelligence";
import {
  listBridgeConnections,
  listBankConnections,
  triggerBankSync,
  listHrisConnections,
  triggerHrisSync,
  listEsignatureEnvelopes,
  listExternalDataFeeds,
} from "@/lib/api/integration";

/**
 * The caller's identity, from the session cookie only.
 *
 * This route is outside the proxy's /admin matcher, so it is the only check
 * between an anonymous request and the backend. It used to substitute a fixed
 * demo principal/tenant/legal entity when there was no session, which let an
 * unauthenticated caller read and write as that tenant. No session → null → 401.
 */
async function resolveIdentity(req: NextRequest): Promise<Required<CallerIdentity> | null> {
  const session = decodeSession(req.cookies.get(SESSION_COOKIE)?.value);
  if (!session?.principalId || !session.tenantId) return null;
  return {
    principalId: session.principalId,
    tenantId: session.tenantId,
    legalEntityId: session.legalEntityId,
  } as Required<CallerIdentity>;
}

const UNAUTHENTICATED = () =>
  NextResponse.json({ error: "unauthenticated", message: "Sign in to use this API." }, { status: 401 });

/**
 * A list read under `key`, or the upstream failure with its status.
 *
 * The older mappings above answer { key: [] } with 200 when the service fails,
 * so an outage reads as an empty register. The mappings that use this helper
 * report the failure instead; `page_limit` says when the list is one page.
 */
function listResponse<T>(key: string, res: ApiResult<T[]>, pageLimit: number | null = null) {
  if (res.ok) return NextResponse.json({ [key]: res.data, page_limit: pageLimit });
  return NextResponse.json(
    { error: res.error.message, kind: res.error.kind },
    { status: res.error.kind === "http" && res.error.status ? res.error.status : 502 },
  );
}

/** Page size asked of the services whose lists are bounded; see page_limit. */
const LIST_PAGE = 200;

export async function GET(req: NextRequest, { params }: { params: Promise<{ path: string[] }> }) {
  const { path } = await params;
  const endpoint = path.join("/");
  const identity = await resolveIdentity(req);
  if (!identity) return UNAUTHENTICATED();
  const status = req.nextUrl.searchParams.get("status") ?? undefined;

  // ── Tax Domain ─────────────────────────────────────────────────────────────
  if (endpoint === "tax-rules") {
    const res = await listTaxRules(identity);
    return NextResponse.json({ tax_rules: res.ok ? res.data : [] });
  }
  if (endpoint === "tax-determinations") {
    const res = await listTaxDeterminations(identity);
    return NextResponse.json({ determinations: res.ok ? res.data : [] });
  }
  if (endpoint === "vat-returns") {
    const res = await listVATReturns(identity);
    return NextResponse.json({ vat_returns: res.ok ? res.data : [] });
  }
  if (endpoint === "corporate-tax-returns") {
    const res = await listCorporateTaxReturns(identity);
    return NextResponse.json({ corporate_tax_returns: res.ok ? res.data : [] });
  }
  if (endpoint === "withholding-tax") {
    const res = await listWithholdingObligations(identity);
    return NextResponse.json({ withholding_obligations: res.ok ? res.data : [] });
  }
  if (endpoint === "filing-preparation/drafts") {
    const res = await listFilingDrafts(identity);
    return NextResponse.json({ filing_drafts: res.ok ? res.data : [] });
  }
  if (endpoint === "tax-authority/interfaces") {
    const res = await listTaxAuthorityInterfaces(identity);
    return NextResponse.json({ tax_authority_interfaces: res.ok ? res.data : [] });
  }
  if (endpoint === "tax/summary") {
    const res = await getTaxSummaryStats(identity);
    return NextResponse.json({ summary: res.ok ? res.data : {} });
  }
  if (endpoint === "tax/deadlines") {
    const res = await listUpcomingTaxDeadlines(identity);
    return NextResponse.json({ deadlines: res.ok ? res.data : [] });
  }

  // ── Legal Domain ───────────────────────────────────────────────────────────
  if (endpoint === "contracts") {
    const res = await listContracts(identity);
    return NextResponse.json({ contracts: res.ok ? res.data : [] });
  }
  if (endpoint === "clauses") {
    const res = await listClauses(identity);
    return NextResponse.json({ clauses: res.ok ? res.data : [] });
  }
  if (endpoint === "obligations") {
    const res = await listObligations(identity);
    return NextResponse.json({ obligations: res.ok ? res.data : [] });
  }
  if (endpoint === "meetings") {
    const res = await listBoardMeetings(identity);
    return NextResponse.json({ meetings: res.ok ? res.data : [] });
  }
  if (endpoint === "corporate-actions") {
    const res = await listCorporateActions(identity);
    return NextResponse.json({ corporate_actions: res.ok ? res.data : [] });
  }
  if (endpoint === "counterparties") {
    const res = await listCounterparties(identity);
    return NextResponse.json({ counterparties: res.ok ? res.data : [] });
  }
  // board-resolutions-svc GET /v1/resolutions -> { resolutions, total, limit, offset }.
  if (endpoint === "resolutions") {
    return listResponse("resolutions", await listBoardResolutions(identity));
  }

  // ── Finance Domain ─────────────────────────────────────────────────────────
  // Read by the Finance process timeline. Each is scoped to the session's legal
  // entity where the service supports it, and `status` is passed through for the
  // services that filter on it (the service rejects an unknown value with 400).
  if (endpoint === "journals") {
    return listResponse(
      "journals",
      await listJournals({
        identity,
        legalEntityId: identity.legalEntityId,
        status: status as Parameters<typeof listJournals>[0]["status"],
        limit: LIST_PAGE,
      }),
      LIST_PAGE,
    );
  }
  if (endpoint === "fiscal-periods") {
    return listResponse(
      "fiscal_periods",
      await listFiscalPeriods({ identity, legalEntityId: identity.legalEntityId }),
    );
  }
  if (endpoint === "ar-invoices") {
    return listResponse(
      "invoices",
      await listCustomerInvoices({ identity, legalEntityId: identity.legalEntityId, limit: LIST_PAGE }),
      LIST_PAGE,
    );
  }
  if (endpoint === "ap-invoices") {
    return listResponse(
      "invoices",
      await listVendorInvoices({
        identity,
        legalEntityId: identity.legalEntityId,
        status: status as Parameters<typeof listVendorInvoices>[0]["status"],
      }),
    );
  }
  if (endpoint === "bank-reconciliation/statement-lines") {
    // bank-reconciliation-svc has no legal-entity filter; it is tenant-scoped.
    return listResponse(
      "statement_lines",
      await listStatementLines({
        identity,
        status: status as Parameters<typeof listStatementLines>[0]["status"],
        limit: LIST_PAGE,
      }),
      LIST_PAGE,
    );
  }
  if (endpoint === "intercompany/entries") {
    // Both directions: an entity's intercompany position is the entries where it
    // is the source and where it is the target. Always filtered — the service
    // skips its authorization check when neither entity is given.
    const [asSource, asTarget] = await Promise.all([
      listIntercompanyEntries(identity, { sourceEntityId: identity.legalEntityId }),
      listIntercompanyEntries(identity, { targetEntityId: identity.legalEntityId }),
    ]);
    if (!asSource.ok) return listResponse("entries", asSource);
    if (!asTarget.ok) return listResponse("entries", asTarget);
    const byId = new Map(
      [...(asSource.data ?? []), ...(asTarget.data ?? [])].map((e) => [e.intercompany_entry_id, e]),
    );
    return listResponse("entries", { ok: true, data: [...byId.values()] });
  }

  // ── Commercial Ops Domain ──────────────────────────────────────────────────
  if (endpoint === "purchase-orders") {
    const res = await listPurchaseOrders(identity);
    return NextResponse.json({ purchase_orders: res.ok ? res.data : [] });
  }
  if (endpoint === "purchase-requests") {
    const tenantId = identity.tenantId ?? "11111111-1111-1111-1111-111111111111";
    const res = await listPurchaseRequests({ identity: { ...identity, tenantId } });
    return NextResponse.json({ purchase_requests: res.ok ? res.data : [] });
  }
  if (endpoint === "spend-controls/limits") {
    const res = await listSpendLimits(identity);
    return NextResponse.json({ spend_limits: res.ok ? res.data : [] });
  }
  if (endpoint === "vendor-checks") {
    const tenantId = identity.tenantId ?? "11111111-1111-1111-1111-111111111111";
    const res = await listVendorChecks({ identity: { ...identity, tenantId } });
    return NextResponse.json({ vendor_checks: res.ok ? res.data : [] });
  }

  // ── Compliance Domain ──────────────────────────────────────────────────────
  if (endpoint === "filing-tracker/requirements") {
    const res = await listFilingRequirements(identity);
    return NextResponse.json({ requirements: res.ok ? res.data : [] });
  }
  if (endpoint === "compliance-status") {
    const res = await listComplianceEvaluations(identity);
    return NextResponse.json({ evaluations: res.ok ? res.data : [] });
  }
  if (endpoint === "exception-escalation/exceptions") {
    const res = await listEscalatedExceptions(identity);
    return NextResponse.json({ exceptions: res.ok ? res.data : [] });
  }

  // ── Evidence Domain ────────────────────────────────────────────────────────
  if (endpoint === "evidence/requirements") {
    const tenantId = identity.tenantId ?? "11111111-1111-1111-1111-111111111111";
    const res = await listEvidenceRequirements({ tenantId }, { ...identity, tenantId });
    return NextResponse.json({ requirements: res.ok ? res.data : [] });
  }

  // ── Configuration / Service Inputs ─────────────────────────────────────────
  if (endpoint === "config/feature-flags") {
    const tenantId = identity.tenantId ?? "11111111-1111-1111-1111-111111111111";
    const res = await listFeatureFlags(tenantId);
    return NextResponse.json({ feature_flags: res.ok ? res.data : [] });
  }
  if (endpoint === "config/entries") {
    const tenantId = identity.tenantId ?? "11111111-1111-1111-1111-111111111111";
    const res = await listConfigEntries(tenantId);
    return NextResponse.json({ config_entries: res.ok ? res.data : [] });
  }

  // ── Delegations ────────────────────────────────────────────────────────────
  if (endpoint === "delegations") {
    const res = await listDelegations({ identity });
    return NextResponse.json({ delegations: res.ok ? res.data : [] });
  }

  // ── Secret Vault ───────────────────────────────────────────────────────────
  if (endpoint === "secrets/leases") {
    const tenantId = identity.tenantId ?? "11111111-1111-1111-1111-111111111111";
    const res = await listLeases(tenantId);
    return NextResponse.json({ leases: res.ok ? res.data : [] });
  }
  if (endpoint === "secrets/policies") {
    const tenantId = identity.tenantId ?? "11111111-1111-1111-1111-111111111111";
    const res = await listApplicableSecretPolicyVersions({
      secretClass: "DATABASE_CREDENTIAL",
      callerTenantId: tenantId,
    });
    return NextResponse.json({ policies: res.ok ? res.data : [] });
  }
  if (endpoint === "secrets/audit") {
    const tenantId = identity.tenantId ?? "11111111-1111-1111-1111-111111111111";
    const res = await listSecretAudit(tenantId);
    return NextResponse.json({ audit_events: res.ok ? res.data : [] });
  }

  // ── Security & Trust Domain ───────────────────────────────────────────────
  if (endpoint === "security/certificates") {
    const tenantId = identity.tenantId ?? "11111111-1111-1111-1111-111111111111";
    const res = await listMtlsCertificates(tenantId);
    return NextResponse.json({ certificates: res.ok ? res.data : [] });
  }
  if (endpoint === "security/keys") {
    const tenantId = identity.tenantId ?? "11111111-1111-1111-1111-111111111111";
    const res = await listKmsKeys(tenantId);
    return NextResponse.json({ keys: res.ok ? res.data : [] });
  }
  if (endpoint === "security/events") {
    const tenantId = identity.tenantId ?? "11111111-1111-1111-1111-111111111111";
    const res = await listSiemEvents(tenantId);
    return NextResponse.json({ events: res.ok ? res.data : [] });
  }
  // carta-svc is a zero-trust access-risk engine, not an equity/cap-table
  // service — this route returns risk assessments, not "equity grants".
  if (endpoint === "security/assessments") {
    const tenantId = identity.tenantId ?? "11111111-1111-1111-1111-111111111111";
    const res = await listCartaAssessments(tenantId);
    return NextResponse.json({ assessments: res.ok ? res.data : [] });
  }

  // ── AI Governance Domain ──────────────────────────────────────────────────
  // ILLUSTRATIVE, NOT LIVE. These three GETs answer hardcoded rows; none calls
  // ai-governance-svc. Each response says so in `illustrative`, and the panels
  // that read them show a notice. Against the service (zoiko-suite-backend):
  //   runs                 -> no list route exists (only GET /v1/ai-runs/{id})
  //   risk-classifications -> GET /v1/action-risk-classifications exists, but
  //                           its fields (risk_category, human_review_trigger,
  //                           requires_maker_checker) differ from these rows
  //   model-providers      -> GET /v1/model-providers exists, also a different
  //                           shape (provider_name, dpa_verified, data_region)
  // Wiring the two real lists means changing what the panel displays.
  if (endpoint === "ai-governance/runs") {
    return NextResponse.json({
      illustrative: true,
      illustrative_reason: "ai-governance-svc has no AI-run list endpoint; these runs are hardcoded examples.",
      runs: [
        {
          run_id: "run-ai-001",
          model_provider: "anthropic",
          model_name: "claude-3-7-sonnet",
          prompt_tokens: 1450,
          completion_tokens: 320,
          cost_estimate_usd: 0.0118,
          guardrail_status: "PASSED",
          purpose: "Contract compliance review — MSA renewal",
          created_at: new Date(Date.now() - 4 * 60 * 1000).toISOString(),
        },
        {
          run_id: "run-ai-002",
          model_provider: "openai",
          model_name: "gpt-4o",
          prompt_tokens: 3200,
          completion_tokens: 890,
          cost_estimate_usd: 0.0512,
          guardrail_status: "PASSED",
          purpose: "Automated VAT return reconciliation extract",
          created_at: new Date(Date.now() - 18 * 60 * 1000).toISOString(),
        },
        {
          run_id: "run-ai-003",
          model_provider: "anthropic",
          model_name: "claude-3-5-haiku",
          prompt_tokens: 820,
          completion_tokens: 110,
          cost_estimate_usd: 0.0016,
          guardrail_status: "FLAGGED",
          purpose: "Vendor due-diligence sanctions screening",
          created_at: new Date(Date.now() - 45 * 60 * 1000).toISOString(),
        },
      ],
    });
  }
  if (endpoint === "ai-governance/risk-classifications") {
    return NextResponse.json({
      illustrative: true,
      illustrative_reason: "Hardcoded examples; not read from ai-governance-svc.",
      classifications: [
        {
          action_type: "contract.draft_generate",
          risk_tier: "TIER_3_MEDIUM",
          requires_human_in_the_loop: true,
          approval_quorum: 1,
          description: "Automated drafting of commercial agreements from standard clause templates",
        },
        {
          action_type: "payment.batch_disburse",
          risk_tier: "TIER_1_CRITICAL",
          requires_human_in_the_loop: true,
          approval_quorum: 2,
          description: "Autonomous initiation or settlement of bank disbursements over £10,000",
        },
        {
          action_type: "tax.determination_evaluate",
          risk_tier: "TIER_4_LOW",
          requires_human_in_the_loop: false,
          approval_quorum: 0,
          description: "Real-time calculation of VAT/GST rates on sales line items",
        },
        {
          action_type: "sec.kms_key_rotate",
          risk_tier: "TIER_2_HIGH",
          requires_human_in_the_loop: true,
          approval_quorum: 1,
          description: "Initiating scheduled cryptographic key version rotation on HSM vaults",
        },
      ],
    });
  }
  if (endpoint === "ai-governance/model-providers") {
    return NextResponse.json({
      illustrative: true,
      illustrative_reason: "Hardcoded examples; not read from ai-governance-svc.",
      providers: [
        {
          provider: "anthropic",
          model: "claude-3-7-sonnet",
          is_verified: true,
          max_context_tokens: 200000,
          data_residency_region: "eu-west-1",
        },
        {
          provider: "openai",
          model: "gpt-4o",
          is_verified: true,
          max_context_tokens: 128000,
          data_residency_region: "eu-west-1",
        },
      ],
    });
  }

  // ── Intelligence & Reporting Domain ───────────────────────────────────────
  if (endpoint === "intelligence/anomalies") {
    const tenantId = identity.tenantId ?? "11111111-1111-1111-1111-111111111111";
    const res = await listAnomalies(tenantId);
    return NextResponse.json({ anomalies: res.ok ? res.data?.anomalies ?? [] : [] });
  }
  if (endpoint === "intelligence/forecasts") {
    const tenantId = identity.tenantId ?? "11111111-1111-1111-1111-111111111111";
    const res = await listForecasts(tenantId);
    return NextResponse.json({ forecasts: res.ok ? res.data?.forecasts ?? [] : [] });
  }
  if (endpoint === "intelligence/risk-scores") {
    const tenantId = identity.tenantId ?? "11111111-1111-1111-1111-111111111111";
    const res = await listRiskScores(tenantId);
    return NextResponse.json({ scores: res.ok ? res.data?.scores ?? [] : [] });
  }
  if (endpoint === "intelligence/reconciliations") {
    const tenantId = identity.tenantId ?? "11111111-1111-1111-1111-111111111111";
    const res = await listReconciliations(tenantId);
    return NextResponse.json({ reconciliations: res.ok ? res.data?.reconciliations ?? [] : [] });
  }
  if (endpoint === "intelligence/reports") {
    const tenantId = identity.tenantId ?? "11111111-1111-1111-1111-111111111111";
    const res = await listReports(tenantId);
    return NextResponse.json({ reports: res.ok ? res.data?.reports ?? [] : [] });
  }
  if (endpoint === "intelligence/recommendations") {
    const tenantId = identity.tenantId ?? "11111111-1111-1111-1111-111111111111";
    const res = await listRecommendations(tenantId);
    return NextResponse.json({ recommendations: res.ok ? res.data?.recommendations ?? [] : [] });
  }
  if (endpoint === "intelligence/migrations") {
    const tenantId = identity.tenantId ?? "11111111-1111-1111-1111-111111111111";
    const res = await listIntelligenceMigrationJobs(tenantId);
    return NextResponse.json({ jobs: res.ok ? res.data?.jobs ?? [] : [] });
  }

  // ── Integration & Extensibility Domain ────────────────────────────────────
  if (endpoint === "integration/connections") {
    const tenantId = identity.tenantId ?? "11111111-1111-1111-1111-111111111111";
    const res = await listBridgeConnections(tenantId);
    return NextResponse.json({ connections: res.ok ? res.data?.connections ?? [] : [] });
  }
  if (endpoint === "integration/banking") {
    const tenantId = identity.tenantId ?? "11111111-1111-1111-1111-111111111111";
    const res = await listBankConnections(tenantId);
    return NextResponse.json({ connections: res.ok ? res.data?.connections ?? [] : [] });
  }
  if (endpoint === "integration/hris") {
    const tenantId = identity.tenantId ?? "11111111-1111-1111-1111-111111111111";
    const res = await listHrisConnections(tenantId);
    return NextResponse.json({ connections: res.ok ? res.data?.connections ?? [] : [] });
  }
  if (endpoint === "integration/envelopes") {
    const tenantId = identity.tenantId ?? "11111111-1111-1111-1111-111111111111";
    const res = await listEsignatureEnvelopes(tenantId);
    return NextResponse.json({ envelopes: res.ok ? res.data?.envelopes ?? [] : [] });
  }
  if (endpoint === "integration/feeds") {
    const tenantId = identity.tenantId ?? "11111111-1111-1111-1111-111111111111";
    const res = await listExternalDataFeeds(tenantId);
    return NextResponse.json({ subscriptions: res.ok ? res.data?.subscriptions ?? [] : [] });
  }

  return NextResponse.json({ error: `Not found: ${endpoint}` }, { status: 404 });
}

function toJsonResponse<T>(res: ApiResult<T> | ApiWriteResult<T>) {
  if (res.ok) {
    const status = "status" in res && typeof res.status === "number" ? res.status : 200;
    return NextResponse.json(res.data, { status });
  }
  return NextResponse.json(
    { error: res.error.message, detail: res.error.body },
    { status: res.error.status ?? 500 },
  );
}

export async function POST(req: NextRequest, { params }: { params: Promise<{ path: string[] }> }) {
  const { path } = await params;
  const endpoint = path.join("/");
  const identity = await resolveIdentity(req);
  if (!identity) return UNAUTHENTICATED();
  const body = await req.json().catch(() => ({}));

  // ── Tax Domain ─────────────────────────────────────────────────────────────
  if (endpoint === "tax-rules") {
    const res = await createTaxRule(body, identity);
    return toJsonResponse(res);
  }
  if (endpoint === "tax-determinations") {
    const res = await evaluateTaxDetermination(body, identity);
    return toJsonResponse(res);
  }
  if (endpoint === "vat-returns") {
    const res = await createVATReturn(body, identity);
    return toJsonResponse(res);
  }
  if (endpoint === "corporate-tax-returns") {
    const res = await createCorporateTaxReturn(body, identity);
    return toJsonResponse(res);
  }
  if (endpoint === "withholding-tax") {
    const res = await createWithholdingObligation(body, identity);
    return toJsonResponse(res);
  }
  if (endpoint === "filing-preparation/drafts") {
    const res = await createFilingDraft(body, identity);
    return toJsonResponse(res);
  }
  if (endpoint === "tax-authority/interfaces") {
    const res = await registerTaxAuthorityInterface(body, identity);
    return toJsonResponse(res);
  }
  const taxAuthorityTestMatch = endpoint.match(/^tax-authority\/interfaces\/([^/]+)\/test$/);
  if (taxAuthorityTestMatch) {
    const res = await testTaxAuthorityConnection(taxAuthorityTestMatch[1], identity);
    return toJsonResponse(res);
  }
  const filingFinalizeMatch = endpoint.match(/^filing-preparation\/drafts\/([^/]+)\/finalize$/);
  if (filingFinalizeMatch) {
    const res = await finalizeFilingDraft(filingFinalizeMatch[1], body, identity);
    return toJsonResponse(res);
  }

  // ── Integration & Extensibility Domain ────────────────────────────────────
  const bankSyncMatch = endpoint.match(/^integration\/banking\/([^/]+)\/sync$/);
  if (bankSyncMatch) {
    const tenantId = identity.tenantId ?? "11111111-1111-1111-1111-111111111111";
    const res = await triggerBankSync(tenantId, bankSyncMatch[1]);
    return toJsonResponse(res);
  }
  const hrisSyncMatch = endpoint.match(/^integration\/hris\/([^/]+)\/sync$/);
  if (hrisSyncMatch) {
    const tenantId = identity.tenantId ?? "11111111-1111-1111-1111-111111111111";
    const res = await triggerHrisSync(tenantId, hrisSyncMatch[1]);
    return toJsonResponse(res);
  }

  // ── Legal Domain ───────────────────────────────────────────────────────────
  if (endpoint === "contracts") {
    const res = await draftContract({
      ...body,
      identity: {
        principalId: identity.principalId ?? "00000000-0000-0000-0000-000000000001",
        tenantId: identity.tenantId ?? "11111111-1111-1111-1111-111111111111",
        legalEntityId: identity.legalEntityId ?? "22222222-2222-2222-2222-222222222222",
      },
    });
    return toJsonResponse(res);
  }
  if (endpoint === "clauses") {
    const res = await createClause(body, identity);
    return toJsonResponse(res);
  }
  if (endpoint === "meetings") {
    const res = await createBoardMeeting({
      ...body,
      identity: {
        principalId: identity.principalId ?? "00000000-0000-0000-0000-000000000001",
        tenantId: identity.tenantId ?? "11111111-1111-1111-1111-111111111111",
        legalEntityId: identity.legalEntityId ?? "22222222-2222-2222-2222-222222222222",
      },
    });
    return toJsonResponse(res);
  }
  if (endpoint === "corporate-actions") {
    const res = await createCorporateAction(body, identity);
    return toJsonResponse(res);
  }

  // ── Commercial Ops Domain ──────────────────────────────────────────────────
  if (endpoint === "purchase-orders") {
    const res = await issuePurchaseOrder({
      ...body,
      identity: {
        principalId: identity.principalId ?? "00000000-0000-0000-0000-000000000001",
        tenantId: identity.tenantId ?? "11111111-1111-1111-1111-111111111111",
        legalEntityId: identity.legalEntityId ?? "22222222-2222-2222-2222-222222222222",
      },
      totalAmount: Number(body.totalAmount ?? body.total_amount ?? 0),
      currencyCode: String(body.currencyCode ?? body.currency_code ?? "GBP"),
    });
    return toJsonResponse(res);
  }
  if (endpoint === "spend-controls/policies") {
    const res = await createSpendPolicy({
      ...body,
      identity: {
        principalId: identity.principalId ?? "00000000-0000-0000-0000-000000000001",
        tenantId: identity.tenantId ?? "11111111-1111-1111-1111-111111111111",
        legalEntityId: identity.legalEntityId ?? "22222222-2222-2222-2222-222222222222",
      },
      category: String(body.category ?? "PROCUREMENT"),
      period: body.period ?? "MONTHLY",
      thresholdAmount: Number(body.thresholdAmount ?? body.threshold_amount ?? 0),
      currencyCode: String(body.currencyCode ?? body.currency_code ?? "GBP"),
    });
    return toJsonResponse(res);
  }

  // ── Compliance Domain ──────────────────────────────────────────────────────
  // Bodies use the backend's own snake_case field names; identity fields
  // (tenant, legal entity, created_by) always come from the session.
  if (endpoint === "filing-tracker/requirements") {
    const res = await createFilingRequirement({
      identity,
      jurisdictionId: String(body.jurisdiction_id ?? ""),
      filingAuthority: String(body.filing_authority ?? ""),
      filingType: String(body.filing_type ?? ""),
      periodKey: String(body.period_key ?? ""),
      dueDate: String(body.due_date ?? ""),
      ...(body.notes ? { notes: String(body.notes) } : {}),
    });
    return toJsonResponse(res);
  }
  if (endpoint === "exception-escalation/exceptions") {
    const res = await createEscalatedException({
      identity,
      jurisdictionId: String(body.jurisdiction_id ?? ""),
      exceptionType: String(body.exception_type ?? ""),
      severityLevel: body.severity_level,
      linkedObjectType: String(body.linked_object_type ?? ""),
      linkedObjectId: String(body.linked_object_id ?? ""),
      description: String(body.description ?? ""),
      ...(body.assigned_to_role ? { assignedToRole: String(body.assigned_to_role) } : {}),
    });
    return toJsonResponse(res);
  }
  if (endpoint === "compliance-status/evaluate") {
    const n = (v: unknown) => Number(v ?? 0);
    const res = await evaluateCompliance({
      identity,
      jurisdictionId: String(body.jurisdiction_id ?? ""),
      domainName: String(body.domain_name ?? ""),
      totalObligations: n(body.total_obligations),
      fulfilledObligations: n(body.fulfilled_obligations),
      pendingObligations: n(body.pending_obligations),
      overdueObligations: n(body.overdue_obligations),
      openExceptions: n(body.open_exceptions),
      effectiveFrom: String(body.effective_from ?? new Date().toISOString().slice(0, 10)),
      ...(body.notes ? { notes: String(body.notes) } : {}),
    });
    return toJsonResponse(res);
  }

  // ── Security & Trust Domain ───────────────────────────────────────────────
  const rotateMatch = endpoint.match(/^security\/keys\/([^/]+)\/rotate$/);
  if (rotateMatch) {
    const tenantId = identity.tenantId ?? "11111111-1111-1111-1111-111111111111";
    const res = await rotateKmsKey(tenantId, rotateMatch[1]);
    return toJsonResponse(res);
  }
  if (endpoint === "security/assessments/evaluate") {
    const tenantId = identity.tenantId ?? "11111111-1111-1111-1111-111111111111";
    const res = await evaluateCartaAccess(tenantId, body);
    return toJsonResponse(res);
  }

  // ── AI Governance Domain ──────────────────────────────────────────────────
  if (endpoint === "ai-governance/runs") {
    const res = await createAIRun(body, identity);
    return toJsonResponse(res);
  }
  if (endpoint === "ai-governance/risk-classifications") {
    const res = await setActionRiskClassification(body, identity);
    return toJsonResponse(res);
  }
  if (endpoint === "ai-governance/model-providers") {
    const res = await registerModelProvider(body, identity);
    return toJsonResponse(res);
  }

  return NextResponse.json({ error: `POST handler not implemented for ${endpoint}` }, { status: 404 });
}
