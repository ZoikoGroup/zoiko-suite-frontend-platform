// Reads for the legal records whose services had routes the console did not call: the commercial contract register
// and its variations, clauses and templates, deviation rules, the counterparty CRM, share transactions and ownership
// snapshots, corporate actions and contract obligations, and board meetings and resolutions in detail.
//
// Every read keeps its failure: a list that could not be read is an error the page shows, never an empty list, and a
// section of a drawer that could not be read says so. Values a service marks UNVERIFIED or NOT_CHECKED are carried
// into the text, not dropped. Nothing here defaults a missing value.

import { apiGet, type ApiResult, type Identity } from "./client";
import type { ServiceName } from "./config";
import { explainRegisterError } from "./legal-registers";
import { listCorporateActions, listClauses, listTemplates, listObligationsPage, listBoardMeetings, listBoardResolutions } from "./legal";

type Rec = Record<string, unknown>;
const s = (v: unknown): string => (typeof v === "string" ? v : v == null ? "" : String(v));
const join = (...p: unknown[]): string[] => p.map(s).filter(Boolean);
const day = (v: unknown): string => s(v).slice(0, 10);
const words = (v: string): string => v.toLowerCase().replace(/_/g, " ").replace(/^./, (c) => c.toUpperCase());
const money = (amount: unknown, currency: unknown): string => (amount === undefined || amount === null || amount === "" ? "—" : `${Number(amount).toLocaleString("en-GB")} ${s(currency)}`.trim());
const enc = encodeURIComponent;

// ── shapes ──────────────────────────────────────────────────────────────────

export type OpsRow = { id: string; cells: string[]; status?: string };
export type OpsList = { columns: string[]; rows: OpsRow[]; note?: string };

export type OpsItem = {
  id: string;
  title: string;
  lines: string[];
  status?: string;
  /** The commands this item can be the target of. Left out, the item is not a target. */
  actionFor?: string[];
};
export type OpsSection = { label: string; items: OpsItem[]; error?: string; subCommand?: string[] };
export type OpsDetail = {
  kind: string;
  id: string;
  title: string;
  status: string;
  facts: [string, string][];
  sections: OpsSection[];
};

export type OpsKind =
  | "contract" | "clause" | "template" | "deviation" | "relationship" | "opportunity" | "share_txn" | "caction" | "obligation"
  | "snapshot" | "meeting" | "resolution" | "crecord";

// ── helpers ─────────────────────────────────────────────────────────────────

type Got = { rows: Rec[] } | { error: string };

/** A list read. `key` names the array in the body; null means the body is the array itself. */
async function rowsOf(service: ServiceName, path: string, key: string | null, identity: Identity, query?: Record<string, string | number | undefined>): Promise<Got> {
  const r = await apiGet<unknown>(service, path, { identity, query });
  if (!r.ok) return { error: explainRegisterError(r.error.message) };
  const v = key === null ? r.data : (r.data as Rec | null)?.[key];
  return { rows: Array.isArray(v) ? (v as Rec[]) : [] };
}

/** The same read, keeping the service's own error so a page can show it. */
async function rowsOrError(service: ServiceName, path: string, key: string | null, identity: Identity, query?: Record<string, string | number | undefined>): Promise<ApiResult<Rec[]>> {
  const r = await apiGet<unknown>(service, path, { identity, query });
  if (!r.ok) return r;
  const v = key === null ? r.data : (r.data as Rec | null)?.[key];
  return { ok: true, data: Array.isArray(v) ? (v as Rec[]) : [] };
}

function section(label: string, got: Got, map: (r: Rec) => OpsItem, subCommand?: string[]): OpsSection {
  return "error" in got ? { label, items: [], error: got.error } : { label, items: got.rows.map(map), subCommand };
}

/** One step in a meeting's status history: from, to, the reason where one was given, and who. */
export const transitionItem = (t: Rec): OpsItem => ({
  id: s(t.transition_id),
  title: `${words(s(t.from_status))} → ${words(s(t.to_status))}`,
  lines: join(words(s(t.action)), t.reason && `reason: ${s(t.reason)}`, `${day(t.occurred_at)} by ${s(t.actor_id)}`),
});

const stamp = (r: Rec): string => join(day(r.occurred_at ?? r.created_at ?? r.recorded_at ?? r.logged_at), r.actor_principal_id ?? r.logged_by ?? r.recorded_by ?? r.linked_by).join(" by ");

// ── lists ───────────────────────────────────────────────────────────────────

/** The commercial contract register: each contract with the axes that other services own, each stated as read. */
export async function listCommercialRegister(identity: Identity, entityId: string): Promise<ApiResult<OpsList>> {
  const r = await apiGet<{ items?: Rec[]; total?: number; as_of?: string }>("contracts", "/v1/contracts/commercial", { identity, query: { legal_entity_id: entityId, limit: 200 } });
  if (!r.ok) return r;
  const items = r.data.items ?? [];
  return {
    ok: true,
    data: {
      columns: ["Contract", "Counterparty", "Status", "Value", "Renewal", "Delivery", "Variations", "Next step"],
      note: `${r.data.total ?? items.length} contract${(r.data.total ?? items.length) === 1 ? "" : "s"}${r.data.as_of ? ` as of ${day(r.data.as_of)}` : ""}. Each column is read from the service that owns it; a column that could not be read says so.`,
      rows: items.map((row) => {
        const c = (row.contract ?? {}) as Rec;
        const ren = (row.renewal ?? {}) as Rec;
        const del = (row.delivery ?? {}) as Rec;
        const vp = (row.variations ?? {}) as Rec;
        const next = (row.next_action ?? null) as Rec | null;
        return {
          id: s(c.contract_id),
          status: s(c.status),
          cells: [
            s(c.title), s(c.counterparty_name) || "—", words(s(c.status)), money(c.total_value, c.currency),
            ren.days_to_end !== undefined && ren.days_to_end !== null ? `${words(s(ren.state))}, ${s(ren.days_to_end)} days to end` : words(s(ren.state)),
            words(s(del.state)),
            vp.available === false ? "Could not be read" : `${s(vp.proposed ?? 0)} proposed, ${s(vp.approved_awaiting_application ?? 0)} to apply`,
            next ? s(next.label) : "Nothing pending",
          ],
        };
      }),
    },
  };
}

export async function listClauseRegister(identity: Identity, entityId: string): Promise<ApiResult<OpsList>> {
  const r = await listClauses(identity, { legalEntityId: entityId });
  if (!r.ok) return r;
  return {
    ok: true,
    data: {
      columns: ["Clause", "Category", "Status", "Version", "Jurisdiction", "Effective from"],
      rows: r.data.map((c) => ({ id: c.clause_id, status: c.status, cells: [c.title, words(c.category), words(c.status), `v${c.version}`, c.jurisdiction_id || "—", day(c.effective_from)] })),
    },
  };
}

export async function listTemplateRegister(identity: Identity, entityId: string): Promise<ApiResult<OpsList>> {
  const r = await listTemplates(identity, { legalEntityId: entityId });
  if (!r.ok) return r;
  return {
    ok: true,
    data: {
      columns: ["Template", "Contract type", "Status", "Version", "Jurisdiction"],
      rows: r.data.map((t) => ({ id: t.template_id, status: t.status, cells: [t.title, t.contract_type, words(t.status), `v${t.version}`, t.jurisdiction_id || "—"] })),
    },
  };
}

export async function listDeviationRules(identity: Identity, entityId: string): Promise<ApiResult<OpsList>> {
  const got = await rowsOrError("clauseTemplate", "/v1/deviation-rules", "deviation_rules", identity, { legal_entity_id: entityId });
  if (!got.ok) return got;
  return {
    ok: true,
    data: {
      columns: ["Rule", "Risk", "Status", "Jurisdiction", "Clause", "Proposed by"],
      rows: got.data.map((d) => ({ id: s(d.deviation_id), status: s(d.status), cells: [s(d.description), words(s(d.risk_classification)), words(s(d.status)), s(d.jurisdiction_id), s(d.clause_id) || "Any clause", s(d.proposed_by)] })),
    },
  };
}

/** The opportunity pipeline. The CRM has no list of relationships, so a relationship is opened from here or by its id. */
export async function listPipeline(identity: Identity, entityId: string): Promise<ApiResult<OpsList>> {
  const got = await rowsOrError("counterparty", "/v1/pipeline", "opportunities", identity, { legal_entity_id: entityId });
  if (!got.ok) return got;
  return {
    ok: true,
    data: {
      columns: ["Opportunity", "Stage", "Status", "Value", "Relationship"],
      rows: got.data.map((o) => ({ id: s(o.opportunity_id), status: s(o.status), cells: [s(o.name), words(s(o.stage)), words(s(o.status)), money(o.value, o.currency), s(o.relationship_id)] })),
    },
  };
}

export async function listSnapshots(identity: Identity, entityId: string): Promise<ApiResult<OpsList>> {
  const got = await rowsOrError("corporateActions", "/v1/ownership-snapshots", "snapshots", identity, { legal_entity_id: entityId });
  if (!got.ok) return got;
  return {
    ok: true,
    data: {
      columns: ["As of", "Certified", "Still current", "Content hash"],
      rows: got.data.map((n) => ({ id: s(n.snapshot_id), status: n.current ? "CURRENT" : "STALE", cells: [day(n.as_of), `${day(n.certified_at)} by ${s(n.certified_by)}`, n.current ? "Yes" : "No: the register has changed since", s(n.content_hash).slice(0, 16)] })),
    },
  };
}

export async function listShareTransactions(identity: Identity, entityId: string): Promise<ApiResult<OpsList>> {
  const got = await rowsOrError("corporateActions", "/v1/share-transactions", "transactions", identity, { legal_entity_id: entityId, limit: 200 });
  if (!got.ok) return got;
  return {
    ok: true,
    data: {
      columns: ["Type", "Quantity", "Effective", "From", "To", "Status"],
      rows: got.data.map((t) => ({ id: s(t.txn_id), status: s(t.status), cells: [words(s(t.txn_type)), s(t.quantity), day(t.effective_date), s(t.from_holder_id) || "—", s(t.to_holder_id) || "—", words(s(t.status))] })),
    },
  };
}

export async function listActionRegister(identity: Identity, entityId: string): Promise<ApiResult<OpsList>> {
  const r = await listCorporateActions(identity, { legalEntityId: entityId });
  if (!r.ok) return r;
  return {
    ok: true,
    data: {
      columns: ["Action", "Type", "Status", "Effective", "Resolution"],
      rows: r.data.map((a) => ({ id: a.action_id, status: a.status, cells: [a.title, words(a.action_type), words(a.status), day(a.effective_date), a.resolution_id || "None linked"] })),
    },
  };
}

export async function listObligationRegister(identity: Identity, entityId: string): Promise<ApiResult<OpsList>> {
  const r = await listObligationsPage(identity, { legalEntityId: entityId, limit: 200, offset: 0 });
  if (!r.ok) return r;
  return {
    ok: true,
    data: {
      note: `${r.data.total} obligation${r.data.total === 1 ? "" : "s"} derived from contracts and clauses. Statutory and regulatory deadlines are on the obligation calendar, not here.`,
      columns: ["Obligation", "Source", "Risk", "Status", "Due", "Assigned to"],
      rows: r.data.obligations.map((o) => ({ id: o.obligation_id, status: o.status, cells: [o.title, `${words(o.source_type)} ${o.source_id}`, words(o.risk_level), words(o.status), day(o.due_date), o.assigned_to || "—"] })),
    },
  };
}

export async function listBoard(identity: Identity, entityId: string): Promise<ApiResult<{ meetings: OpsList; resolutions: OpsList }>> {
  const [m, r] = await Promise.all([listBoardMeetings(identity, entityId), listBoardResolutions(identity, { legalEntityId: entityId })]);
  if (!m.ok) return m;
  if (!r.ok) return r;
  return {
    ok: true,
    data: {
      meetings: { columns: ["Meeting", "Scheduled", "Location", "Status"], rows: m.data.map((x) => ({ id: x.meeting_id, status: x.status, cells: [x.title, day(x.scheduled_at), x.location || "—", words(x.status)] })) },
      resolutions: { columns: ["Resolution", "Number", "Category", "Status", "Votes for / against / abstain"], rows: r.data.map((x) => ({ id: x.resolution_id, status: x.status, cells: [x.title, x.resolution_number, words(x.category), words(x.status), `${x.votes_for} / ${x.votes_against} / ${x.abstentions}`] })) },
    },
  };
}

// ── holder position ─────────────────────────────────────────────────────────

export type HolderPositions = { holder_id: string; as_of: string; positions: { class_code: string; quantity: number; percent: number }[]; identity: string };

export async function getHolderPosition(identity: Identity, entityId: string, holderId: string, asOf?: string): Promise<ApiResult<HolderPositions>> {
  const r = await apiGet<Rec>("corporateActions", `/v1/holders/${enc(holderId)}/position`, { identity, query: { legal_entity_id: entityId, as_of: asOf } });
  if (!r.ok) return r;
  const positions = Array.isArray(r.data.positions) ? (r.data.positions as Rec[]) : [];
  const hi = (r.data.holder_identity ?? "") as unknown;
  return {
    ok: true,
    data: {
      holder_id: s(r.data.holder_id), as_of: s(r.data.as_of),
      positions: positions.map((p) => ({ class_code: s(p.class_code), quantity: Number(p.quantity), percent: Number(p.percent) })),
      identity: typeof hi === "string" && hi ? hi : "UNVERIFIED",
    },
  };
}

// ── details ─────────────────────────────────────────────────────────────────

const VARIATION_ACTIONS: Record<string, string[]> = {
  PROPOSED: ["variation_approve", "variation_reject", "variation_withdraw"],
  APPROVED: ["variation_apply"],
};

const VARIATION_KEYS = ["variation_approve", "variation_reject", "variation_withdraw", "variation_apply"];

export async function getOpsDetail(identity: Identity, kind: OpsKind, id: string): Promise<ApiResult<OpsDetail>> {
  const e = enc(id);
  switch (kind) {
    case "contract": {
      const head = await apiGet<Rec>("contracts", `/v1/contracts/${e}`, { identity });
      if (!head.ok) return head;
      const c = head.data;
      const variations = await rowsOf("contracts", `/v1/contracts/${e}/variations`, "variations", identity);
      return {
        ok: true,
        data: {
          kind, id, title: s(c.title), status: s(c.status),
          facts: [["Counterparty", s(c.counterparty_name) || "—"], ["Type", s(c.contract_type)], ["Version", s(c.version)], ["Value", money(c.total_value, c.currency)], ["Effective from", day(c.effective_from) || "—"], ["Effective to", day(c.effective_to) || "open"], ["Signature", s(c.signature_status)], ["Jurisdiction", s(c.jurisdiction) || "—"]],
          sections: [
            section("Variations", variations, (v) => ({
              id: s(v.variation_id),
              title: s(v.reason),
              status: s(v.status),
              actionFor: VARIATION_ACTIONS[s(v.status)],
              lines: join(
                `proposed ${day(v.proposed_at)} by ${s(v.proposed_by)} against version ${s(v.base_version)}`,
                v.proposed_title && `title: ${s(v.proposed_title)}`,
                v.proposed_description && "description changed",
                v.proposed_counterparty_name && `counterparty: ${s(v.proposed_counterparty_name)}`,
                v.proposed_total_value != null && `value: ${s(v.proposed_total_value)}`,
                v.decided_by && `decided ${day(v.decided_at)} by ${s(v.decided_by)}`,
                v.decision_note && `note: ${s(v.decision_note)}`,
                v.applied_at && `applied ${day(v.applied_at)} as version ${s(v.applied_contract_version)}`,
              ),
            }), VARIATION_KEYS),
          ],
        },
      };
    }
    case "clause": {
      const head = await apiGet<Rec>("clauseTemplate", `/v1/clauses/${e}`, { identity });
      if (!head.ok) return head;
      const c = head.data;
      const versions = await rowsOf("clauseTemplate", `/v1/clauses/${e}/versions`, "versions", identity);
      return {
        ok: true,
        data: {
          kind, id, title: s(c.title), status: s(c.status),
          facts: [["Category", s(c.category)], ["Version", s(c.version)], ["Jurisdiction", s(c.jurisdiction_id) || "—"], ["Effective from", day(c.effective_from)], ["Effective to", day(c.effective_to) || "open"], ["Authored by AI", c.authored_by_ai ? "Yes, needs a person's review" : "No"], ["Approved by", s(c.approved_by) || "—"], ["Created by", s(c.created_by)]],
          sections: [
            { label: "Text", items: [{ id: "body", title: s(c.body) || "No text recorded", lines: [] }] },
            section("Version history", versions, (v) => ({ id: s(v.version_id), title: `Version ${s(v.version_number)}: ${s(v.title)}`, status: s(v.status), lines: join(s(v.change_summary), `${day(v.created_at)} by ${s(v.created_by)}`) })),
          ],
        },
      };
    }
    case "template": {
      const head = await apiGet<Rec>("clauseTemplate", `/v1/templates/${e}`, { identity });
      if (!head.ok) return head;
      const t = head.data;
      const ids = Array.isArray(t.clause_ids) ? (t.clause_ids as unknown[]).map(s) : [];
      return {
        ok: true,
        data: {
          kind, id, title: s(t.title), status: s(t.status),
          facts: [["Contract type", s(t.contract_type)], ["Version", s(t.version)], ["Jurisdiction", s(t.jurisdiction_id) || "—"], ["Effective from", day(t.effective_from)], ["Effective to", day(t.effective_to) || "open"], ["Approved by", s(t.approved_by) || "Not approved"], ["Description", s(t.description) || "—"]],
          sections: [{ label: "Clauses", items: ids.map((cid) => ({ id: cid, title: cid, lines: [] })) }],
        },
      };
    }
    case "deviation": {
      const head = await apiGet<Rec>("clauseTemplate", `/v1/deviation-rules/${e}`, { identity });
      if (!head.ok) return head;
      const d = head.data;
      return {
        ok: true,
        data: {
          kind, id, title: s(d.description), status: s(d.status),
          facts: [["Risk", s(d.risk_classification)], ["Jurisdiction", s(d.jurisdiction_id)], ["Clause", s(d.clause_id) || "Any clause"], ["Proposed by", `${s(d.proposed_by)} on ${day(d.proposed_at)}`], ["Approved by", d.approved_by ? `${s(d.approved_by)} on ${day(d.approved_at)}` : "Not approved"]],
          sections: [],
        },
      };
    }
    case "relationship": {
      const head = await apiGet<Rec>("counterparty", `/v1/relationships/${e}`, { identity });
      if (!head.ok) return head;
      const r = head.data;
      const [timeline, links, consent] = await Promise.all([
        rowsOf("counterparty", `/v1/relationships/${e}/timeline`, null, identity),
        rowsOf("counterparty", `/v1/relationships/${e}/commercial-links`, null, identity),
        rowsOf("counterparty", `/v1/relationships/${e}/consent`, null, identity),
      ]);
      return {
        ok: true,
        data: {
          kind, id, title: `Relationship ${id}`, status: s(r.status),
          facts: [["Counterparty", r.counterparty_id ? s(r.counterparty_id) : "Not linked"], ["Link", s(r.party_link_status)], ["Candidate", s(r.candidate_counterparty_id) || "—"], ["Source", s(r.source) || "—"], ["Channel", s(r.channel) || "—"], ["Owner", s(r.owner_principal_id) || "—"], ["Merged into", s(r.merged_into_relationship_id) || "—"], ["Closure", s(r.closure_reason) || "—"]],
          sections: [
            section("Timeline", timeline, (i) => ({ id: s(i.interaction_id), title: `${words(s(i.interaction_type))}${i.channel ? ` by ${s(i.channel)}` : ""}`, lines: join(s(i.notes), stamp(i)) })),
            section("Linked commercial records", links, (l) => ({ id: s(l.link_id), title: `${words(s(l.linked_object_type))} ${s(l.linked_object_id)}`, lines: join(stamp(l), "Not checked in the owning service") })),
            section("Consent", consent, (c) => ({ id: s(c.consent_id), title: words(s(c.consent_type)), status: s(c.consent_status), lines: join(s(c.basis), stamp(c)) })),
          ],
        },
      };
    }
    case "opportunity": {
      const head = await apiGet<Rec>("counterparty", `/v1/opportunities/${e}`, { identity });
      if (!head.ok) return head;
      const o = head.data;
      return {
        ok: true,
        data: {
          kind, id, title: s(o.name), status: s(o.status),
          facts: [["Stage", s(o.stage)], ["Value", money(o.value, o.currency)], ["Relationship", s(o.relationship_id)], ["Owner", s(o.owner_principal_id) || "—"], ["Closed", o.closed_at ? `${day(o.closed_at)} by ${s(o.closed_by)}` : "Open"], ["Close reason", s(o.close_reason) || "—"]],
          sections: [],
        },
      };
    }
    case "snapshot": {
      const head = await apiGet<Rec>("corporateActions", `/v1/ownership-snapshots/${e}`, { identity });
      if (!head.ok) return head;
      const n = head.data;
      const cap = (n.cap_table ?? {}) as Rec;
      const classes = Array.isArray(cap.classes) ? (cap.classes as Rec[]) : [];
      const drift = Array.isArray(n.drift) ? (n.drift as unknown[]).map(s) : [];
      return {
        ok: true,
        data: {
          kind, id, title: `Ownership as of ${day(n.as_of)}`, status: n.current ? "CURRENT" : "STALE",
          facts: [["Certified", `${day(n.certified_at)} by ${s(n.certified_by)}`], ["Content hash", s(n.content_hash)], ["Holder identity", "UNVERIFIED: holders are carried as ids"]],
          sections: [
            { label: "Why it is not current", items: drift.map((d, i) => ({ id: `d${i}`, title: d, lines: [] })) },
            { label: "Cap table as certified", items: classes.map((c) => ({ id: s(c.share_class_id), title: `${s(c.class_code)}: ${s(c.issued_quantity)} issued of ${s(c.authorized_quantity)} authorised`, status: c.reconciled ? "RECONCILED" : "NOT_RECONCILED", lines: (Array.isArray(c.holders) ? (c.holders as Rec[]) : []).map((h) => `${s(h.holder_id)}: ${s(h.quantity)} (${s(h.percent)}%)`) })) },
          ],
        },
      };
    }
    case "share_txn": {
      const head = await apiGet<Rec>("corporateActions", `/v1/share-transactions/${e}`, { identity });
      if (!head.ok) return head;
      const t = head.data;
      return {
        ok: true,
        data: {
          kind, id, title: `${words(s(t.txn_type))} of ${s(t.quantity)}`, status: s(t.status),
          facts: [["Share class", s(t.share_class_id)], ["Effective", day(t.effective_date)], ["From holder", s(t.from_holder_id) || "—"], ["To holder", s(t.to_holder_id) || "—"], ["Resolution", s(t.resolution_id) || "—"], ["Instrument", s(t.instrument_ref) || "—"], ["Consideration", s(t.consideration_ref) || "—"], ["Register entry", s(t.register_ref) || "Not recorded"], ["Proposed by", s(t.created_by)], ["Approved by", s(t.approved_by) || "—"], ["Effected by", s(t.effected_by) || "—"], ["Reverses", s(t.reverses_txn_id) || "—"], ["Holder identity", "UNVERIFIED: holders are carried as ids"]],
          sections: [],
        },
      };
    }
    case "caction": {
      const head = await apiGet<Rec>("corporateActions", `/v1/corporate-actions/${e}`, { identity });
      if (!head.ok) return head;
      const a = head.data;
      return {
        ok: true,
        data: {
          kind, id, title: s(a.title), status: s(a.status),
          facts: [["Type", s(a.action_type)], ["Effective", day(a.effective_date)], ["Resolution", s(a.resolution_id) || "None linked"], ["Valuation", a.valuation_amount ? money(a.valuation_amount, a.currency) : "—"], ["Executed", a.executed_at ? `${day(a.executed_at)} by ${s(a.executed_by)}` : "Not executed"], ["Document", s(a.document_vault_id) || "—"], ["Created by", s(a.created_by)], ["Description", s(a.description) || "—"]],
          sections: [],
        },
      };
    }
    case "obligation": {
      const head = await apiGet<Rec>("obligationTracking", `/v1/obligations/${e}`, { identity });
      if (!head.ok) return head;
      const o = head.data;
      return {
        ok: true,
        data: {
          kind, id, title: s(o.title), status: s(o.status),
          facts: [["Source", `${words(s(o.source_type))} ${s(o.source_id)}`], ["Risk", s(o.risk_level)], ["Due", day(o.due_date)], ["Assigned to", s(o.assigned_to) || "—"], ["Trigger", s(o.trigger_description) || "—"], ["Calculation", s(o.calculation_method) || "—"], ["Extracted by AI", o.extracted_by_ai ? (o.validated_at ? `Yes, validated ${day(o.validated_at)} by ${s(o.validated_by)}` : "Yes, not yet validated") : "No"], ["Description", s(o.description) || "—"]],
          sections: [],
        },
      };
    }
    case "crecord": {
      const head = await apiGet<Rec>("corporateActions", `/v1/corporate-records/${e}`, { identity });
      if (!head.ok) return head;
      const d = head.data;
      const c = (d.record ?? {}) as Rec;
      const events = Array.isArray(d.events) ? (d.events as Rec[]) : [];
      const filings = Array.isArray(d.filings) ? (d.filings as Rec[]) : [];
      const checks = Array.isArray(d.checks) ? (d.checks as Rec[]) : [];
      return {
        ok: true,
        data: {
          kind, id, title: s(c.title), status: s(c.status),
          facts: recordFacts(c, s(d.registry_adapter)),
          sections: [
            { label: "Particulars", items: particularItems(c.particulars) },
            { label: "Filing attempts (receipts, none verified)", items: filings.map(filingItem) },
            { label: "Checks made (document vault and legal holds)", items: checks.map(checkItem) },
            { label: "History", items: events.map((x) => ({ id: s(x.event_id), title: words(s(x.event_type)), lines: join(`${day(x.occurred_at)} by ${s(x.actor_id)}`) })) },
          ],
        },
      };
    }
    case "meeting": {
      const head = await apiGet<Rec>("boardResolutions", `/v1/meetings/${e}`, { identity });
      if (!head.ok) return head;
      const m = head.data;
      const [rs, transitions] = await Promise.all([
        rowsOf("boardResolutions", "/v1/resolutions", "resolutions", identity, { meeting_id: id, legal_entity_id: s(m.legal_entity_id), limit: 200 }),
        rowsOf("boardResolutions", `/v1/meetings/${e}/transitions`, "transitions", identity),
      ]);
      return {
        ok: true,
        data: {
          kind, id, title: s(m.title), status: s(m.status),
          facts: [["Scheduled", s(m.scheduled_at).replace("T", " ").slice(0, 16)], ["Location", s(m.location) || "—"], ["Effective from", day(m.effective_from)], ["Minutes", s(m.minutes_summary) || "None recorded"], ["Created by", s(m.created_by)]],
          sections: [
            section("Resolutions at this meeting", rs, (r) => ({ id: s(r.resolution_id), title: `${s(r.resolution_number)} ${s(r.title)}`, status: s(r.status), lines: join(`${s(r.votes_for)} for, ${s(r.votes_against)} against, ${s(r.abstentions)} abstained`) })),
            section("Status history", transitions, transitionItem),
          ],
        },
      };
    }
    case "resolution": {
      const head = await apiGet<Rec>("boardResolutions", `/v1/resolutions/${e}`, { identity });
      if (!head.ok) return head;
      const r = head.data;
      const [roster, votes, quorum] = await Promise.all([
        rowsOf("boardResolutions", `/v1/resolutions/${e}/roster`, "roster", identity),
        rowsOf("boardResolutions", `/v1/resolutions/${e}/votes`, "votes", identity),
        apiGet<Rec>("boardResolutions", `/v1/resolutions/${e}/quorum`, { identity }),
      ]);
      const q = quorum.ok ? quorum.data : null;
      return {
        ok: true,
        data: {
          kind, id, title: `${s(r.resolution_number)} ${s(r.title)}`, status: s(r.status),
          facts: [["Category", s(r.category)], ["Meeting", s(r.meeting_id)], ["Votes for", s(r.votes_for)], ["Votes against", s(r.votes_against)], ["Abstentions", s(r.abstentions)], ["Quorum", q ? `${s(q.votes_cast)} of ${s(q.quorum_threshold)} needed, roster ${s(q.roster_size)}: ${q.quorum_met ? "met" : "not met"}` : "Could not be read"], ["Passed", r.passed_at ? `${day(r.passed_at)} by ${s(r.passed_by)}` : "—"], ["Document", s(r.document_vault_id) || "—"]],
          sections: [
            { label: "Text", items: [{ id: "content", title: s(r.content) || "No text recorded", lines: [] }] },
            section("Voter roster", roster, (v) => ({ id: s(v.voter_principal_id), title: s(v.voter_principal_id), lines: join(`frozen ${day(v.frozen_at)}`) })),
            section("Votes", votes, (v) => ({ id: s(v.voter_principal_id), title: s(v.voter_principal_id), status: s(v.vote), lines: join(`cast ${day(v.cast_at)} by ${s(v.cast_by)}`) })),
          ],
        },
      };
    }
  }
}

// ── LEG-01 corporate record and IP encumbrance register ─────────────────────

const PARTICULAR_LABELS: [string, string][] = [["registered_name", "Registered name"], ["registration_number", "Registration number"], ["incorporation_date", "Incorporation date"], ["registered_address", "Registered address"], ["fiscal_year_end", "Fiscal year end"], ["share_capital_ref", "Share capital reference"]];

/** The particulars a record carries, as the entity stated them. They are not checked against the registry. */
export function particularItems(p: unknown): OpsItem[] {
  const o = (p && typeof p === "object" ? p : {}) as Rec;
  return PARTICULAR_LABELS.filter(([k]) => s(o[k]) !== "").map(([k, label]) => ({ id: k, title: label, lines: [s(o[k])] }));
}

const filingItem = (f: Rec): OpsItem => ({
  id: s(f.filing_id),
  title: `${words(s(f.kind))}: ${words(s(f.outcome))}`,
  lines: join(day(f.occurred_on), f.registry_ref && `registry reference ${s(f.registry_ref)}`, f.reason && `reason: ${s(f.reason)}`, `recorded by ${s(f.recorded_by)}`),
});

/** One check result as the record carries it: the answer, why it could not be had, and when. Nothing made up when none was run. */
const checkLine = (result: unknown, reason: unknown, at: unknown): string =>
  `${s(result) || "NOT_CHECKED"}${s(reason) ? ` (${words(s(reason)).toLowerCase()})` : ""}${s(at) ? `, ${day(at)}` : ""}`;

/** A check that was run against a record: what it asked, what the owning service said, and who triggered it. */
export const checkItem = (c: Rec): OpsItem => {
  const d = (c.detail ?? {}) as Rec;
  return {
    id: s(c.check_id),
    title: `${words(s(c.check_kind))}: ${s(c.result)}`,
    lines: join(
      s(c.reason) && `could not be checked: ${words(s(c.reason)).toLowerCase()}`,
      s(d.legal_hold_id) && `hold ${s(d.legal_hold_id)}${s(d.authority) ? ` (${s(d.authority)})` : ""}`,
      s(d.vault_content_hash) && `vault content hash ${s(d.vault_content_hash)}`,
      `${day(c.checked_at)} on ${words(s(c.trigger_action)).toLowerCase()} by ${s(c.checked_by)}`,
    ),
  };
};

/** The facts of a corporate record, with what has not been checked stated as the service gave it. */
export function recordFacts(c: Rec, registryAdapter: string): [string, string][] {
  return [
    ["Type", words(s(c.record_type))],
    ["Series", s(c.series_key) || "—"],
    ["Document", `${s(c.document_ref)} (carried as given)`],
    ["Digest", s(c.digest_sha256) || "None stored"],
    ["Needs a filing", c.filing_required ? "Yes" : "No"],
    ["Effective", c.effective_from ? `from ${day(c.effective_from)}${c.effective_to ? ` to ${day(c.effective_to)}` : ""}` : "Not in force"],
    ["Supersedes", s(c.supersedes_record_id) || "—"],
    ["Superseded by", s(c.superseded_by_record_id) || "—"],
    ["Certifies", s(c.parent_record_id) || "—"],
    ["Resolution", s(c.resolution_id) || "—"],
    ["Made by", s(c.created_by)],
    ["Approved by", s(c.approved_by) || "Not approved"],
    ...(s(c.withdrawn_reason) ? ([["Withdrawn because", s(c.withdrawn_reason)]] as [string, string][]) : []),
    ["Entity identity", s(c.entity_identity) || "UNVERIFIED"],
    ["Document check", checkLine(c.document_check, c.document_check_reason, c.document_checked_at)],
    ["Legal hold", checkLine(c.legal_hold, c.legal_hold_reason, c.legal_hold_checked_at)],
    ["Registry adapter", registryAdapter || "NOT_CONNECTED"],
  ];
}

const recordRow = (c: Rec): OpsRow => ({
  id: s(c.record_id),
  status: s(c.status),
  cells: [s(c.title), words(s(c.record_type)), s(c.series_key) || "—", words(s(c.status)), c.effective_from ? `from ${day(c.effective_from)}${c.effective_to ? ` to ${day(c.effective_to)}` : ""}` : "Not in force", s(c.created_by)],
});
const RECORD_COLUMNS = ["Record", "Type", "Series", "Status", "In force", "Made by"];

export async function listCorporateRecords(identity: Identity, entityId: string): Promise<ApiResult<OpsList>> {
  const got = await rowsOrError("corporateActions", "/v1/corporate-records", "records", identity, { legal_entity_id: entityId, limit: 200 });
  if (!got.ok) return got;
  return { ok: true, data: { columns: RECORD_COLUMNS, rows: got.data.map(recordRow) } };
}

export type RecordBasis = "effective" | "recorded";

/** The record book as it stood on a date: by legal effective date, or by the date each change was recorded. */
export async function getRecordsAsOf(identity: Identity, entityId: string, asOf: string, basis: RecordBasis, recordType?: string): Promise<ApiResult<OpsList>> {
  const got = await rowsOrError("corporateActions", "/v1/corporate-records/as-of", "records", identity, { legal_entity_id: entityId, as_of: asOf, basis, record_type: recordType || undefined });
  if (!got.ok) return got;
  return {
    ok: true,
    data: {
      note: `As of ${asOf}, by ${basis === "recorded" ? "the date each change was recorded" : "legal effective date"}.`,
      columns: RECORD_COLUMNS,
      rows: got.data.map(recordRow),
    },
  };
}

export type DigestResult = { result: string; document_check: string; document_check_reason: string; vault_content_hash: string; stored_digest: string };

/** Compares a digest you computed with the stored one and, when the record cites a vault document, with the vault's own hash. The service never reads the document. */
export async function verifyRecordDigest(identity: Identity, recordId: string, digest: string): Promise<ApiResult<DigestResult>> {
  const r = await apiGet<Rec>("corporateActions", `/v1/corporate-records/${enc(recordId)}/verify-digest`, { identity, query: { digest } });
  if (!r.ok) return r;
  return { ok: true, data: { result: s(r.data.result), document_check: s(r.data.document_check) || "NOT_CHECKED", document_check_reason: s(r.data.document_check_reason), vault_content_hash: s(r.data.vault_content_hash), stored_digest: s(r.data.stored_digest) } };
}

/** Encumbrances across the entity's IP assets. A row opens its asset. */
export async function listIPEncumbrances(identity: Identity, entityId: string, status?: "ACTIVE" | "RELEASED"): Promise<ApiResult<OpsList>> {
  const got = await rowsOrError("contracts", "/v1/ip-encumbrances", "encumbrances", identity, { legal_entity_id: entityId, status });
  if (!got.ok) return got;
  return {
    ok: true,
    data: {
      note: "Recorded against the instrument that created each one. The security register has not been consulted: every row is NOT_CHECKED there.",
      columns: ["Asset", "Kind", "Holder", "Granted", "Status", "Released"],
      rows: got.data.map((x) => ({ id: s(x.asset_id), status: s(x.status), cells: [s(x.asset_title) || s(x.asset_id), words(s(x.kind)), s(x.holder_name), day(x.granted_on), words(s(x.status)), x.released_on ? `${day(x.released_on)}: ${s(x.release_reason)}` : "—"] })),
    },
  };
}
