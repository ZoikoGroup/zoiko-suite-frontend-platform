// Pure helpers of the communications operations console
// (/admin/notifications/deliveries): reading the forms' small text formats,
// the defaults a message type starts from, and which moves a record offers in
// its state. notification-svc decides every move again; these only decide
// what is worth showing.

import type { Communication, Intent, TemplateVersion, VariableSpec } from "@/lib/api/ncd";

/** "key=value" per line (blank lines and # comments skipped) → variables. */
export function parseVariables(text: string): { ok: true; variables: Record<string, string> } | { ok: false; error: string } {
  const out: Record<string, string> = {};
  for (const [i, raw] of text.split(/\r?\n/).entries()) {
    const line = raw.trim();
    if (!line || line.startsWith("#")) continue;
    const eq = line.indexOf("=");
    if (eq <= 0) return { ok: false, error: `Line ${i + 1}: write each value as name=value.` };
    const key = line.slice(0, eq).trim();
    if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(key)) return { ok: false, error: `Line ${i + 1}: “${key}” is not a variable name.` };
    out[key] = line.slice(eq + 1).trim();
  }
  return { ok: true, variables: out };
}

const VAR_TYPES = ["string", "number", "date", "money", "url", "email"];

/**
 * A message type's variables, one per line: "name" (required text),
 * "name?" (optional), "name:date" / "name?:money" (typed).
 */
export function parseVariableContract(text: string): { ok: true; contract: VariableSpec[] } | { ok: false; error: string } {
  const out: VariableSpec[] = [];
  const seen = new Set<string>();
  for (const [i, raw] of text.split(/[\r\n,]+/).entries()) {
    const token = raw.trim();
    if (!token) continue;
    const m = /^([A-Za-z_][A-Za-z0-9_]*)(\?)?(?::([a-z]+))?$/.exec(token);
    if (!m) return { ok: false, error: `Variable ${i + 1}: write it as name, name? (optional) or name:type.` };
    const [, name, optional, type = "string"] = m;
    if (!VAR_TYPES.includes(type)) return { ok: false, error: `Variable “${name}”: type must be one of ${VAR_TYPES.join(", ")}.` };
    if (seen.has(name)) return { ok: false, error: `Variable “${name}” is listed twice.` };
    seen.add(name);
    out.push({ name, type, required: !optional, sensitivity: "S0" });
  }
  return { ok: true, contract: out };
}

/** The contract back into the one-line form (for a new version). */
export function contractText(contract: VariableSpec[] | null | undefined): string {
  return (contract ?? []).map((v) => `${v.name}${v.required ? "" : "?"}${v.type && v.type !== "string" ? `:${v.type}` : ""}`).join(", ");
}

const SAMPLE: Record<string, string> = { number: "1", date: "2026-12-31", money: "120.50 GBP", url: "https://example.com", email: "someone@example.com" };

/** "name=value" lines with a value of the right type for each variable (for a preview). */
export function sampleValues(contract: VariableSpec[] | null | undefined): string {
  return (contract ?? []).map((v) => `${v.name}=${SAMPLE[v.type] ?? (v.allowed_values?.[0] ?? "Sample")}`).join("\n");
}

/** {{name}} placeholders a template body or subject uses. */
export function placeholders(text: string): string[] {
  return [...new Set([...text.matchAll(/\{\{\s*([A-Za-z_][A-Za-z0-9_]*)\s*\}\}/g)].map((m) => m[1]))];
}

/**
 * The control levels a message type starts from, by purpose (§2.2): a
 * regulated notice needs evidence E2 or higher, a security alert is urgent.
 * The form lets a person change them.
 */
export function purposeDefaults(purpose: string): { sensitivity: string; urgency: string; evidence: string } {
  switch (purpose) {
    case "SECURITY_CRITICAL":
      return { sensitivity: "S2", urgency: "U3", evidence: "E2" };
    case "REGULATED_RIGHTS_AFFECTING":
      return { sensitivity: "S2", urgency: "U2", evidence: "E3" };
    case "TRANSACTIONAL_RELATIONSHIP":
      return { sensitivity: "S1", urgency: "U1", evidence: "E1" };
    case "MARKETING_PROMOTIONAL":
      return { sensitivity: "S0", urgency: "U0", evidence: "E0" };
    default:
      return { sensitivity: "S1", urgency: "U1", evidence: "E1" };
  }
}

/** The template moves a person may try now; approve/reject/publish never by the version's author. */
export function templateMoves(t: TemplateVersion, viewer: string): ("validate" | "approve" | "reject" | "publish" | "retire")[] {
  const own = t.created_by_principal_id === viewer;
  switch (t.status) {
    case "DRAFT":
      return ["validate"];
    case "REVIEW":
      return own ? [] : ["approve", "reject"];
    case "APPROVED":
      return ["publish", "retire"];
    case "PUBLISHED":
      return ["retire"];
    default:
      return [];
  }
}

/**
 * What one "Approve and publish" press does for a checker: activate the
 * intent's DRAFT version and approve + publish every template in REVIEW or
 * APPROVED — never the checker's own versions.
 */
export function approvalPlan(intent: Intent, templates: TemplateVersion[], viewer: string) {
  const activate = intent.status === "DRAFT" && intent.created_by_principal_id !== viewer;
  const approve = templates.filter((t) => t.status === "REVIEW" && t.created_by_principal_id !== viewer).map((t) => t.template_version_id);
  const publish = templates.filter((t) => t.status === "APPROVED" || (t.status === "REVIEW" && t.created_by_principal_id !== viewer)).map((t) => t.template_version_id);
  const blockedOwn = templates.filter((t) => t.status === "REVIEW" && t.created_by_principal_id === viewer).length + (intent.status === "DRAFT" && !activate ? 1 : 0);
  return { activate, approve, publish, blockedOwn, anything: activate || approve.length > 0 || publish.length > 0 };
}

const OPEN_STATES = new Set(["CREATED", "PREPARED", "BLOCKED", "REVIEW_REQUIRED", "DISPATCHED"]);

/** The communication moves worth offering in its state. */
export function communicationMoves(c: Pick<Communication, "lifecycle_state">) {
  const open = OPEN_STATES.has(c.lifecycle_state);
  return {
    prepare: c.lifecycle_state === "CREATED" || c.lifecycle_state === "BLOCKED" || c.lifecycle_state === "REVIEW_REQUIRED",
    dispatch: c.lifecycle_state === "PREPARED",
    cancel: open,
    resend: c.lifecycle_state === "COMPLETED" || c.lifecycle_state === "EXCEPTION" || c.lifecycle_state === "EXPIRED",
    revalidate: open && c.lifecycle_state !== "DISPATCHED",
    misdelivery: c.lifecycle_state === "COMPLETED" || c.lifecycle_state === "DISPATCHED" || c.lifecycle_state === "EXCEPTION",
  };
}

/** A legacy delivery's moves, by its precise state (the stored column in brackets). */
export function noticeMoves(status: string, stored: string | undefined, ncdOwned: boolean) {
  const s = stored ?? status;
  return {
    cancel: !ncdOwned && (s === "PENDING" || status === "RETRY_SCHEDULED"),
    resend: !ncdOwned && (s === "FAILED" || s === "SENT" || s === "CANCELLED"),
    resolve: !ncdOwned && (s === "PENDING_UNKNOWN" || status === "DELIVERY_UNKNOWN"),
  };
}

/** Words for a machine state: "DELIVERED_TO_INBOX" → "Delivered to inbox". */
export function words(s: string | null | undefined): string {
  if (!s) return "—";
  const t = s.replace(/_/g, " ").toLowerCase();
  return t.charAt(0).toUpperCase() + t.slice(1);
}

/** Badge tone for a state word. */
export function toneOf(state: string | undefined): "success" | "warning" | "danger" | "neutral" | "info" {
  switch (state) {
    case "COMPLETED":
    case "DELIVERED":
    case "DELIVERED_TO_INBOX":
    case "PUBLISHED":
    case "ACTIVE":
    case "APPROVED":
    case "ACKNOWLEDGED":
    case "HEALTHY":
      return "success";
    case "BLOCKED":
    case "CIRCUIT_OPEN":
    case "EXCEPTION":
    case "FAILED":
    case "BOUNCED":
    case "REJECTED":
    case "DISPUTED":
    case "DECLINED":
      return "danger";
    case "PENDING":
    case "REVIEW":
    case "REVIEW_REQUIRED":
    case "UNKNOWN":
    case "DELIVERY_UNKNOWN":
    case "ACK_PENDING":
    case "PAUSED":
    case "DEGRADED":
      return "warning";
    case "DISPATCHED":
    case "PREPARED":
    case "DRAFT":
      return "info";
    default:
      return "neutral";
  }
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** An id typed or pasted into "Open by id": a bare UUID, or a console link carrying one. */
export function idFrom(text: string): string | null {
  const t = text.trim();
  if (UUID.test(t)) return t.toLowerCase();
  const m = /[?&](?:comm|approval|notice|intent|bulk|id)=([0-9a-f-]{36})/i.exec(t);
  return m && UUID.test(m[1]) ? m[1].toLowerCase() : null;
}
