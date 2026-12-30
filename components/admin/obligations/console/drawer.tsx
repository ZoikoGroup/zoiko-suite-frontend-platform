// The Obligation Details card: the mock's right-hand column, from the panels
// down to the register's foot. Facts are the stored record; Next Action is
// derived from its state; Linked Controls are the live control links; Evidence
// counts the evidence references the obligation and its clocks carry.

import Link from "next/link";
import type { ReactNode } from "react";
import {
  CalendarCheck2,
  CalendarDays,
  Clock3,
  ExternalLink,
  FileText,
  Layers,
  MapPin,
  Paperclip,
  ScrollText,
  TriangleAlert,
  UserRound,
  X,
} from "lucide-react";
import { Card } from "@/components/ui";
import { cn } from "@/lib/utils";
import { formatDate } from "@/lib/format";
import type { ControlLink } from "@/lib/api/obligations";
import { SOURCE_LABEL, STATE_LABEL, nextAction, sourceHref, sourceTypeLabel, type Row } from "./model";
import { BASE, href, type Query, type Read } from "./data";
import { StateChip } from "./overview";
import { RequestReviewPanel, type OpenReview } from "./forms";

function Fact({ icon, label, children, tone }: { icon: ReactNode; label: string; children: ReactNode; tone?: string }) {
  return (
    <div className="grid grid-cols-[1.25rem_7.4rem_minmax(0,1fr)] items-start gap-2 border-b border-slate-100 py-2 last:border-0 dark:border-slate-800">
      <span className="mt-0.5 text-navy-950/70 dark:text-slate-400">{icon}</span>
      <span className="text-[13px] text-navy-950 dark:text-slate-300">{label}:</span>
      <span className={cn("min-w-0 break-words text-[13px] font-medium text-navy-950 dark:text-slate-100", tone)}>{children}</span>
    </div>
  );
}

const STATE_TEXT: Record<Row["state"], string> = {
  overdue: "text-rose-600 dark:text-rose-400",
  due: "text-amber-600 dark:text-amber-400",
  review: "text-blue-600 dark:text-blue-300",
  track: "text-emerald-600 dark:text-emerald-400",
  closed: "text-slate-600 dark:text-slate-300",
};

export function DetailsCard({
  row,
  links,
  reviewer,
  query,
  people,
  viewer,
}: {
  row: Row;
  links: Read<ControlLink[]>;
  reviewer: string | null;
  query: Query;
  people: { value: string; label: string }[];
  viewer: string;
}) {
  const close = href(query, { id: undefined, pane: undefined, drawer: "closed" });
  const src = sourceHref(row);
  const reviewing = query.pane === "review" && !row.archived;
  const live = links.data ?? [];
  // A review still waiting (Request Review in workflow-svc): the card offers
  // no second one while it is open.
  const first = row.reviews.find((w) => w.workflow_type === "OBLIGATION_REVIEW");
  const requested = first ? (first.started_at ?? first.created_at ?? null) : null;
  const openReview: OpenReview | null = first
    ? { reviewer, requestedOn: requested ? formatDate(requested.slice(0, 10)) : null, reference: first.workflow_instance_id }
    : null;
  return (
    <Card className="flex h-full min-h-0 flex-col p-0" data-testid="ob-details">
      <div className="flex items-center justify-between px-4 pt-4">
        <h2 className="text-[17px] font-bold tracking-tight text-navy-950 dark:text-slate-100">Obligation Details</h2>
        <Link href={close} scroll={false} aria-label="Close details" className="rounded-md p-1 text-navy-950 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800">
          <X className="h-5 w-5" />
        </Link>
      </div>
      <div className="mt-3 border-t border-slate-100 px-4 pt-4 dark:border-slate-800">
        <div className="flex items-start justify-between gap-2">
          <p className="text-[20px] font-bold leading-tight tracking-tight text-navy-950 dark:text-white" title={row.id}>{row.code}</p>
          <StateChip state={row.state} />
        </div>
        <p className={cn("mt-2 text-[17px] font-bold leading-snug", row.untitled ? "italic text-slate-500" : "text-navy-950 dark:text-slate-100")}>{row.title}</p>
        {row.description && <p className="mt-1.5 text-[13px] leading-relaxed text-navy-950/80 dark:text-slate-400">{row.description}</p>}
      </div>

      <div className="mt-3 px-4">
        <Fact icon={<FileText className="h-4 w-4" />} label="Source">{SOURCE_LABEL[row.group]}</Fact>
        <Fact icon={<ScrollText className="h-4 w-4" />} label="Source Document">
          {src ? (
            <Link href={src} className="inline-flex items-start gap-1 text-blue-600 hover:underline dark:text-blue-300" title={`${sourceTypeLabel(row.sourceType)} ${row.sourceId}`}>
              <span>{row.sourceRef}</span>
              <ExternalLink className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            </Link>
          ) : (
            <span title={`${sourceTypeLabel(row.sourceType)} ${row.sourceId}`}>{row.sourceRef}</span>
          )}
        </Fact>
        <Fact icon={<UserRound className="h-4 w-4" />} label="Owner">
          <span title={row.owner ?? undefined}>{row.ownerName}</span>
          {row.owner && <span className="block text-[11.5px] font-normal text-slate-500">{row.func}</span>}
        </Fact>
        <Fact icon={<MapPin className="h-4 w-4" />} label="Jurisdiction">
          <span title={row.jurisdictionName}>{row.jurisdictionCode === "—" ? row.jurisdictionName : `${row.jurisdictionName} (${row.jurisdictionCode})`}</span>
        </Fact>
        <Fact icon={<CalendarDays className="h-4 w-4" />} label="Due Date">{formatDate(row.dueDate.slice(0, 10))}</Fact>
        <Fact icon={<TriangleAlert className="h-4 w-4" />} label="Status" tone={STATE_TEXT[row.state]}>
          {STATE_LABEL[row.state]}
          <span className="block text-[11.5px] font-normal text-slate-500" title="Stored status in obligations-svc">{row.status.replace(/_/g, " ")}</span>
        </Fact>
        <Fact icon={<CalendarCheck2 className="h-4 w-4" />} label="Next Action">{nextAction(row, reviewer, (iso) => formatDate(iso.slice(0, 10)))}</Fact>
      </div>

      <div className="mt-2 border-t border-slate-100 px-4 pt-1 dark:border-slate-800">
        <Fact icon={<Layers className="h-4 w-4" />} label="Linked Controls">
          {links.error ? (
            <span className="font-normal text-amber-700 dark:text-amber-300" title={links.error.message}>Could not be read</span>
          ) : live.length === 0 ? (
            <span className="font-normal text-slate-500">None linked</span>
          ) : (
            <span className="flex flex-wrap gap-x-1">
              {live.map((l, i) => (
                <span key={l.link_id}>
                  <Link href={`/admin/policies?q=${encodeURIComponent(l.control_ref)}`} title={l.control_title ?? l.control_ref} className="text-blue-600 hover:underline dark:text-blue-300">
                    {l.control_ref}
                  </Link>
                  {i < live.length - 1 ? "," : ""}
                </span>
              ))}
            </span>
          )}
        </Fact>
        <Fact icon={<Paperclip className="h-4 w-4" />} label="Evidence">
          {row.evidence.length === 0 ? (
            <span className="font-normal text-slate-500">None recorded</span>
          ) : (
            <Link href={`${BASE}/${row.id}?tab=history#evidence`} className="text-blue-600 hover:underline dark:text-blue-300">
              {row.evidence.length} item{row.evidence.length === 1 ? "" : "s"}
            </Link>
          )}
        </Fact>
      </div>

      <div className="mt-auto px-4 pb-4 pt-4">
        {reviewing ? (
          <RequestReviewPanel
            obligationId={row.id}
            entityId={row.entityId}
            people={people}
            viewer={viewer}
            closeHref={href(query, { pane: undefined })}
            open={openReview}
          />
        ) : (
          <div className="grid grid-cols-2 gap-2.5">
            <Link
              href={`${BASE}/${row.id}`}
              className="inline-flex h-11 items-center justify-center gap-1.5 whitespace-nowrap rounded-lg border border-navy-900 bg-white px-2 text-[13.5px] font-medium text-navy-950 hover:bg-slate-50 dark:border-slate-500 dark:bg-slate-900 dark:text-slate-100 dark:hover:bg-slate-800"
            >
              Open Full Record
              <ExternalLink className="h-4 w-4" />
            </Link>
            {row.archived ? (
              <span className="inline-flex h-11 items-center justify-center rounded-lg bg-slate-100 px-3 text-center text-[12.5px] text-slate-500 dark:bg-slate-800" title="A closed obligation needs no review">
                Closed — no review
              </span>
            ) : openReview ? (
              <span
                className="inline-flex h-11 items-center justify-center gap-1.5 rounded-lg bg-amber-50 px-2 text-center text-[13px] font-medium text-amber-800 ring-1 ring-amber-200 dark:bg-amber-500/10 dark:text-amber-200 dark:ring-amber-500/30"
                title={`Waiting${openReview.reviewer ? ` on ${openReview.reviewer}` : ""}${openReview.requestedOn ? ` since ${openReview.requestedOn}` : ""} · ${openReview.reference}`}
                data-testid="ob-review-pending"
              >
                <Clock3 className="h-4 w-4" aria-hidden />
                Review pending
              </span>
            ) : (
              <Link
                href={href(query, { id: row.id, pane: "review", drawer: undefined })}
                scroll={false}
                className="inline-flex h-11 items-center justify-center whitespace-nowrap rounded-lg bg-gold-500 px-2 text-[13.5px] font-medium text-white shadow-sm shadow-gold-600/20 hover:bg-gold-600"
              >
                Request Review
              </Link>
            )}
          </div>
        )}
      </div>
    </Card>
  );
}

export function MissingCard({ query }: { query: Query }) {
  return (
    <Card className="p-5 text-[13px] text-slate-600 dark:text-slate-300">
      <p className="font-semibold text-navy-950 dark:text-slate-100">Obligation Details</p>
      <p className="mt-2">That obligation is not in the register you can read: it may belong to a legal entity you have no read grant on, or the link is stale.</p>
      <Link href={href(query, { id: undefined, pane: undefined, drawer: "closed" })} scroll={false} className="mt-3 inline-block font-medium text-navy-600 hover:underline">
        Close
      </Link>
    </Card>
  );
}
