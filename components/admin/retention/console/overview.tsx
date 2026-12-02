// Retention & Holds KPI row and panels. Every figure is derived from the rules
// and holds retention-registry-svc serves. The service keeps no per-record
// inventory, so there is no "records under governance" or disposition count.

import { Archive, Layers, Lock, Scale, Snowflake } from "lucide-react";
import { BarList, ConsolePanel, KpiCard, KpiGrid, PanelCallout, PanelGrid, PanelNote, Pipeline } from "@/components/admin/console";
import { formatDays, type RetentionSummary } from "@/lib/api/retention-summary";

const n = (v: number) => v.toLocaleString("en-GB");

export function RetentionKpis({ s }: { s: RetentionSummary }) {
  const holdClasses = s.holds.active_all_classes > 0 ? "all classes" : `${s.held_classes.length} ${s.held_classes.length === 1 ? "class" : "classes"}`;
  return (
    <KpiGrid>
      <KpiCard
        label="Active legal holds"
        value={n(s.holds.active)}
        icon={Snowflake}
        tone={s.holds.active > 0 ? "amber" : "green"}
        status={s.holds.active > 0 ? "Deletion blocked" : "None"}
        helper={s.holds.active > 0 ? `Freezing ${holdClasses}` : "Nothing is frozen by a hold"}
      />
      <KpiCard
        label="Holds released"
        value={n(s.holds.released)}
        icon={Lock}
        status={s.holds.total === 0 ? "None engaged yet" : undefined}
        helper={s.holds.total === 0 ? undefined : `Of ${n(s.holds.total)} ever engaged`}
      />
      <KpiCard
        label="Active retention rules"
        value={n(s.rules.active)}
        icon={Scale}
        status={s.rules.active === 0 ? "No rules recorded" : undefined}
        helper={s.rules.inactive > 0 ? `${n(s.rules.inactive)} superseded or retired` : undefined}
      />
      <KpiCard
        label="Record classes covered"
        value={n(s.rules.classes)}
        icon={Layers}
        status={s.rules.classes === 0 ? "None" : undefined}
        helper={s.rules.classes === 0 ? undefined : "With at least one active rule"}
      />
      <KpiCard
        label="Frozen by a hold"
        value={n(s.frozen_rule_classes)}
        icon={Archive}
        tone={s.frozen_rule_classes > 0 ? "amber" : "green"}
        status={s.frozen_rule_classes > 0 ? "Rule classes on hold" : "None"}
        helper="Classes with a rule and an active hold"
      />
    </KpiGrid>
  );
}

export function RetentionPanels({ s }: { s: RetentionSummary }) {
  const longest = s.coverage[0]?.longest_min_days ?? 0;
  return (
    <PanelGrid>
      <ConsolePanel title="Retention coverage by class" description="Longest minimum retention set by an active rule">
        {s.coverage.length === 0 ? (
          <PanelNote>No active retention rule is recorded yet.</PanelNote>
        ) : (
          <BarList
            labelWidth="11rem"
            bars={s.coverage.slice(0, 7).map((c) => ({
              label: c.record_class,
              percent: longest === 0 ? 0 : (c.longest_min_days / longest) * 100,
              display: formatDays(c.longest_min_days),
              title: `${c.record_class}: at least ${c.longest_min_days.toLocaleString("en-GB")} days${c.frozen ? " · frozen by a hold" : ""}`,
            }))}
          />
        )}
      </ConsolePanel>

      <ConsolePanel title="Legal hold status" description="A hold overrides every retention rule while it is active">
        <Pipeline
          stages={[
            { label: "Engaged", value: n(s.holds.total), caption: "holds ever recorded" },
            { label: "Active", value: n(s.holds.active), caption: "blocking deletion" },
            { label: "Released", value: n(s.holds.released), caption: "approver recorded" },
          ]}
          note="A released hold records who released it and who approved it. Nothing is deleted from here."
        />
      </ConsolePanel>

      <ConsolePanel title="Freeze scope" description="Where active holds reach">
        {s.holds.active === 0 ? (
          <PanelNote>No active hold. Deletion is governed by the retention rules alone.</PanelNote>
        ) : (
          <div className="space-y-3">
            <PanelCallout tone={s.holds.active_platform_wide > 0 ? "warning" : "info"}>
              {s.holds.active_platform_wide > 0
                ? `${n(s.holds.active_platform_wide)} active ${s.holds.active_platform_wide === 1 ? "hold is" : "holds are"} platform-wide and freeze every tenant.`
                : "No active hold is platform-wide. Every freeze is limited to this tenant."}
            </PanelCallout>
            <PanelCallout tone={s.holds.active_all_classes > 0 ? "warning" : "info"}>
              {s.holds.active_all_classes > 0
                ? `${n(s.holds.active_all_classes)} active ${s.holds.active_all_classes === 1 ? "hold names" : "holds name"} no record class, so ${s.holds.active_all_classes === 1 ? "it freezes" : "they freeze"} every class in scope.`
                : `Active holds name specific record classes: ${s.held_classes.join(", ")}.`}
            </PanelCallout>
          </div>
        )}
      </ConsolePanel>
    </PanelGrid>
  );
}
