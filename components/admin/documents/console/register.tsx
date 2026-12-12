// The document register: toolbar, table and pager. Every control is a link or a
// GET form, so the filtered view is the URL and the page keeps no client state.

import Link from "next/link";
import { Badge } from "@/components/ui";
import { RegisterPager, RegisterTable, RegisterToolbar, TwoLine, type RegisterRowView } from "@/components/admin/console";
import { statusLabel } from "@/lib/api/document-summary";
import { CLASSIFICATIONS, type Classification, type VaultDocument } from "@/lib/api/documents";
import { BASE, fmtDate, href, isFiltered, shortId, type Query } from "./data";

const CLASS_TONE = { RESTRICTED: "danger", CONFIDENTIAL: "warning", INTERNAL: "info", PUBLIC: "neutral" } as const;

export function ClassificationBadge({ value }: { value: Classification }) {
  return (
    <Badge tone={CLASS_TONE[value]} className="w-fit">
      {value.charAt(0) + value.slice(1).toLowerCase()}
    </Badge>
  );
}

export function StatusBadge({ status }: { status: VaultDocument["status"] | string }) {
  return (
    <Badge tone={status === "ACTIVE" ? "success" : status === "PURGE_PENDING" ? "warning" : "neutral"} className="w-fit">
      {statusLabel(status)}
    </Badge>
  );
}

export function openHref(query: Query, id: string): string {
  return href(query, { id, pane: undefined, verify: undefined, drawer: undefined });
}

export function DocumentToolbar({ query, statuses }: { query: Query; statuses: string[] }) {
  const keep: Record<string, string> = {};
  if (query.size) keep.size = query.size;
  return (
    <RegisterToolbar
      action={BASE}
      keep={keep}
      search={{ name: "q", value: query.q ?? "", placeholder: "Search title, document ID or retention policy" }}
      filters={[
        {
          name: "class",
          allLabel: "All classifications",
          options: CLASSIFICATIONS.map((c) => [c, c.charAt(0) + c.slice(1).toLowerCase()] as const),
          value: query.class ?? "",
        },
        { name: "status", allLabel: "Any status", options: statuses.map((s) => [s, statusLabel(s)] as const), value: query.status ?? "" },
      ]}
      clearHref={isFiltered(query) ? BASE : undefined}
    />
  );
}

export function DocumentTable({ rows, query, selectedId }: { rows: VaultDocument[]; query: Query; selectedId: string | undefined }) {
  const view: RegisterRowView[] = rows.map((d) => {
    const open = openHref(query, d.document_id);
    return {
      key: d.document_id,
      href: open,
      selected: d.document_id === selectedId,
      cells: [
        <Link key="t" href={open} scroll={false} className="block hover:underline">
          <TwoLine primary={d.title} secondary={shortId(d.document_id)} />
        </Link>,
        <ClassificationBadge key="c" value={d.classification} />,
        <span key="v" className="whitespace-nowrap tabular-nums">
          v{d.current_version}
        </span>,
        <StatusBadge key="s" status={d.status} />,
        <span key="r" className="whitespace-nowrap">
          {d.retention_policy || "—"}
        </span>,
        <span key="d" className="whitespace-nowrap">
          {fmtDate(d.created_at)}
        </span>,
      ],
    };
  });
  return (
    <RegisterTable
      columns={[{ label: "Document" }, { label: "Classification" }, { label: "Version" }, { label: "Status" }, { label: "Retention" }, { label: "Filed" }]}
      rows={view}
      empty={isFiltered(query) ? "No document matches these filters." : "No document is filed for this legal entity. Use Upload document to file the first one."}
    />
  );
}

export function DocumentPager({ query, page, size, total }: { query: Query; page: number; size: number; total: number }) {
  return (
    <RegisterPager
      page={page}
      pageSize={size}
      total={total}
      noun="documents"
      hrefFor={(p) => href(query, { page: p <= 1 ? undefined : String(p), id: undefined })}
    />
  );
}
