// Inspectors for one legal hold (summary, release) and one retention rule.

import { Scale, Snowflake } from "lucide-react";
import { DetailDrawer, DrawerFacts, DrawerNote } from "@/components/admin/console";
import { CopyableId } from "@/components/admin/shared/CopyableId";
import { ReleaseHoldForm } from "@/components/admin/retention/RetentionForms";
import { retentionWindow, type LegalHold, type RetentionPolicy } from "@/lib/api/retention";
import { fmtDate, href, scopeName, type Query } from "./data";

const who = (id: string | null | undefined) => (id ? (id.length > 12 ? `${id.slice(0, 8)}…` : id) : "—");

export function HoldDrawer({ hold, query, correlationId }: { hold: LegalHold; query: Query; correlationId: string }) {
  const closeHref = href(query, { id: undefined, pane: undefined, drawer: "closed" });
  const active = hold.hold_status === "ACTIVE";
  const pane = query.pane === "release" && active ? "release" : "summary";
  const base = { ...query, id: hold.legal_hold_id };

  return (
    <DetailDrawer
      heading="Legal hold"
      closeHref={closeHref}
      icon={Snowflake}
      title={hold.scope_description}
      subtitle={hold.authority}
      status={{ label: active ? "Active" : "Released", tone: active ? "warning" : "neutral" }}
      panes={[
        { key: "summary", label: "Summary", href: href(base, { pane: undefined }) },
        ...(active ? [{ key: "release", label: "Release", href: href(base, { pane: "release" }) }] : []),
      ]}
      activePane={pane}
    >
      {pane === "summary" && (
        <>
          {active && <DrawerNote>While this hold is active, no deletion, export or migration of the records it covers is allowed, whatever a retention rule says.</DrawerNote>}
          <DrawerFacts
            items={[
              { label: "Hold ID", value: <CopyableId value={hold.legal_hold_id} label={hold.legal_hold_id} className="max-w-48 truncate" /> },
              { label: "Authority", value: hold.authority },
              { label: "Record class", value: hold.record_class ?? "All classes" },
              { label: "Scope", value: scopeName(hold.tenant_id) },
              { label: "Entity reference", value: hold.entity_ref ?? "—" },
              { label: "Custodians", value: hold.custodians_objects?.length ? hold.custodians_objects.join(", ") : "—" },
              { label: "Engaged", value: fmtDate(hold.started_at) },
              { label: "Engaged by", value: who(hold.created_by_principal_id) },
              ...(active
                ? []
                : [
                    { label: "Released", value: fmtDate(hold.released_at) },
                    { label: "Released by", value: who(hold.released_by_principal_id) },
                    { label: "Release approved by", value: who(hold.release_approved_by_principal_id) },
                  ]),
            ]}
          />
        </>
      )}
      {pane === "release" && (
        <>
          <DrawerNote>
            Releasing unblocks deletion of the records this hold froze. The approver must be a different person from you: the service refuses a release you approve
            yourself.
          </DrawerNote>
          <div className="mt-3">
            <ReleaseHoldForm activeHolds={[hold]} principalId="" correlationId={correlationId} />
          </div>
        </>
      )}
    </DetailDrawer>
  );
}

export function RuleDrawer({ rule, query }: { rule: RetentionPolicy; query: Query }) {
  return (
    <DetailDrawer
      heading="Retention rule"
      closeHref={href(query, { id: undefined, pane: undefined, drawer: "closed" })}
      icon={Scale}
      title={rule.record_class}
      subtitle={retentionWindow(rule)}
      status={{ label: rule.policy_status === "ACTIVE" ? "Active" : rule.policy_status === "SUPERSEDED" ? "Superseded" : "Retired", tone: rule.policy_status === "ACTIVE" ? "success" : "neutral" }}
    >
      <DrawerFacts
        items={[
          { label: "Rule ID", value: <CopyableId value={rule.retention_policy_id} label={rule.retention_policy_id} className="max-w-48 truncate" /> },
          { label: "Jurisdiction", value: rule.jurisdiction_code ?? "Any" },
          { label: "Scope", value: scopeName(rule.tenant_id) },
          { label: "Minimum retention", value: `${rule.min_retention_days.toLocaleString("en-GB")} days` },
          { label: "Maximum retention", value: rule.max_retention_days != null ? `${rule.max_retention_days.toLocaleString("en-GB")} days` : "No maximum" },
          { label: "Legal or regulatory basis", value: rule.legal_regulatory_basis },
          ...(rule.source_rights_basis ? [{ label: "Source rights basis", value: rule.source_rights_basis }] : []),
          ...(rule.privacy_basis ? [{ label: "Privacy basis", value: rule.privacy_basis }] : []),
          { label: "Effective from", value: fmtDate(rule.effective_from) },
          { label: "Effective to", value: rule.effective_to ? fmtDate(rule.effective_to) : "Open-ended" },
          { label: "Recorded by", value: who(rule.created_by_principal_id) },
        ]}
      />
    </DetailDrawer>
  );
}
