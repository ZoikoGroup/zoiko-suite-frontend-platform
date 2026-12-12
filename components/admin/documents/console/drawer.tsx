// The document inspector: overview from the register's own row, then versions,
// access log, integrity check and classification history, each read only when
// its pane is open (the vault records some reads, so none is made speculatively).

import { CheckCircle2, FileText, ShieldAlert } from "lucide-react";
import { ButtonLink, DetailDrawer, DrawerFacts, DrawerNote } from "@/components/admin/console";
import { CopyableId } from "@/components/admin/shared/CopyableId";
import { explainDocumentError, formatSize, type VaultDocument } from "@/lib/api/documents";
import { statusLabel } from "@/lib/api/document-summary";
import { AddVersionForm } from "./AddVersionForm";
import { fmtDate, fmtDateTime, href, paneOf, shortId, type OpenPane, type Query } from "./data";
import { ClassificationBadge, StatusBadge } from "./register";

function Unavailable({ message }: { message: string }) {
  return <DrawerNote>{explainDocumentError(message)}</DrawerNote>;
}

function Rows({ children }: { children: React.ReactNode }) {
  return <ul className="divide-y divide-slate-100 dark:divide-slate-800">{children}</ul>;
}

export function DocumentDrawer({ doc, pane, query }: { doc: VaultDocument; pane: OpenPane; query: Query }) {
  const closeHref = href(query, { id: undefined, pane: undefined, verify: undefined, drawer: "closed" });
  const active = paneOf(query);
  const base = { ...query, id: doc.document_id, verify: undefined };

  return (
    <DetailDrawer
      heading="Document inspector"
      closeHref={closeHref}
      icon={FileText}
      title={doc.title}
      subtitle={`${shortId(doc.document_id)} · v${doc.current_version}`}
      status={{ label: statusLabel(doc.status), tone: doc.status === "ACTIVE" ? "success" : doc.status === "PURGE_PENDING" ? "warning" : "neutral" }}
      panes={[
        { key: "overview", label: "Overview", href: href(base, { pane: undefined }) },
        { key: "versions", label: "Versions", href: href(base, { pane: "versions" }) },
        { key: "access", label: "Access", href: href(base, { pane: "access" }) },
        { key: "integrity", label: "Integrity", href: href(base, { pane: "integrity" }) },
        { key: "classification", label: "Class", href: href(base, { pane: "classification" }) },
      ]}
      activePane={active}
    >
      {active === "overview" && (
        <DrawerFacts
          items={[
            { label: "Document ID", value: <CopyableId value={doc.document_id} label={doc.document_id} className="max-w-48 truncate" /> },
            { label: "Classification", value: <ClassificationBadge value={doc.classification} /> },
            { label: "Status", value: <StatusBadge status={doc.status} /> },
            { label: "Current version", value: `v${doc.current_version}` },
            { label: "Retention policy", value: doc.retention_policy || "—" },
            { label: "Residency region", value: doc.residency_region_code ?? "—" },
            { label: "Legal entity", value: shortId(doc.legal_entity_id) },
            { label: "Filed", value: fmtDate(doc.created_at) },
            { label: "Filed by", value: shortId(doc.created_by_principal_id) },
            { label: "Last changed", value: fmtDateTime(doc.updated_at) },
          ]}
        />
      )}

      {active === "versions" && (
        <>
          {pane.versions?.error && <Unavailable message={pane.versions.error.message} />}
          {pane.versions?.data && (
            <Rows>
              {[...pane.versions.data]
                .sort((a, b) => b.version - a.version)
                .map((v) => (
                  <li key={v.document_version_id} className="py-2.5">
                    <p className="text-[12.5px] font-semibold text-navy-950 dark:text-slate-100">
                      v{v.version} <span className="font-normal text-slate-500 dark:text-slate-400">· {v.content_type} · {formatSize(v.size_bytes)}</span>
                    </p>
                    <p className="text-[11.5px] text-slate-500 dark:text-slate-400">
                      {fmtDateTime(v.created_at)} · {shortId(v.created_by_principal_id)}
                    </p>
                    <p className="mt-0.5 break-all font-mono text-[10.5px] text-slate-400" title="SHA-256 recorded when this version was filed">
                      {v.checksum_sha256}
                    </p>
                  </li>
                ))}
            </Rows>
          )}
          <div className="mt-4 border-t border-slate-100 pt-4 dark:border-slate-800">
            <AddVersionForm documentId={doc.document_id} />
          </div>
        </>
      )}

      {active === "access" && (
        <>
          {pane.access?.error && <Unavailable message={pane.access.error.message} />}
          {pane.access?.data && pane.access.data.length === 0 && <DrawerNote>No access is recorded for this document yet.</DrawerNote>}
          {pane.access?.data && pane.access.data.length > 0 && (
            <Rows>
              {pane.access.data.map((a) => (
                <li key={a.access_log_id} className="py-2.5">
                  <p className="text-[12.5px] font-semibold text-navy-950 dark:text-slate-100">
                    {a.access_type === "DOWNLOAD" ? "Content downloaded" : "Metadata read"}
                  </p>
                  <p className="text-[11.5px] text-slate-500 dark:text-slate-400">
                    {fmtDateTime(a.accessed_at)} · {shortId(a.accessed_by_principal_id)}
                  </p>
                </li>
              ))}
            </Rows>
          )}
          <p className="mt-3 text-[11.5px] leading-relaxed text-slate-500 dark:text-slate-400">
            Reading this log needs its own grant, apart from reading the document. Every metadata read and every download is recorded here.
          </p>
        </>
      )}

      {active === "integrity" && (
        <>
          <DrawerNote>
            Verifying recomputes the SHA-256 of the stored bytes and compares it with the checksum recorded when the version was filed. It reads the content, so it runs only when
            you ask.
          </DrawerNote>
          {pane.integrity === null || pane.integrity === undefined ? (
            <div className="mt-3">
              <ButtonLink href={href({ ...base, pane: "integrity" }, { verify: "1" })}>Verify integrity</ButtonLink>
            </div>
          ) : pane.integrity.error ? (
            <div className="mt-3">
              <Unavailable message={pane.integrity.error.message} />
            </div>
          ) : pane.integrity.data ? (
            <div
              role="status"
              className={
                pane.integrity.data.verified
                  ? "mt-3 flex items-start gap-2.5 rounded-lg border border-emerald-200 bg-emerald-50/70 px-3 py-2.5 text-[12px] text-emerald-900 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-200"
                  : "mt-3 flex items-start gap-2.5 rounded-lg border border-rose-200 bg-rose-50/70 px-3 py-2.5 text-[12px] text-rose-900 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-200"
              }
            >
              {pane.integrity.data.verified ? <CheckCircle2 className="mt-px h-4 w-4 shrink-0" /> : <ShieldAlert className="mt-px h-4 w-4 shrink-0" />}
              <span>
                {pane.integrity.data.verified
                  ? `Version ${pane.integrity.data.version} verified: the stored bytes still hash to the recorded checksum.`
                  : `Version ${pane.integrity.data.version} FAILED: the stored bytes no longer match the recorded checksum. Investigate before relying on this document.`}
                <span className="mt-1 block break-all font-mono text-[10.5px] opacity-80">{pane.integrity.data.checksum_sha256}</span>
              </span>
            </div>
          ) : null}
        </>
      )}

      {active === "classification" && (
        <>
          <DrawerFacts items={[{ label: "Filed as", value: <ClassificationBadge value={doc.classification} /> }]} />
          {pane.classification?.error && <Unavailable message={pane.classification.error.message} />}
          {pane.classification?.data && pane.classification.data.length === 0 && (
            <DrawerNote>No classification review is recorded. The label above is the one the document was filed with, and has not been confirmed.</DrawerNote>
          )}
          {pane.classification?.data && pane.classification.data.length > 0 && (
            <Rows>
              {pane.classification.data.map((c) => (
                <li key={c.classification_id} className="py-2.5">
                  <p className="text-[12.5px] font-semibold text-navy-950 dark:text-slate-100">
                    {c.classification_value.charAt(0) + c.classification_value.slice(1).toLowerCase()}{" "}
                    <span className="font-normal text-slate-500 dark:text-slate-400">· {statusLabel(c.status)}</span>
                  </p>
                  <p className="text-[11.5px] text-slate-500 dark:text-slate-400">
                    {statusLabel(c.source)} · proposed {fmtDate(c.proposed_at)}
                    {c.confirmed_at ? ` · confirmed ${fmtDate(c.confirmed_at)}` : ""}
                  </p>
                </li>
              ))}
            </Rows>
          )}
        </>
      )}
    </DetailDrawer>
  );
}
