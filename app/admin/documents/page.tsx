import type { Metadata } from "next";
import { Upload } from "lucide-react";
import { cn } from "@/lib/utils";
import { PageHeader } from "@/components/admin/shared";
import { ButtonLink, ConsolePanel, ControlsFooter, LifecycleStrip, RegisterCard } from "@/components/admin/console";
import { SignInAgain } from "@/components/admin/authorization/kit";
import { FileDocumentForm } from "@/components/admin/documents";
import { currentSession } from "@/lib/authz-inbox";
import { explainDocumentError } from "@/lib/api/documents";
import {
  BASE,
  LIST_LIMIT,
  filterDocuments,
  href,
  loadDocuments,
  loadPane,
  pageOf,
  type Query,
} from "@/components/admin/documents/console/data";
import { DocumentKpis, DocumentPanels } from "@/components/admin/documents/console/overview";
import { DocumentPager, DocumentTable, DocumentToolbar } from "@/components/admin/documents/console/register";
import { DocumentDrawer } from "@/components/admin/documents/console/drawer";

export const metadata: Metadata = { title: "Document Vault | Zoiko Suite" };

function Unavailable({ what, message }: { what: string; message: string }) {
  return (
    <div className="rounded-xl border border-amber-200 bg-amber-50/70 px-4 py-3 text-[12.5px] text-amber-900 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200">
      <span className="font-semibold">{what} could not be read.</span> {message}
    </div>
  );
}

export default async function DocumentsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const params = await searchParams;
  const query: Query = Object.fromEntries(Object.entries(params).map(([k, v]) => [k, Array.isArray(v) ? v[0] : v]));

  const current = await currentSession();
  if (!current) {
    return (
      <div className="mx-auto max-w-3xl rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
        <SignInAgain returnTo={BASE} />
      </div>
    );
  }

  const identity = current.identity;
  const legalEntityId = identity.legalEntityId ?? "";
  if (!legalEntityId) {
    return (
      <div className="space-y-5">
        <PageHeader title="Document Vault" description="Documents are authorized per legal entity." />
        <Unavailable what="The register" message="Your session names no legal entity, and the vault has no view that spans them. Sign in again to choose one." />
      </div>
    );
  }

  const data = await loadDocuments(identity, legalEntityId);
  const docs = data.documents.data;
  const summary = data.summary.data;
  const { page, size } = pageOf(query);

  const rows = docs ? filterDocuments(docs, query) : [];
  const slice = rows.slice((page - 1) * size, page * size);

  // The first row opens in the inspector, unless the reader closed it.
  const selectedId = query.id ?? (query.drawer !== "closed" ? slice[0]?.document_id : undefined);
  const openDoc = selectedId ? docs?.find((d) => d.document_id === selectedId) : undefined;
  const pane = openDoc ? await loadPane(identity, openDoc, query) : {};
  const drawer = openDoc ? <DocumentDrawer doc={openDoc} pane={pane} query={query} /> : null;

  const showUpload = query.panel === "upload";
  const statuses = docs ? [...new Set(docs.map((d) => d.status))].sort() : [];
  const truncated = (docs?.length ?? 0) >= LIST_LIMIT;

  return (
    <div className="space-y-5">
      <PageHeader
        title="Document Vault"
        description="The store of record for governed documents. Versions are append-only, content is checksum-verified on every read, and every access is logged. The vault preserves documents as evidence."
        actions={
          <ButtonLink href={href(query, { panel: "upload" })} icon={Upload}>
            Upload document
          </ButtonLink>
        }
      />

      <LifecycleStrip
        title="Governed record lifecycle"
        steps={["Capture", "malware screening", "classification", "append-only versions", "integrity verification", "retention"]}
        chips={["Entity-scoped"]}
      />

      {data.summary.error ? (
        <Unavailable what="The vault summary" message={explainDocumentError(data.summary.error.message)} />
      ) : summary ? (
        <>
          <DocumentKpis s={summary} />
          <DocumentPanels s={summary} />
        </>
      ) : null}

      {truncated && (
        <Unavailable what="The register may be incomplete: it" message={`holds ${LIST_LIMIT} rows, the most this service returns at once, so older documents may not be listed.`} />
      )}

      {showUpload && (
        <ConsolePanel
          title="Upload a document"
          description="The vault scans the file for malware before storing it, and records its SHA-256 on write."
          link={{ label: "Close", href: href(query, { panel: undefined }) }}
        >
          <FileDocumentForm legalEntityId={legalEntityId} />
        </ConsolePanel>
      )}

      <div className={cn("grid min-w-0 grid-cols-1 items-start gap-4", drawer && "2xl:grid-cols-[minmax(0,1fr)_19rem]")}>
        <RegisterCard active="register" tabs={[{ key: "register", label: "Document register", count: docs?.length, href: BASE }]}>
          {docs ? (
            <>
              <DocumentToolbar query={query} statuses={statuses} />
              <DocumentTable rows={slice} query={query} selectedId={selectedId} />
              <DocumentPager query={query} page={page} size={size} total={rows.length} />
            </>
          ) : (
            <div className="p-5">
              <Unavailable what="The document register" message={data.documents.error ? explainDocumentError(data.documents.error.message) : "No data was returned."} />
            </div>
          )}
        </RegisterCard>
        {drawer}
      </div>

      <ControlsFooter right="document-vault-svc · live data">
        Required controls: uploads are malware-scanned · versions are append-only · every read is logged · reading the register needs DOCUMENT_READ, opening content needs
        DOCUMENT_DOWNLOAD
      </ControlsFooter>
    </div>
  );
}
