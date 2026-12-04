// Figures for the Document Vault console, derived from document-vault-svc's own
// summary and register. Pure and import-free at runtime, so node tests load it
// directly.
//
// The summary carries counts only. Integrity and retention are per-document
// facts the vault answers one document at a time, so nothing here estimates them.

import type { VaultDocument } from "./documents";

export type CountBy = { key: string; count: number };

export type DocumentsSummary = {
  total: number;
  declared: number;
  unclassified: number;
  versions_total: number;
  by_classification: CountBy[];
  by_status: CountBy[];
  last_updated_at?: string;
};

export type ParsedDocumentsSummary = { ok: true; summary: DocumentsSummary } | { ok: false; error: string };

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const isCounts = (v: unknown): v is CountBy[] =>
  Array.isArray(v) && v.every((c) => isObject(c) && typeof c.key === "string" && typeof c.count === "number");

/** Refuses an unknown shape rather than turning it into zeros: "0 documents" is a claim. */
export function parseDocumentsSummary(raw: unknown): ParsedDocumentsSummary {
  const bad = { ok: false as const, error: "document-vault-svc returned a summary in an unexpected shape" };
  if (!isObject(raw)) return bad;
  for (const k of ["total", "declared", "unclassified", "versions_total"] as const) if (typeof raw[k] !== "number") return bad;
  if (!isCounts(raw.by_classification) || !isCounts(raw.by_status)) return bad;
  if (raw.last_updated_at !== undefined && raw.last_updated_at !== null && typeof raw.last_updated_at !== "string") return bad;
  return { ok: true, summary: raw as unknown as DocumentsSummary };
}

/** How many documents carry one classification (0 when none do). */
export function countOf(list: CountBy[], key: string): number {
  return list.find((c) => c.key === key)?.count ?? 0;
}

/** Restricted and confidential documents together: the ones that need the tightest handling. */
export function sensitiveCount(s: DocumentsSummary): number {
  return countOf(s.by_classification, "RESTRICTED") + countOf(s.by_classification, "CONFIDENTIAL");
}

/** "ARCHIVED" -> "Archived"; "PURGE_PENDING" -> "Purge pending". */
export function statusLabel(status: string): string {
  const s = status.toLowerCase().replace(/_/g, " ");
  return s.charAt(0).toUpperCase() + s.slice(1);
}

/** Text search over what a person remembers a document by. */
export function matchesDocument(d: VaultDocument, q: string): boolean {
  const needle = q.trim().toLowerCase();
  if (!needle) return true;
  return [d.title, d.document_id, d.retention_policy, d.classification].some((s) => s.toLowerCase().includes(needle));
}

/** Least to most sensitive: the order a classification ramp is read in. */
export const CLASSIFICATION_ORDER = ["PUBLIC", "INTERNAL", "CONFIDENTIAL", "RESTRICTED"] as const;

/**
 * The classification counts in sensitivity order. A class this list does not know
 * comes last, so a new class from the service is shown, never silently dropped.
 */
export function orderClassifications(list: CountBy[]): CountBy[] {
  const rank = (k: string) => {
    const i = (CLASSIFICATION_ORDER as readonly string[]).indexOf(k);
    return i === -1 ? CLASSIFICATION_ORDER.length : i;
  };
  return [...list].sort((a, b) => rank(a.key) - rank(b.key) || a.key.localeCompare(b.key));
}
