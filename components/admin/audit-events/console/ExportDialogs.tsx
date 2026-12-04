// The evidence-export dialogs for the Audit Events console. Each opens over the
// page, sends one Server Action and reports what the service decided, through the
// same ActionDialog every console uses (step-up retry, result in words). The
// service, not these dialogs, enforces that a different person approves.

import type { ReactNode } from "react";
import { Archive, CheckCheck, Download, EyeOff, Hammer, PackageCheck, Send, Undo2 } from "lucide-react";
import { ActionDialog } from "@/components/admin/authorization/kit/ActionDialog";
import { Field, FieldGrid, SelectField, TextArea } from "@/components/admin/authorization/ui";
import { exportCommandAction, redactExportAction, requestExportAction, sealArchiveAction } from "@/app/admin/audit-events/actions";
import { COMMAND_LABEL, type ArchiveRow, type AuditExport, type ExportCommand } from "@/lib/api/export-summary";
import { formatDate } from "@/lib/format";

const ICON = "h-4 w-4";

function archiveLabel(a: ArchiveRow): string {
  return `…${a.archive_id.slice(-8)} · events ${a.from_sequence}–${a.to_sequence} (${a.event_count}) · ${formatDate(a.created_at)}`;
}

export function RequestExportDialog({ legalEntityId, archives }: { legalEntityId: string; archives: ArchiveRow[] | null }) {
  const first = archives && archives.length === 0 ? "No archive yet: seal one first" : "Choose…";
  const options = [["", first] as const, ...(archives ?? []).map((a) => [a.archive_id, archiveLabel(a)] as const)];
  return (
    <ActionDialog
      label="Request evidence export"
      icon={<Download className={ICON} />}
      tone="accent"
      variant="drawer"
      title="Request an evidence export"
      description="Asks for a sealed archive to be packaged for delivery. Nothing is built until a different person approves it."
      action={requestExportAction}
      hidden={{ idempotency_key: crypto.randomUUID() }}
      submitLabel="Request export"
    >
      <FieldGrid>
        <Field name="legal_entity_id" label="Company (legal entity)" defaultValue={legalEntityId} className="sm:col-span-2" />
        <SelectField name="archive_id" label="Archive" defaultValue="" options={options} className="sm:col-span-2" />
        <TextArea name="purpose" label="Purpose" hint="Why this evidence is needed. It is kept with the request." className="sm:col-span-2" />
      </FieldGrid>
    </ActionDialog>
  );
}

export function SealArchiveDialog() {
  return (
    <ActionDialog
      label="Seal archive"
      icon={<Archive className={ICON} />}
      tone="secondary"
      variant="drawer"
      title="Seal a range of events as an archive"
      description="Checks the hash chain across the range and records a permanent digest over it. If the chain is broken anywhere in the range, no archive is made."
      action={sealArchiveAction}
      hidden={{ idempotency_key: crypto.randomUUID() }}
      submitLabel="Seal archive"
    >
      <FieldGrid>
        <Field name="from_sequence" label="First event number" type="number" min={1} />
        <Field name="to_sequence" label="Last event number" type="number" min={1} />
      </FieldGrid>
    </ActionDialog>
  );
}

const STEP_ICON: Record<ExportCommand, ReactNode> = {
  approve: <CheckCheck className={ICON} />,
  build: <Hammer className={ICON} />,
  seal: <PackageCheck className={ICON} />,
  deliver: <Send className={ICON} />,
  revoke: <Undo2 className={ICON} />,
};

const STEP_TEXT: Record<ExportCommand, { title: string; description: string }> = {
  approve: { title: "Approve this export", description: "Your approval is recorded against your name. Once approved, the package can be built." },
  build: { title: "Build the package", description: "Reads the archive from the audit store and records its digest. If the archive cannot be read, the export fails and nothing is sealed." },
  seal: { title: "Seal the package", description: "Fixes the package and records a seal digest over it. A sealed package cannot be changed." },
  deliver: { title: "Deliver the package", description: "Records who receives it and how. The recipient must hold permission to receive exports." },
  revoke: { title: "Revoke the package", description: "Withdraws a sealed or delivered package. This is final and the reason is kept." },
};

/** One lifecycle step for one export, conditional on the version on screen. */
export function ExportStepDialog({ exp, command, tone = "primary" }: { exp: AuditExport; command: ExportCommand; tone?: "primary" | "accent" | "danger" | "secondary" }) {
  const text = STEP_TEXT[command];
  const form = command === "deliver" || command === "revoke";
  return (
    <ActionDialog
      label={COMMAND_LABEL[command]}
      icon={STEP_ICON[command]}
      tone={tone}
      size="sm"
      variant={form ? "drawer" : "modal"}
      title={text.title}
      description={text.description}
      action={exportCommandAction}
      hidden={{ id: exp.export_id, command, version: exp.version }}
      submitLabel={COMMAND_LABEL[command]}
    >
      {command === "deliver" && (
        <FieldGrid>
          <Field name="delivered_to_principal_id" label="Delivered to (person ID)" defaultValue={exp.requested_by_principal_id} className="sm:col-span-2" />
          <Field name="delivery_channel" label="How" placeholder="e.g. secure portal" className="sm:col-span-2" />
        </FieldGrid>
      )}
      {command === "revoke" && (
        <FieldGrid>
          <TextArea name="reason" label="Reason" className="sm:col-span-2" />
        </FieldGrid>
      )}
    </ActionDialog>
  );
}

/** Hold a field or scope back from the package. Open only until the package is sealed. */
export function RedactDialog({ exp }: { exp: AuditExport }) {
  return (
    <ActionDialog
      label="Record redaction"
      icon={<EyeOff className={ICON} />}
      tone="secondary"
      size="sm"
      variant="drawer"
      title="Hold something back from this package"
      description="Records that a field or scope is left out of the package, and why. The decision is kept with the export and cannot be removed. It is only possible before the package is sealed."
      action={redactExportAction}
      hidden={{ id: exp.export_id, version: exp.version }}
      submitLabel="Record redaction"
    >
      <FieldGrid>
        <Field name="field_or_scope" label="Field or scope" placeholder="e.g. actor email addresses" className="sm:col-span-2" />
        <TextArea name="reason" label="Reason" className="sm:col-span-2" />
      </FieldGrid>
    </ActionDialog>
  );
}
