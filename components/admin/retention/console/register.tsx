// The registers: legal holds and retention rules. Every control is a link or a
// GET form, so the filtered view is the URL and the page keeps no client state.

import Link from "next/link";
import { Badge } from "@/components/ui";
import { RegisterPager, RegisterTable, RegisterToolbar, TwoLine, type RegisterRowView } from "@/components/admin/console";
import { retentionWindow, type LegalHold, type RetentionPolicy } from "@/lib/api/retention";
import { BASE, fmtDate, href, isFiltered, scopeName, type Query } from "./data";

export function HoldStatusBadge({ status }: { status: LegalHold["hold_status"] }) {
  return (
    <Badge tone={status === "ACTIVE" ? "warning" : "neutral"} className="w-fit">
      {status === "ACTIVE" ? "Active" : "Released"}
    </Badge>
  );
}

export function RuleStatusBadge({ status }: { status: RetentionPolicy["policy_status"] }) {
  return (
    <Badge tone={status === "ACTIVE" ? "success" : "neutral"} className="w-fit">
      {status === "ACTIVE" ? "Active" : status === "SUPERSEDED" ? "Superseded" : "Retired"}
    </Badge>
  );
}

export function openHref(query: Query, id: string): string {
  return href(query, { id, pane: undefined, drawer: undefined });
}

export function RegisterFilters({ query, classes, statuses }: { query: Query; classes: string[]; statuses: readonly (readonly [string, string])[] }) {
  const keep: Record<string, string> = {};
  for (const k of ["tab", "size"] as const) if (query[k]) keep[k] = query[k]!;
  return (
    <RegisterToolbar
      action={BASE}
      keep={keep}
      search={{ name: "q", value: query.q ?? "", placeholder: "Search matter, authority, class or ID" }}
      filters={[
        { name: "status", allLabel: "Any status", options: statuses, value: query.status ?? "" },
        { name: "class", allLabel: "All record classes", options: classes.map((c) => [c, c] as const), value: query.class ?? "" },
      ]}
      clearHref={isFiltered(query) ? href({ tab: query.tab }) : undefined}
    />
  );
}

export function HoldTable({ rows, query, selectedId }: { rows: LegalHold[]; query: Query; selectedId: string | undefined }) {
  const view: RegisterRowView[] = rows.map((h) => {
    const open = openHref(query, h.legal_hold_id);
    return {
      key: h.legal_hold_id,
      href: open,
      selected: h.legal_hold_id === selectedId,
      cells: [
        <Link key="m" href={open} scroll={false} className="block hover:underline">
          <TwoLine primary={h.scope_description} secondary={h.authority} />
        </Link>,
        <span key="c" className="whitespace-nowrap">
          {h.record_class ?? "All classes"}
        </span>,
        <span key="s" className="whitespace-nowrap">
          {scopeName(h.tenant_id)}
        </span>,
        <span key="u" className="whitespace-nowrap">
          {h.custodians_objects?.length ? h.custodians_objects.length : "—"}
        </span>,
        <HoldStatusBadge key="t" status={h.hold_status} />,
        <span key="d" className="whitespace-nowrap">
          {fmtDate(h.started_at)}
        </span>,
      ],
    };
  });
  return (
    <RegisterTable
      columns={[{ label: "Matter / authority" }, { label: "Record class" }, { label: "Scope" }, { label: "Custodians" }, { label: "Status" }, { label: "Engaged" }]}
      rows={view}
      empty={isFiltered(query) ? "No legal hold matches these filters." : "No legal hold has been engaged. Use Engage legal hold to freeze records under an authority's order."}
    />
  );
}

export function RuleTable({ rows, query, selectedId }: { rows: RetentionPolicy[]; query: Query; selectedId: string | undefined }) {
  const view: RegisterRowView[] = rows.map((p) => {
    const open = openHref(query, p.retention_policy_id);
    return {
      key: p.retention_policy_id,
      href: open,
      selected: p.retention_policy_id === selectedId,
      cells: [
        <Link key="c" href={open} scroll={false} className="block hover:underline">
          <TwoLine primary={p.record_class} secondary={p.legal_regulatory_basis} />
        </Link>,
        <span key="j" className="whitespace-nowrap">
          {p.jurisdiction_code ?? "Any"}
        </span>,
        <span key="w" className="whitespace-nowrap">
          {retentionWindow(p)}
        </span>,
        <span key="s" className="whitespace-nowrap">
          {scopeName(p.tenant_id)}
        </span>,
        <RuleStatusBadge key="t" status={p.policy_status} />,
        <span key="d" className="whitespace-nowrap">
          {fmtDate(p.effective_from)}
        </span>,
      ],
    };
  });
  return (
    <RegisterTable
      columns={[{ label: "Record class / basis" }, { label: "Jurisdiction" }, { label: "Retention" }, { label: "Scope" }, { label: "Status" }, { label: "Effective from" }]}
      rows={view}
      empty={isFiltered(query) ? "No retention rule matches these filters." : "No retention rule is recorded. Use Record rule to set how long a class of record is kept."}
    />
  );
}

export function RegisterPage({ query, page, size, total, noun }: { query: Query; page: number; size: number; total: number; noun: string }) {
  return (
    <RegisterPager
      page={page}
      pageSize={size}
      total={total}
      noun={noun}
      hrefFor={(p) => href(query, { page: p <= 1 ? undefined : String(p), id: undefined })}
    />
  );
}
