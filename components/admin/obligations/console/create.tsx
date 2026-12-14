// The Add Obligation panel the gold header button opens (?new=1): a real
// obligations-svc write through the console's Server Action, plus one
// policy-svc-confirmed link per chosen control.

import Link from "next/link";
import { X } from "lucide-react";
import { Card } from "@/components/ui";
import { OBLIGATION_TYPES, RESPONSIBLE_FUNCTIONS, SEVERITY_LEVELS } from "@/lib/api/obligations";
import { AddObligationForm } from "./forms";
import { href, type ConsoleData, type Query } from "./data";

const SOURCE_TYPES = [
  { value: "JURISDICTION_RULE", label: "Regulation (jurisdiction rule)" },
  { value: "FILING_RULE", label: "Filing rule" },
  { value: "CONTRACT_CLAUSE", label: "Contract clause" },
  { value: "POLICY_MANDATE", label: "Internal policy mandate" },
  { value: "BOARD_RESOLUTION", label: "Board resolution (other)" },
];

export function AddObligationPanel({ data, query, defaultEntity }: { data: ConsoleData; query: Query; defaultEntity?: string }) {
  if (query.new !== "1") return null;
  const entities = [...data.entities.values()]
    .map((e) => ({ value: e.legal_entity_id, label: e.trading_name || e.legal_name }))
    .sort((a, b) => a.label.localeCompare(b.label));
  const jurisdictions = [...data.jurisdictions.values()]
    .filter((j) => j.active_flag)
    .map((j) => ({ value: j.jurisdiction_id, label: `${j.jurisdiction_code} — ${j.jurisdiction_name}` }))
    .sort((a, b) => a.label.localeCompare(b.label));
  return (
    <Card className="p-5" data-testid="ob-add-panel">
      <div className="mb-4 flex items-start justify-between gap-3">
        <div>
          <h2 className="text-[17px] font-bold tracking-tight text-navy-950 dark:text-slate-100">Add Obligation</h2>
          <p className="mt-0.5 text-[12.5px] text-slate-500 dark:text-slate-400">
            Bound to a legal entity and a jurisdiction, traceable to its source document. obligations-svc validates the jurisdiction and the entity before it records anything.
          </p>
        </div>
        <Link href={href(query, { new: undefined })} scroll={false} aria-label="Close" className="rounded-md p-1 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800">
          <X className="h-5 w-5" />
        </Link>
      </div>
      <AddObligationForm
        o={{
          entities,
          jurisdictions,
          people: data.people.map((p) => ({ value: p.id, label: p.name })),
          controls: data.controls.map((c) => ({ value: c.control_ref, label: `${c.control_ref} — ${c.title}` })),
          defaultEntity,
          minDate: new Date(data.asOf).toISOString().slice(0, 10),
          sourceTypes: SOURCE_TYPES,
          types: OBLIGATION_TYPES.map((t) => ({ value: t, label: t.charAt(0) + t.slice(1).toLowerCase().replace(/_/g, " ") })),
          severities: [...SEVERITY_LEVELS],
          functions: [...RESPONSIBLE_FUNCTIONS, "Procurement"],
        }}
      />
    </Card>
  );
}
