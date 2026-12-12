// Document Vault console: URL state and the reads one render needs.
// Everything a reader can change lives in the URL (?q, ?class, ?status, ?page,
// ?size, ?id, ?pane, ?panel), so a filtered view or an open document can be shared.
//
// What a read costs in the vault's own terms: opening one document's metadata
// (GET /v1/documents/{id}) appends a METADATA row to its access log, because the
// vault has no quiet read. The register and the summary do not, and neither does
// listing versions. The inspector therefore builds its overview from the
// register's own row and calls the per-document routes only for the pane the
// reader actually opens.

import type { SessionIdentity } from "@/lib/auth";
import type { ApiError } from "@/lib/api/client";
import {
  getDocumentsSummary,
  listAccessLog,
  listClassificationHistory,
  listDocuments,
  listVersions,
  verifyDigest,
  type DigestVerification,
  type DocumentAccessEntry,
  type DocumentVersion,
  type RecordClassification,
  type VaultDocument,
} from "@/lib/api/documents";
import { matchesDocument, type DocumentsSummary } from "@/lib/api/document-summary";

export const BASE = "/admin/documents";

export type Query = Record<string, string | undefined>;

export const PAGE_SIZES = [10, 25, 50] as const;

/** The service caps a list at 500 rows. A register this long may be incomplete, and says so. */
export const LIST_LIMIT = 500;

export const FILTER_KEYS = ["q", "class", "status"] as const;

export const PANES = ["overview", "versions", "access", "integrity", "classification"] as const;
export type Pane = (typeof PANES)[number];

export function href(base: Query, changes: Query = {}): string {
  const merged: Query = { ...base, ...changes };
  const params = new URLSearchParams();
  for (const [k, v] of Object.entries(merged)) if (v !== undefined && v !== "") params.set(k, v);
  const s = params.toString();
  return s ? `${BASE}?${s}` : BASE;
}

export function paneOf(q: Query): Pane {
  return PANES.includes(q.pane as Pane) ? (q.pane as Pane) : "overview";
}

export function pageOf(q: Query): { page: number; size: number } {
  const page = Math.max(1, Math.floor(Number(q.page) || 1));
  const size = (PAGE_SIZES as readonly number[]).includes(Number(q.size)) ? Number(q.size) : 10;
  return { page, size };
}

export function isFiltered(q: Query): boolean {
  return FILTER_KEYS.some((k) => !!q[k]);
}

export type Read<T> = { data: T | null; error: ApiError | null };

export type DocumentsData = {
  summary: Read<DocumentsSummary>;
  documents: Read<VaultDocument[]>;
};

/** The two reads the page always needs, in parallel. A failed read stays an error, never an empty register. */
export async function loadDocuments(identity: SessionIdentity, legalEntityId: string): Promise<DocumentsData> {
  const [summary, documents] = await Promise.all([
    getDocumentsSummary({ identity, legalEntityId }),
    listDocuments({ identity, legalEntityId, limit: LIST_LIMIT }),
  ]);
  return {
    summary: summary.ok ? { data: summary.summary, error: null } : { data: null, error: summary.error },
    documents: documents.ok ? { data: documents.data, error: null } : { data: null, error: documents.error },
  };
}

/** Newest first (the service's order), narrowed by the filters. */
export function filterDocuments(docs: VaultDocument[], q: Query): VaultDocument[] {
  return docs
    .filter((d) => matchesDocument(d, q.q ?? ""))
    .filter((d) => !q.class || d.classification === q.class)
    .filter((d) => !q.status || d.status === q.status);
}

/** What the open pane needs. Only the open pane's read is made. */
export type OpenPane = {
  versions?: Read<DocumentVersion[]>;
  access?: Read<DocumentAccessEntry[]>;
  integrity?: Read<DigestVerification> | null;
  classification?: Read<RecordClassification[]>;
};

const wrap = <T>(r: { ok: true; data: T } | { ok: false; error: ApiError }): Read<T> =>
  r.ok ? { data: r.data ?? null, error: null } : { data: null, error: r.error };

export async function loadPane(identity: SessionIdentity, doc: VaultDocument, q: Query): Promise<OpenPane> {
  const documentId = doc.document_id;
  switch (paneOf(q)) {
    case "versions":
      return { versions: wrap(await listVersions({ identity, documentId })) };
    case "access":
      return { access: wrap(await listAccessLog({ identity, documentId, limit: 50 })) };
    case "classification":
      return { classification: wrap(await listClassificationHistory({ identity, documentId })) };
    case "integrity":
      // Verifying reads the stored bytes, so it runs only when asked for (?verify=1).
      return { integrity: q.verify === "1" ? wrap(await verifyDigest({ identity, documentId })) : null };
    default:
      return {};
  }
}

export const fmtDate = (iso: string | null | undefined): string =>
  iso ? new Date(iso).toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric", timeZone: "UTC" }) : "—";

export const fmtDateTime = (iso: string | null | undefined): string => {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return `${fmtDate(iso)}, ${d.toISOString().slice(11, 19)} UTC`;
};

export const shortId = (id: string | null | undefined): string => (id ? (id.length > 12 ? `${id.slice(0, 8)}…` : id) : "—");
