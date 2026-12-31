// The open record of a register: its facts, its sub-lists and the commands that act on it. Opened and closed by the
// URL (?open=<id>), so it is a link away from the table and needs no client state of its own.

import Link from "next/link";
import { X } from "lucide-react";
import { Badge } from "@/components/ui";
import { CommandPanel, type SubOption } from "./CommandPanel";
import { commandsFor, type RegisterKind } from "@/lib/register-commands";
import type { RecordDetail } from "@/lib/api/legal-registers";

const words = (s: string): string => s.toLowerCase().replace(/_/g, " ").replace(/^./, (c) => c.toUpperCase());

function Shell({ title, status, closeHref, children }: { title: string; status?: string; closeHref: string; children: React.ReactNode }) {
  return (
    <section aria-label={title} className="rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
      <header className="flex items-start justify-between gap-3 border-b border-slate-100 px-5 py-3.5 dark:border-slate-800">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="text-[14px] font-semibold text-navy-950 dark:text-slate-100">{title}</h2>
          {status && <Badge tone="neutral">{words(status)}</Badge>}
        </div>
        <Link href={closeHref} aria-label="Close" className="rounded-md p-1 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800">
          <X className="h-4 w-4" />
        </Link>
      </header>
      {children}
    </section>
  );
}

/** The commands that apply to the record as it stands, or a plain statement that none do. */
function Actions({ status, commands, recordId, entityId, correlationId, subOptions, rowVersion, chainVersion }: { status: string; commands: ReturnType<typeof commandsFor>; recordId: string; entityId: string; correlationId: string; subOptions?: Record<string, SubOption[]>; rowVersion?: number; chainVersion?: number }) {
  if (commands.length === 0) {
    return <p className="text-[12.5px] text-slate-500">No further action applies: this record is {words(status).toLowerCase()}.</p>;
  }
  return <CommandPanel commands={commands} recordId={recordId} entityId={entityId} correlationId={correlationId} subOptions={subOptions} rowVersion={rowVersion} chainVersion={chainVersion} />;
}

export function RecordDrawer({ detail, closeHref, entityId, correlationId }: { detail: RecordDetail; closeHref: string; entityId: string; correlationId: string }) {
  const subOptions: Record<string, SubOption[]> = {};
  const unreadable = new Set<string>();
  for (const sec of detail.sections) {
    // A section can serve more than one command (a fee can be paid or waived).
    for (const key of [sec.subCommand ?? []].flat()) {
      subOptions[key] = sec.items.filter((i) => i.actionable).map((i) => ({ value: i.id, label: i.title }));
      if (sec.error) unreadable.add(key);
    }
  }
  // A command that acts on one item of a list (complete a deadline, revoke a grant) is offered only when the list has
  // an item it can act on. If the list could not be read we cannot tell, so the command stays and the service decides.
  const commands = commandsFor(detail.kind, detail.status).filter((c) => !c.needsSub || unreadable.has(c.key) || (subOptions[c.key]?.length ?? 0) > 0);
  return (
    <Shell title={detail.title} status={detail.status} closeHref={closeHref}>
      <div className="grid gap-6 p-5 lg:grid-cols-[1fr_22rem]">
        <div className="space-y-5">
          <dl className="grid grid-cols-2 gap-x-6 gap-y-2 text-[12.5px] sm:grid-cols-3">
            {detail.facts.map(([k, v]) => (
              <div key={k}>
                <dt className="text-slate-500">{k}</dt>
                <dd className="font-medium text-slate-800 dark:text-slate-200">{v.includes("_") ? words(v) : v}</dd>
              </div>
            ))}
          </dl>
          {detail.sections.map((sec) => (
            <div key={sec.label}>
              <h3 className="mb-1.5 text-[12px] font-semibold uppercase tracking-wide text-slate-500">{sec.label}</h3>
              {sec.error ? (
                <p className="rounded-lg border border-amber-200 bg-amber-50/70 px-3 py-2 text-[12.5px] text-amber-900 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200">
                  Could not be read. {sec.error}
                </p>
              ) : sec.items.length === 0 ? (
                <p className="text-[12.5px] text-slate-500">None recorded.</p>
              ) : (
                <ul className="divide-y divide-slate-100 rounded-lg border border-slate-100 dark:divide-slate-800 dark:border-slate-800">
                  {sec.items.map((i) => (
                    <li key={i.id} className="flex items-start justify-between gap-3 px-3 py-2 text-[12.5px]">
                      <div>
                        <p className="font-medium text-slate-800 dark:text-slate-200">{i.title}</p>
                        {i.lines.length > 0 && <p className="text-slate-500">{i.lines.join(" · ")}</p>}
                      </div>
                      {i.status && <Badge tone="neutral" className="shrink-0">{words(i.status)}</Badge>}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          ))}
        </div>
        <div className="border-t border-slate-100 pt-5 lg:border-l lg:border-t-0 lg:pl-6 lg:pt-0 dark:border-slate-800">
          <h3 className="mb-3 text-[12px] font-semibold uppercase tracking-wide text-slate-500">Act on this record</h3>
          <Actions status={detail.status} commands={commands} recordId={detail.id} entityId={entityId} correlationId={correlationId} subOptions={subOptions} rowVersion={detail.rowVersion} chainVersion={detail.chainVersion} />
        </div>
      </div>
    </Shell>
  );
}

/** Officers have no detail read: the drawer shows what the list already carries, plus the appointment commands. */
export function OfficerDrawer({ title, status, facts, closeHref, id, entityId, correlationId, kind = "officer", heading = "Act on this appointment", rowVersion }: { title: string; status: string; facts: [string, string][]; closeHref: string; id: string; entityId: string; correlationId: string; kind?: RegisterKind; heading?: string; rowVersion?: number }) {
  return (
    <Shell title={title} status={status} closeHref={closeHref}>
      <div className="grid gap-6 p-5 lg:grid-cols-[1fr_22rem]">
        <dl className="grid grid-cols-2 gap-x-6 gap-y-2 text-[12.5px] sm:grid-cols-3">
          {facts.map(([k, v]) => (
            <div key={k}>
              <dt className="text-slate-500">{k}</dt>
              <dd className="font-medium text-slate-800 dark:text-slate-200">{v}</dd>
            </div>
          ))}
        </dl>
        <div className="border-t border-slate-100 pt-5 lg:border-l lg:border-t-0 lg:pl-6 lg:pt-0 dark:border-slate-800">
          <h3 className="mb-3 text-[12px] font-semibold uppercase tracking-wide text-slate-500">{heading}</h3>
          <Actions status={status} commands={commandsFor(kind, status)} recordId={id} entityId={entityId} correlationId={correlationId} rowVersion={rowVersion} />
        </div>
      </div>
    </Shell>
  );
}
