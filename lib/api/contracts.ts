// contract-lifecycle-svc (:8119, /contract-lifecycle-svc through the gateway) —
// the agreement register behind the Legal & Contracts domain.
//
// Lifecycle (LEG-05), as the service enforces it:
//
//   DRAFT ──submit-review──▶ REVIEW ──approve──▶ APPROVED
//     APPROVED ──send-for-signature──▶ (signature_status SENT)
//     APPROVED + SENT ──record-execution──▶ EFFECTIVE (signature_status COMPLETED)
//     EFFECTIVE ──amend / renew──▶ EFFECTIVE (new version)
//     APPROVED | EXECUTED | EFFECTIVE ──terminate──▶ TERMINATED
//
// Terms can be revised (PUT) only in DRAFT or REVIEW. Approval is a real gate:
// it needs a governance_decision_id that governance-decision-log-svc confirms
// was GRANTED for CONTRACT_APPROVE on this legal entity, and the principal who
// submitted the contract for review may not approve it (403).
//
// Every write is authorized against authorization-svc by the service itself,
// and every read and write is scoped by X-Tenant-Id: another tenant's contract
// reads as 404, and a request without a tenant is refused with 401.

import {
  apiGet,
  apiPost,
  apiPut,
  type ApiResult,
  type ApiWriteResult,
  type Identity,
} from "./client";

/**
 * Contract types the service enumerates. It does not reject an unknown value,
 * so this list constrains the console's own forms rather than describing a
 * backend guarantee.
 */
export const CONTRACT_TYPES = [
  "VENDOR",
  "EMPLOYMENT",
  "NDA",
  "MSA",
  "SLA",
  "PARTNERSHIP",
  "OTHER",
] as const;

export type ContractType = (typeof CONTRACT_TYPES)[number];

/**
 * Lifecycle states, exactly as domain.ContractStatus declares them.
 *
 * EXECUTED, EXPIRED and ARCHIVED are declared but no endpoint produces them
 * today (record-execution goes straight to EFFECTIVE). They stay in the union so
 * a row written by some future job still renders as a state.
 */
export type ContractStatus =
  | "DRAFT"
  | "REVIEW"
  | "APPROVED"
  | "EXECUTED"
  | "EFFECTIVE"
  | "TERMINATED"
  | "EXPIRED"
  | "ARCHIVED";

/** Signature progress, tracked separately from the lifecycle status. */
export type SignatureStatus =
  | "NOT_REQUESTED"
  | "SENT"
  | "PARTIALLY_SIGNED"
  | "COMPLETED"
  | "DECLINED"
  | "EXPIRED"
  | "PENDING_UNKNOWN"
  | "VOIDED";

/** Wire shape. Field names match the Go json tags exactly. */
export type Contract = {
  contract_id: string;
  tenant_id: string;
  legal_entity_id: string;
  contract_type: ContractType | string;
  title: string;
  description?: string;
  counterparty_id: string;
  counterparty_name: string;
  status: ContractStatus;
  signature_status: SignatureStatus;
  version: number;
  /** DATE column — "YYYY-MM-DD", not a timestamp. */
  effective_from: string;
  effective_to?: string | null;
  submitted_at?: string | null;
  submitted_by?: string | null;
  approved_at?: string | null;
  approved_by?: string | null;
  signature_sent_at?: string | null;
  executed_at?: string | null;
  signed_by?: string | null;
  /** The authenticated principal who recorded the execution (signed_by is the evidence). */
  execution_recorded_by?: string | null;
  effective_at?: string | null;
  amended_at?: string | null;
  amended_by?: string | null;
  renewed_at?: string | null;
  renewed_by?: string | null;
  terminated_at?: string | null;
  terminated_by?: string | null;
  termination_note?: string | null;
  currency: string;
  total_value: number;
  document_vault_id?: string | null;
  /** Governing-law code, e.g. "GB" or "US-DE". */
  jurisdiction?: string;
  /** clause-template-svc template the contract was drafted from. */
  template_id?: string;
  /** sha256 hex of the executed document; caller-supplied evidence, not re-verified. */
  document_hash?: string | null;
  auto_renew: boolean;
  renewal_notice_days?: number | null;
  governance_decision_id?: string | null;
  created_by: string;
  created_at: string;
  updated_at: string;
};

/** Immutable snapshot appended by the service on every material change. */
export type ContractVersion = {
  version_id: string;
  contract_id: string;
  tenant_id: string;
  version_number: number;
  status: ContractStatus;
  title: string;
  description?: string;
  effective_from: string;
  effective_to?: string | null;
  change_summary: string;
  created_by: string;
  created_at: string;
};

/** This service wraps collections in an envelope rather than returning a bare
 *  array, unlike purchase-order-svc. */
type ContractListEnvelope = { contracts: Contract[] | null; total: number };
type VersionListEnvelope = { versions: ContractVersion[] | null; total: number };

export type TenantIdentity = Identity & { tenantId: string };
/** Every write needs X-Legal-Entity-Id (the services reject it with 400 envelope_incomplete). */
export type WriteIdentity = Identity & { principalId: string; tenantId: string; legalEntityId: string };

export type ListContractsInput = {
  identity: TenantIdentity;
  /** Optional narrowing to one legal entity within the tenant. */
  legalEntityId?: string;
};

/** Page size used when reading every contract; the service caps pages at 200. */
const CONTRACT_PAGE_SIZE = 200;

export type ContractFilters = {
  status?: ContractStatus[];
  signatureStatus?: SignatureStatus[];
  contractType?: ContractType;
  /** Exact governing-law code, case-insensitive. */
  jurisdiction?: string;
  /** Matches title or counterparty name. */
  q?: string;
  /** Contracts (not final) whose effective_to falls within the next N days. */
  renewalWithinDays?: number;
  hasOpenDeviations?: boolean;
};

export type ListContractsPageInput = ListContractsInput &
  ContractFilters & { limit?: number; offset?: number };

export type ContractPage = { contracts: Contract[]; total: number; limit: number; offset: number };

type ContractPageEnvelope = {
  contracts: Contract[] | null;
  total: number;
  limit?: number;
  offset?: number;
};

/** One filtered page. `total` is the number matching the filters, not the page size. */
export async function listContractsPage(
  input: ListContractsPageInput,
): Promise<ApiResult<ContractPage>> {
  const result = await apiGet<ContractPageEnvelope>("contracts", "/v1/contracts", {
    query: {
      legal_entity_id: input.legalEntityId,
      status: input.status?.join(","),
      signature_status: input.signatureStatus?.join(","),
      contract_type: input.contractType,
      jurisdiction: input.jurisdiction,
      q: input.q,
      renewal_within_days: input.renewalWithinDays,
      has_open_deviations: input.hasOpenDeviations ? "true" : undefined,
      limit: input.limit,
      offset: input.offset,
    },
    identity: input.identity,
  });
  if (!result.ok) return result;

  const contracts = result.data?.contracts;
  if (contracts != null && !Array.isArray(contracts)) {
    return {
      ok: false,
      error: {
        kind: "malformed",
        message: "contract-lifecycle-svc returned a non-array contract list",
      },
    };
  }
  return {
    ok: true,
    data: {
      contracts: contracts ?? [],
      total: result.data?.total ?? contracts?.length ?? 0,
      limit: result.data?.limit ?? input.limit ?? 0,
      offset: result.data?.offset ?? input.offset ?? 0,
    },
  };
}

/** List every contract for the caller's tenant, newest first. The service pages
 *  its list, so this reads all pages; pass filters to narrow it. */
export async function listContracts(
  input: ListContractsInput & ContractFilters,
): Promise<ApiResult<Contract[]>> {
  const all: Contract[] = [];
  for (let offset = 0; ; offset += CONTRACT_PAGE_SIZE) {
    const page = await listContractsPage({ ...input, limit: CONTRACT_PAGE_SIZE, offset });
    if (!page.ok) return page;
    all.push(...page.data.contracts);
    if (page.data.contracts.length < CONTRACT_PAGE_SIZE || all.length >= page.data.total) break;
  }
  // The service orders by created_at DESC. Repeated here so the register's
  // ordering is a property of this module rather than an assumption about it.
  all.sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
  return { ok: true, data: all };
}

/** Aggregate behind the Legal & Contracts KPI tiles. */
export type ContractSummary = {
  total: number;
  by_status: Partial<Record<ContractStatus, number>>;
  by_signature_status: Partial<Record<SignatureStatus, number>>;
  awaiting_review: number;
  pending_signatures: number;
  renewals_due: number;
  renewal_window_days: number;
  with_open_deviations: number;
  /** Contracts past effective_to that nothing has marked EXPIRED yet. */
  expired_not_marked: number;
  as_of: string;
};

export async function getContractSummary(
  identity: TenantIdentity,
  options?: { legalEntityId?: string; renewalWindowDays?: number },
): Promise<ApiResult<ContractSummary>> {
  return apiGet<ContractSummary>("contracts", "/v1/contracts/summary", {
    query: {
      legal_entity_id: options?.legalEntityId,
      renewal_window_days: options?.renewalWindowDays,
    },
    identity,
  });
}

/** Fetch one contract. 404 both for an unknown id and for another tenant's. */
export async function getContract(
  contractId: string,
  identity: TenantIdentity,
): Promise<ApiResult<Contract>> {
  return apiGet<Contract>("contracts", `/v1/contracts/${encodeURIComponent(contractId)}`, {
    identity,
  });
}

/** Read a contract's immutable version history, oldest first. */
export async function listContractVersions(
  contractId: string,
  identity: TenantIdentity,
): Promise<ApiResult<ContractVersion[]>> {
  const result = await apiGet<VersionListEnvelope>(
    "contracts",
    `/v1/contracts/${encodeURIComponent(contractId)}/versions`,
    { identity },
  );

  if (!result.ok) return result;

  const versions = result.data?.versions;
  if (versions == null) return { ok: true, data: [] };

  if (!Array.isArray(versions)) {
    return {
      ok: false,
      error: {
        kind: "malformed",
        message: "contract-lifecycle-svc returned a non-array version list",
      },
    };
  }

  return { ok: true, data: versions };
}

export type DraftContractInput = {
  identity: Identity & { principalId: string; tenantId: string; legalEntityId: string };
  contractType: ContractType;
  title: string;
  description?: string;
  counterpartyId: string;
  counterpartyName?: string;
  /** "YYYY-MM-DD". Required by the service. */
  effectiveFrom: string;
  effectiveTo?: string;
  currency: string;
  totalValue: number;
  jurisdiction?: string;
  templateId?: string;
  autoRenew?: boolean;
  /** 0-730. */
  renewalNoticeDays?: number;
};

/** Create a contract in DRAFT at version 1, signature NOT_REQUESTED. */
export async function draftContract(
  input: DraftContractInput,
): Promise<ApiWriteResult<Contract>> {
  return apiPost<Contract>(
    "contracts",
    "/v1/contracts",
    {
      legal_entity_id: input.identity.legalEntityId,
      contract_type: input.contractType,
      title: input.title,
      description: input.description ?? "",
      counterparty_id: input.counterpartyId,
      counterparty_name: input.counterpartyName ?? "",
      effective_from: input.effectiveFrom,
      ...(input.effectiveTo ? { effective_to: input.effectiveTo } : {}),
      currency: input.currency,
      total_value: input.totalValue,
      ...(input.jurisdiction ? { jurisdiction: input.jurisdiction } : {}),
      ...(input.templateId ? { template_id: input.templateId } : {}),
      ...(input.autoRenew ? { auto_renew: true } : {}),
      ...(input.renewalNoticeDays !== undefined ? { renewal_notice_days: input.renewalNoticeDays } : {}),
      created_by: input.identity.principalId,
    },
    { identity: input.identity },
  );
}

export type ReviseContractInput = {
  contractId: string;
  identity: WriteIdentity;
  title?: string;
  counterpartyName?: string;
  effectiveTo?: string;
  currency?: string;
  totalValue?: number;
  jurisdiction?: string;
  templateId?: string;
  autoRenew?: boolean;
  renewalNoticeDays?: number;
  /** Stored on the appended version row — the audit record for the change. */
  changeSummary: string;
};

/**
 * Restate a DRAFT or REVIEW contract's terms (409 from APPROVED onward).
 *
 * The service merges field-by-field and treats a zero value as "not supplied",
 * so untouched fields are omitted rather than sent blank.
 */
export async function reviseContract(
  input: ReviseContractInput,
): Promise<ApiWriteResult<Contract>> {
  return apiPut<Contract>(
    "contracts",
    `/v1/contracts/${encodeURIComponent(input.contractId)}`,
    {
      ...(input.title ? { title: input.title } : {}),
      ...(input.counterpartyName ? { counterparty_name: input.counterpartyName } : {}),
      ...(input.effectiveTo ? { effective_to: input.effectiveTo } : {}),
      ...(input.currency ? { currency: input.currency } : {}),
      ...(input.totalValue !== undefined ? { total_value: input.totalValue } : {}),
      ...(input.jurisdiction ? { jurisdiction: input.jurisdiction } : {}),
      ...(input.templateId ? { template_id: input.templateId } : {}),
      ...(input.autoRenew !== undefined ? { auto_renew: input.autoRenew } : {}),
      ...(input.renewalNoticeDays !== undefined ? { renewal_notice_days: input.renewalNoticeDays } : {}),
      change_summary: input.changeSummary,
      updated_by: input.identity.principalId,
    },
    { identity: input.identity },
  );
}

/** DRAFT → REVIEW. The submitter is recorded and later barred from approving. */
export async function submitContractForReview(
  contractId: string,
  identity: WriteIdentity,
): Promise<ApiWriteResult<Contract>> {
  return apiPost<Contract>(
    "contracts",
    `/v1/contracts/${encodeURIComponent(contractId)}/submit-review`,
    { submitted_by: identity.principalId },
    { identity },
  );
}

export type ApproveContractInput = {
  contractId: string;
  identity: WriteIdentity;
  /** The governance-decision-log-svc decision that authorizes this approval. */
  governanceDecisionId: string;
};

/**
 * REVIEW → APPROVED.
 *
 * 400 without a governance decision id, 400 if the decision is unknown to this
 * tenant, 403 if it was not GRANTED or if the caller submitted the contract.
 */
export async function approveContract(
  input: ApproveContractInput,
): Promise<ApiWriteResult<Contract>> {
  return apiPost<Contract>(
    "contracts",
    `/v1/contracts/${encodeURIComponent(input.contractId)}/approve`,
    {
      approved_by: input.identity.principalId,
      governance_decision_id: input.governanceDecisionId,
    },
    { identity: input.identity },
  );
}

/** APPROVED (signature NOT_REQUESTED) → signature SENT. Status stays APPROVED. */
export async function sendContractForSignature(
  contractId: string,
  identity: WriteIdentity,
): Promise<ApiWriteResult<Contract>> {
  return apiPost<Contract>(
    "contracts",
    `/v1/contracts/${encodeURIComponent(contractId)}/send-for-signature`,
    { sent_by: identity.principalId },
    { identity },
  );
}

export type RecordExecutionInput = {
  contractId: string;
  identity: WriteIdentity;
  /** Signing evidence: the name on the instrument. Required by the service. */
  signedBy: string;
  /**
   * The platform principal signing for this entity. Required: the execution gate
   * checks they hold CONTRACT_SIGN and are within their authority limit for the
   * contract value, and refuses without them (400 signatory_required).
   */
  signatoryPrincipalId: string;
  documentVaultId?: string;
  /** sha256 of the executed document (64 hex, optional "sha256:" prefix). Needs documentVaultId. */
  documentHash?: string;
};

/**
 * APPROVED + signature SENT → EFFECTIVE, signature COMPLETED.
 *
 * 409 if the signature request was never sent. Then the execution gate judges
 * every other condition: 422 `execution_blocked` when a check is refused (an open
 * deviation, a signatory over their limit), 503 `execution_gate_unavailable` when
 * a check could not be made. Read getExecutionReadiness() first to see which.
 * Execution is still caller-asserted as to the signature itself: no e-signature
 * adapter feeds this service yet, so the evidence named here is what the record
 * will say.
 */
export async function recordContractExecution(
  input: RecordExecutionInput,
): Promise<ApiWriteResult<Contract>> {
  return apiPost<Contract>(
    "contracts",
    `/v1/contracts/${encodeURIComponent(input.contractId)}/record-execution`,
    {
      signed_by: input.signedBy,
      signatory_principal_id: input.signatoryPrincipalId,
      ...(input.documentVaultId ? { document_vault_id: input.documentVaultId } : {}),
      ...(input.documentHash ? { document_hash: input.documentHash } : {}),
    },
    { identity: input.identity },
  );
}

// ─── Execution gate and deviations ───────────────────────────────────────────

export type CheckStatus = "PASS" | "BLOCKED" | "UNAVAILABLE" | "NOT_EVALUATED";

/** The gate's check codes, as contract-lifecycle-svc names them (domain/gate.go). */
export type ExecutionCheckCode =
  | "contract_approved"
  | "signature_sent"
  | "deviations_cleared"
  | "signatory_authority"
  | "signature_completed";

export type ExecutionCheck = {
  code: ExecutionCheckCode;
  status: CheckStatus;
  detail?: string;
  /**
   * Reported but never blocks execution. `signature_completed` is advisory until
   * the service is configured to require a completed e-signature envelope (there
   * is no e-signature provider yet, so none can complete).
   */
  advisory?: boolean;
};

export type ExecutionReadiness = {
  contract_id: string;
  signatory_principal_id?: string;
  /** True when every non-advisory check is PASS. */
  ready: boolean;
  checks: ExecutionCheck[];
};

/**
 * Every execution-gate check for one contract, without changing anything. Pass
 * the intended signatory to have their signing authority checked; without one
 * that check reads NOT_EVALUATED and the contract is not ready.
 *
 * Asking about a signatory makes authorization-svc record a decision about them.
 */
export async function getExecutionReadiness(
  contractId: string,
  identity: WriteIdentity,
  signatoryPrincipalId?: string,
  /** sha256 of the executed document; must match the sealed completion evidence. */
  documentHash?: string,
): Promise<ApiResult<ExecutionReadiness>> {
  return apiGet<ExecutionReadiness>(
    "contracts",
    `/v1/contracts/${encodeURIComponent(contractId)}/execution-readiness`,
    {
      identity,
      query: { signatory_principal_id: signatoryPrincipalId, document_hash: documentHash },
    },
  );
}

export type DeviationStatus = "OPEN" | "CLEARED" | "REJECTED" | "WITHDRAWN";
export type DeviationRisk = "LOW" | "MEDIUM" | "HIGH" | "CRITICAL";

/** A departure from standard clause language raised against one contract. */
export type ContractDeviation = {
  deviation_id: string;
  contract_id: string;
  tenant_id: string;
  legal_entity_id: string;
  clause_id?: string;
  deviation_rule_id?: string;
  description: string;
  risk_level: DeviationRisk;
  status: DeviationStatus;
  raised_by: string;
  raised_at: string;
  decided_by?: string;
  decided_at?: string;
  decision_note?: string;
};

/** OPEN and REJECTED deviations block execution; CLEARED and WITHDRAWN do not. */
export function deviationBlocksExecution(status: DeviationStatus): boolean {
  return status !== "CLEARED" && status !== "WITHDRAWN";
}

export async function listContractDeviations(
  contractId: string,
  identity: WriteIdentity,
): Promise<ApiResult<ContractDeviation[]>> {
  const res = await apiGet<{ deviations: ContractDeviation[] | null }>(
    "contracts",
    `/v1/contracts/${encodeURIComponent(contractId)}/deviations`,
    { identity },
  );
  if (!res.ok) return res;
  return { ok: true, data: res.data.deviations ?? [] };
}

export type RaiseDeviationInput = {
  contractId: string;
  identity: WriteIdentity;
  description: string;
  /** Defaults to MEDIUM at the service. */
  riskLevel?: DeviationRisk;
  /** Opaque references into clause-template-svc; the service does not validate them. */
  clauseId?: string;
  deviationRuleId?: string;
};

/** Raise a deviation. Only against a DRAFT, REVIEW or APPROVED contract (409 otherwise). */
export async function raiseContractDeviation(
  input: RaiseDeviationInput,
): Promise<ApiWriteResult<ContractDeviation>> {
  return apiPost<ContractDeviation>(
    "contracts",
    `/v1/contracts/${encodeURIComponent(input.contractId)}/deviations`,
    {
      description: input.description,
      ...(input.riskLevel ? { risk_level: input.riskLevel } : {}),
      ...(input.clauseId ? { clause_id: input.clauseId } : {}),
      ...(input.deviationRuleId ? { deviation_rule_id: input.deviationRuleId } : {}),
      raised_by: input.identity.principalId,
    },
    { identity: input.identity },
  );
}

/**
 * clear / reject need CONTRACT_DEVIATION_CLEAR and a principal other than the one
 * who raised it (403). withdraw is the raiser's own act, from OPEN or REJECTED.
 */
export type DeviationDecision = "clear" | "reject" | "withdraw";

export async function decideContractDeviation(input: {
  contractId: string;
  deviationId: string;
  decision: DeviationDecision;
  identity: WriteIdentity;
  note?: string;
}): Promise<ApiWriteResult<ContractDeviation>> {
  return apiPost<ContractDeviation>(
    "contracts",
    `/v1/contracts/${encodeURIComponent(input.contractId)}/deviations/${encodeURIComponent(input.deviationId)}/${input.decision}`,
    { ...(input.note ? { note: input.note } : {}), decided_by: input.identity.principalId },
    { identity: input.identity },
  );
}

export type AmendContractInput = {
  contractId: string;
  identity: WriteIdentity;
  title?: string;
  counterpartyName?: string;
  totalValue?: number;
  changeSummary: string;
};

/** Amend an EFFECTIVE contract's terms; appends a version. */
export async function amendContract(
  input: AmendContractInput,
): Promise<ApiWriteResult<Contract>> {
  return apiPost<Contract>(
    "contracts",
    `/v1/contracts/${encodeURIComponent(input.contractId)}/amend`,
    {
      amended_by: input.identity.principalId,
      ...(input.title ? { title: input.title } : {}),
      ...(input.counterpartyName ? { counterparty_name: input.counterpartyName } : {}),
      ...(input.totalValue !== undefined ? { total_value: input.totalValue } : {}),
      change_summary: input.changeSummary,
    },
    { identity: input.identity },
  );
}

export type RenewContractInput = {
  contractId: string;
  identity: WriteIdentity;
  /** "YYYY-MM-DD". Required by the service. */
  newEffectiveTo: string;
  changeSummary: string;
};

/** Extend an EFFECTIVE contract's term; appends a version. */
export async function renewContract(
  input: RenewContractInput,
): Promise<ApiWriteResult<Contract>> {
  return apiPost<Contract>(
    "contracts",
    `/v1/contracts/${encodeURIComponent(input.contractId)}/renew`,
    {
      renewed_by: input.identity.principalId,
      new_effective_to: input.newEffectiveTo,
      change_summary: input.changeSummary,
    },
    { identity: input.identity },
  );
}

export type TerminateContractInput = {
  contractId: string;
  identity: WriteIdentity;
  terminationNote: string;
};

/**
 * Terminate an APPROVED or EFFECTIVE contract. Terminal.
 *
 * 409 for a DRAFT or REVIEW contract (withdrawing a draft is not termination)
 * and for one that is already final.
 */
export async function terminateContract(
  input: TerminateContractInput,
): Promise<ApiWriteResult<Contract>> {
  return apiPost<Contract>(
    "contracts",
    `/v1/contracts/${encodeURIComponent(input.contractId)}/terminate`,
    {
      terminated_by: input.identity.principalId,
      termination_note: input.terminationNote,
    },
    { identity: input.identity },
  );
}

export type ContractStats = {
  /** EFFECTIVE — in force. */
  active: number;
  /** REVIEW — waiting on an approver. */
  awaitingApproval: number;
  /** APPROVED — approved, not yet executed. */
  awaitingSignature: number;
  draft: number;
  terminated: number;
  /** Contracted value of EFFECTIVE agreements, by currency. Never summed across
   *  currencies — this service holds no FX rate. */
  activeValueByCurrency: Record<string, number>;
};

/** Roll up a list the caller already has. Pure — no second round trip. */
export function summarise(contracts: Contract[]): ContractStats {
  const activeValueByCurrency: Record<string, number> = {};
  let active = 0;
  let awaitingApproval = 0;
  let awaitingSignature = 0;
  let draft = 0;
  let terminated = 0;

  for (const contract of contracts) {
    switch (contract.status) {
      case "EFFECTIVE":
        active += 1;
        activeValueByCurrency[contract.currency] =
          (activeValueByCurrency[contract.currency] ?? 0) + contract.total_value;
        break;
      case "REVIEW":
        awaitingApproval += 1;
        break;
      case "APPROVED":
        awaitingSignature += 1;
        break;
      case "DRAFT":
        draft += 1;
        break;
      case "TERMINATED":
        terminated += 1;
        break;
      default:
        break;
    }
  }

  return { active, awaitingApproval, awaitingSignature, draft, terminated, activeValueByCurrency };
}

export type ContractTransitions = {
  revise: boolean;
  submit: boolean;
  approve: boolean;
  sendForSignature: boolean;
  recordExecution: boolean;
  amend: boolean;
  renew: boolean;
  terminate: boolean;
};

/** Steps the service's own guards allow from this contract's current state.
 *  Drives which row actions render, so the UI does not offer a 409. */
export function allowedTransitions(
  contract: Pick<Contract, "status" | "signature_status">,
): ContractTransitions {
  const { status } = contract;
  const signature = contract.signature_status ?? "NOT_REQUESTED";
  return {
    revise: status === "DRAFT" || status === "REVIEW",
    submit: status === "DRAFT",
    approve: status === "REVIEW",
    sendForSignature: status === "APPROVED" && signature === "NOT_REQUESTED",
    recordExecution:
      status === "APPROVED" && (signature === "SENT" || signature === "PARTIALLY_SIGNED"),
    amend: status === "EFFECTIVE",
    renew: status === "EFFECTIVE",
    terminate: status === "APPROVED" || status === "EXECUTED" || status === "EFFECTIVE",
  };
}

/**
 * Turn a backend failure into something a legal user can act on.
 *
 * Matches the service's own error strings (domain.Err* and the handler's
 * writeError texts) and the client's transport messages.
 */
export function explainContractError(message: string): string {
  const text = message.toLowerCase();

  if (text.includes("is unreachable at") || text.includes("did not respond within")) {
    return "contract-lifecycle-svc could not be reached, so nothing was written. Try again once it is running.";
  }
  if (text.includes("contract not found")) {
    return "That contract no longer exists, or it belongs to another tenant — both read as not found.";
  }
  if (text.includes("principal may not approve a contract they submitted")) {
    return "You submitted this contract for review, so you cannot approve it. Another approver has to.";
  }
  if (text.includes("governance_decision_id is required")) {
    return "Approval needs the ID of the governance decision that authorizes it.";
  }
  if (text.includes("governance_decision_id not found")) {
    return "That governance decision ID is not on record for your organisation. Check the ID in the governance decision log.";
  }
  if (text.includes("governance decision was not granted")) {
    return "That governance decision was not GRANTED for approving contracts on this legal entity, so the approval was refused.";
  }
  if (text.includes("governance decision log unavailable")) {
    return "The governance decision log could not be reached, so the approval was refused rather than allowed unchecked. Try again shortly.";
  }
  if (text.includes("jurisdiction must be")) {
    return "Jurisdiction must be a short code such as GB or US-DE (letters, digits, '-' or '_').";
  }
  if (text.includes("renewal_notice_days must be")) {
    return "Renewal notice must be between 0 and 730 days.";
  }
  if (text.includes("document_hash requires document_vault_id")) {
    return "A document hash can only be recorded together with the document's vault ID.";
  }
  if (text.includes("document_hash must be")) {
    return "The document hash must be a sha256 digest: 64 hexadecimal characters.";
  }
  if (text.includes("signature has not been sent")) {
    return "Execution can only be recorded after the contract has been sent for signature.";
  }
  if (text.includes("already terminated")) {
    return "This contract is already TERMINATED. Termination is terminal and cannot be repeated or undone.";
  }
  if (text.includes("only draft or review contracts can be updated")) {
    return "Terms can only be revised while a contract is DRAFT or REVIEW. Once APPROVED, use an amendment after it takes effect.";
  }
  if (text.includes("envelope_incomplete")) {
    return "The request was missing context the service requires on every change. This is a console fault, not something you entered.";
  }
  if (text.includes("not in the required status")) {
    return "That step is not available from the contract's current status — it moved since this page loaded, or the step comes later in the lifecycle. Reload to see where it is now.";
  }
  if (text.includes("not authorized to perform this action")) {
    return "Your account is not authorized to perform this step on this legal entity.";
  }
  if (text.includes("authorization service unavailable")) {
    return "Your permission could not be checked, so the change was refused rather than allowed through unchecked. Try again shortly.";
  }
  if (
    text.includes("tenant scope missing") ||
    text.includes("missing_tenant_scope") ||
    text.includes("x-principal-id header is required")
  ) {
    return "Your session was not recognised by contract-lifecycle-svc — sign in again.";
  }
  if (text.includes("signed_by is required")) {
    return "Name the signatory to record execution.";
  }
  if (text.includes("signatory_principal_id is required") || text.includes("signatory_required")) {
    return "Choose the principal signing for this entity. Execution is refused without a signatory whose authority can be checked.";
  }
  if (text.includes("one or more gate checks did not pass") || text.includes("execution_blocked")) {
    return "Execution is blocked. Open the readiness checks to see which condition is not met: an open deviation, or a signatory outside their signing authority.";
  }
  if (text.includes("execution gate could not be evaluated") || text.includes("execution_gate_unavailable")) {
    return "The execution gate could not confirm the signatory's authority, so execution was refused rather than allowed unchecked. Try again shortly.";
  }
  if (text.includes("has deviations that are not cleared")) {
    return "This contract has deviations that are still open or rejected. Clear them, or have their raiser withdraw them, before execution.";
  }
  if (text.includes("may not clear or reject a deviation they raised")) {
    return "You raised this deviation, so you cannot clear or reject it. Someone else has to decide it.";
  }
  if (text.includes("only the principal who raised a deviation may withdraw it")) {
    return "Only the person who raised a deviation can withdraw it.";
  }
  if (text.includes("deviation is not in a status this decision can act on")) {
    return "That deviation has already been decided, or is not in a state this decision applies to. Reload to see where it is now.";
  }
  if (text.includes("deviations can only be raised against")) {
    return "Deviations can only be raised before a contract is executed.";
  }
  if (text.includes("deviation not found")) {
    return "That deviation no longer exists.";
  }
  if (text.includes("new_effective_to")) {
    return "A renewal needs the new end date.";
  }
  if (text.includes("terminated_by is required")) {
    return "No caller identity reached the service, so termination could not be attributed. Sign in again.";
  }
  if (text.includes("title, counterparty_id, and effective_from are required")) {
    return "Title, counterparty ID, and an effective-from date are all required to draft a contract.";
  }
  if (text.includes("invalid request body")) {
    return "contract-lifecycle-svc could not parse the request. This is a console bug, not a data problem.";
  }
  if (text.includes("failed to")) {
    return "contract-lifecycle-svc failed while serving this request. Nothing was written.";
  }

  return message;
}
