// Identity, Scope & Foundation → Feature Flags & Configuration
// (configuration-feature-flag-svc :8086), console v2.0 (CFG-FE-2, 29 Dec 2026).
//
// Layout per the console kit: header with commands, five KPIs from
// GET /v1/config/summary, three panels (change pipeline, INV-07 precedence,
// rollout per release plan), a tabbed register with a detail drawer, and the
// controls footer. Every row is read live with the reader's own session; a read
// the service refused is named in the tab, never shown as an empty list.
// Commands open dialogs (components/admin/settings/console/dialogs.tsx); the
// service decides. The original forms are on /admin/settings/tools.

import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import type { ReactNode } from "react";
import { Activity, BookOpenCheck, FileCode2, GitPullRequestArrow, OctagonX, Radar, Settings2, Siren, ToggleRight, Wrench } from "lucide-react";
import { PageHeader } from "@/components/admin/shared";
import {
  BarList,
  ButtonLink,
  ConsolePanel,
  ControlsFooter,
  DetailDrawer,
  DrawerFacts,
  DrawerNote,
  KpiCard,
  KpiGrid,
  OrderedModel,
  PanelCallout,
  PanelGrid,
  Pipeline,
  RegisterBody,
  RegisterCard,
  RegisterPager,
  RegisterTable,
  RegisterToolbar,
  RowLink,
  TwoLine,
  type KpiTone,
} from "@/components/admin/console";
import { Badge } from "@/components/ui";
import { currentSession } from "@/lib/authz-inbox";
import { formatDateTime } from "@/lib/format";
import { principalLabel } from "@/lib/directory";
import { listConfigEntries, listFeatureFlags, type ConfigEntry, type FeatureFlag } from "@/lib/api/configuration";
import type { ApiResult } from "@/lib/api/client";
import {
  getSummary,
  listChanges,
  listDefinitions,
  listDrift,
  listEmergencyChanges,
  listFlagRetirements,
  listKillSwitches,
  listOverrides,
  listReleasePlans,
  type Change,
  type Definition,
  type Drift,
  type EmergencyChange,
  type LayerOverride,
} from "@/lib/api/configuration-console";
import {
  SAFETY_LABEL,
  TABS,
  activeKills,
  approvalGate,
  changeNext,
  changeTone,
  emergencyNext,
  emergencyTone,
  flagState,
  href,
  isMaterial,
  kpisOf,
  latestPlans,
  lifecycleTone,
  matches,
  page,
  partLine,
  pipelineOf,
  precedenceOf,
  scopeKey,
  scopeLabel,
  tabOf,
  valueLine,
  type Query,
  type TabKey,
} from "@/lib/configuration-console";
import {
  ActivateChangeDialog,
  ActivateEmergencyDialog,
  DecideChangeDialogs,
  EmergencyDialog,
  EvaluateDialog,
  KillSwitchDialog,
  OverrideDialog,
  ProposeChangeDialog,
  PublishDialog,
  RegisterKeyDialog,
  ReleasePlanDialog,
  RemovalDialog,
  ResolveDialog,
  RetireDialog,
  RetrospectiveDialog,
  RollbackChangeDialog,
  SetFlagDialog,
  SetValueDialog,
} from "@/components/admin/settings/console/dialogs";

export const metadata: Metadata = { title: "Feature Flags & Configuration | Zoiko Suite" };

const VISIBLE_ROWS = 10;

function requestTime(): number {
  return Date.now();
}

/** A failed read in words, by status. */
function why(r: ApiResult<unknown>): string | null {
  if (r.ok) return null;
  if (r.error.status === 403) return "Your role cannot see these records (they need CONFIGURATION_WRITE or CONFIGURATION_GLOBAL_WRITE).";
  if (r.error.kind === "unreachable" || r.error.kind === "timeout") return "configuration-feature-flag-svc could not be reached.";
  return `The service refused the read: ${r.error.message}`;
}

const ok = <T,>(r: ApiResult<T[]>): T[] => (r.ok ? r.data : []);

function Failed({ text }: { text: string }) {
  return (
    <div className="px-6 py-12 text-center text-[12.5px] text-amber-700 dark:text-amber-300" data-testid="cfg-read-failed">
      {text}
    </div>
  );
}

const fmt = (iso?: string | null) => (iso ? formatDateTime(iso) : "—");

export default async function ConfigurationConsolePage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const current = await currentSession();
  if (!current) redirect("/login");
  const { identity } = current;
  const me = identity.principalId ?? "";

  const params = await searchParams;
  const q: Query = Object.fromEntries(Object.entries(params).map(([k, v]) => [k, Array.isArray(v) ? (v[0] ?? "") : (v ?? "")]));
  const tab: TabKey = tabOf(q);
  const now = requestTime();

  const [summaryR, defsR, flagsR, settingsR, changesR, emergR, killsR, plansR, retiredR, overridesR, driftR] = await Promise.all([
    getSummary(identity),
    listDefinitions(identity),
    listFeatureFlags(identity),
    listConfigEntries(identity),
    listChanges(identity),
    listEmergencyChanges(identity),
    listKillSwitches(identity),
    listReleasePlans(identity),
    listFlagRetirements(identity),
    listOverrides(identity),
    listDrift(identity),
  ]);
  const summary = summaryR.ok ? summaryR.data : null;
  const defs = ok(defsR);
  const defByKey = new Map(defs.map((d) => [d.key, d]));
  const flags = ok(flagsR);
  const settings = ok(settingsR);
  const changes = ok(changesR);
  const emergencies = ok(emergR);
  const kills = activeKills(ok(killsR), now);
  const plans = latestPlans(ok(plansR));
  const retired = new Map(ok(retiredR).filter((r) => !r.reusable).map((r) => [scopeKey(r.key, r.environment, r.tenant_id), r]));
  const overrides = ok(overridesR);
  const drift = ok(driftR);
  const k = kpisOf(summary);
  const num = (v: number | null) => (v === null ? "—" : String(v));
  const unread = summaryR.ok ? null : why(summaryR);

  // ── KPIs ──
  const kpiTone = (v: number | null, bad: KpiTone): KpiTone => (v === null ? "neutral" : v > 0 ? bad : "green");
  const kpis = (
    <KpiGrid>
      <KpiCard
        label="Published definitions"
        icon={BookOpenCheck}
        value={num(k.published)}
        tone="navy"
        status={k.draft ? `${k.draft} draft` : "None in draft"}
        helper="keys anyone may set"
        href={href({ tab: "definitions" })}
      />
      <KpiCard
        label="Changes awaiting approval"
        icon={GitPullRequestArrow}
        value={num(k.awaiting)}
        tone={kpiTone(k.awaiting, "amber")}
        status={k.approved ? `${k.approved} approved, not active` : "Nothing waiting to activate"}
        helper="C2/C3 need a second person"
        href={href({ tab: "changes", status: "PROPOSED" })}
      />
      <KpiCard
        label="Emergency changes live"
        icon={Siren}
        value={num(k.emergencyActive)}
        tone={k.emergencyActive ? "red" : k.retrospectives ? "amber" : kpiTone(k.emergencyActive, "red")}
        status={k.retrospectives ? `${k.retrospectives} retrospective${k.retrospectives === 1 ? "" : "s"} due` : "No retrospective due"}
        helper={k.overdue ? `${k.overdue} overdue` : "break-glass, time-boxed"}
        href={href({ tab: "emergency" })}
      />
      <KpiCard
        label="Kill switches on"
        icon={OctagonX}
        value={num(k.kills)}
        tone={kpiTone(k.kills, "red")}
        status={k.kills ? "Features forced safe" : "None active"}
        helper="lift by themselves at expiry"
        href={href({ tab: "flags", state: "killed" })}
      />
      <KpiCard
        label="Attestation drift"
        icon={Radar}
        value={num(k.drift)}
        tone={kpiTone(k.drift, "amber")}
        status={k.drift ? "Runtimes off the snapshot" : "Runtimes match"}
        helper="open drift findings"
        href={href({ tab: "drift" })}
      />
    </KpiGrid>
  );

  // ── panels ──
  const pipe = pipelineOf(summary);
  const tenantValues = settingsR.ok ? settings.filter((s) => s.tenant_id).length : null;
  const globalValues = settingsR.ok ? settings.filter((s) => !s.tenant_id).length : null;
  const rollouts = [...plans.values()]
    .slice(0, 6)
    .map((p) => ({
      label: p.flag_key,
      percent: p.targeting_rules?.percentage ?? 100,
      display: `${p.targeting_rules?.percentage ?? 100}% · v${p.version}`,
      title: `${p.strategy} in ${p.environment} (${scopeLabel(p.tenant_id)})`,
    }));
  const retroDue = emergencies.filter((e) => emergencyNext(e, now) === "retrospective").length;
  const panels = (
    <PanelGrid>
      <ConsolePanel title="Change pipeline" description="Governed change sets by stage." link={{ label: "Change sets", href: href({ tab: "changes" }) }}>
        <Pipeline
          stages={pipe.map((s) => ({
            label: s.label,
            value: s.value === null ? "—" : s.value,
            caption: s.caption,
            href: href({ tab: "changes", status: s.status }),
          }))}
          note="Material (S2/S3) keys change only here: proposed, approved by someone else, then activated with before/after snapshots."
        />
      </ConsolePanel>
      <ConsolePanel title="Which value wins" description="Override precedence, most specific first." link={{ label: "Overrides", href: href({ tab: "overrides" }) }}>
        <OrderedModel
          steps={precedenceOf(summary, tenantValues, globalValues).map((p, i) => ({
            title: p.title,
            caption: p.caption,
            chip: p.count === null ? "—" : `${p.count} set`,
            tone: i === 0 ? "navy" : i === 4 ? "green" : undefined,
          }))}
        />
      </ConsolePanel>
      <ConsolePanel title="Rollout by release plan" description="Newest plan per feature and scope." link={{ label: "Features", href: href({ tab: "flags" }) }}>
        {rollouts.length ? <BarList bars={rollouts} labelWidth="11rem" /> : <DrawerNote>No release plan is published yet.</DrawerNote>}
        {(k.kills ?? 0) > 0 || retroDue > 0 ? (
          <PanelCallout tone="warning">
            {(k.kills ?? 0) > 0 && `${k.kills} kill switch${k.kills === 1 ? " is" : "es are"} forcing features safe. `}
            {retroDue > 0 && `${retroDue} emergency change${retroDue === 1 ? " needs" : "s need"} a retrospective.`}
          </PanelCallout>
        ) : (
          <PanelCallout tone="info">No kill switch is on and no retrospective is due.</PanelCallout>
        )}
      </ConsolePanel>
    </PanelGrid>
  );

  // ── registers ──
  const keepTab = (extra: Query = {}) => ({ tab, q: q.q ?? "", ...extra });
  const closeHref = href(q, { id: "" });
  let body: ReactNode = null;
  const counts: Partial<Record<TabKey, number | null>> = {
    definitions: defsR.ok ? defs.length : null,
    flags: flagsR.ok ? flags.length : null,
    settings: settingsR.ok ? settings.length : null,
    changes: changesR.ok ? changes.length : null,
    emergency: emergR.ok ? emergencies.length : null,
    overrides: overridesR.ok ? overrides.length : null,
    drift: driftR.ok ? drift.length : null,
  };

  if (tab === "definitions") {
    const rows = defs.filter((d) => matches(q.q, d.key, d.owner) && (!q.status || d.lifecycle === q.status) && (!q.safety || d.safety_class === q.safety));
    const pg = page(rows, q);
    const sel = q.id ? defByKey.get(q.id) : undefined;
    body = defsR.ok ? (
      <RegisterBody drawer={sel && <DefinitionDrawer d={sel} closeHref={closeHref} />}>
        <RegisterToolbar
          action="/admin/settings"
          keep={{ tab }}
          search={{ name: "q", value: q.q ?? "", placeholder: "Search a key or owner…" }}
          filters={[
            { name: "status", allLabel: "All lifecycles", options: ["DRAFT", "PUBLISHED", "DEPRECATED", "RETIRED"].map((s) => [s, s.toLowerCase()] as const), value: q.status ?? "" },
            { name: "safety", allLabel: "All safety classes", options: Object.entries(SAFETY_LABEL).map(([v, l]) => [v, l] as const), value: q.safety ?? "" },
          ]}
          clearHref={q.q || q.status || q.safety ? href({ tab }) : undefined}
        />
        <RegisterTable
          columns={[{ label: "Key" }, { label: "Kind" }, { label: "Safety" }, { label: "Lifecycle" }, { label: "Version" }]}
          rows={pg.rows.map((d) => {
            const open = href(keepTab({ page: q.page ?? "", status: q.status ?? "", safety: q.safety ?? "", id: d.key }));
            return {
              key: d.definition_id,
              href: open,
              selected: d.key === q.id,
              cells: [
                <RowLink key="k" href={open}>
                  {d.key}
                </RowLink>,
                <TwoLine key="t" primary={d.flag_class ? "Feature" : "Setting"} secondary={d.flag_class ?? d.value_type} />,
                <Badge key="s" tone={isMaterial(d.safety_class) ? "danger" : "neutral"}>
                  {d.safety_class}
                </Badge>,
                <Badge key="l" tone={lifecycleTone(d.lifecycle)}>
                  {d.lifecycle.toLowerCase()}
                </Badge>,
                d.latest_version ? `v${d.latest_version}` : "—",
              ],
            };
          })}
          empty={q.q || q.status || q.safety ? "Nothing matches." : "No key is declared yet. Use “Register key”."}
          maxRows={VISIBLE_ROWS}
        />
        <RegisterPager page={pg.page} pageSize={10} total={pg.total} noun="definitions" hrefFor={(p) => href(q, { page: String(p) })} />
      </RegisterBody>
    ) : (
      <Failed text={why(defsR)!} />
    );
  }

  if (tab === "flags") {
    const rows = flags.filter((f) => {
      const sk = scopeKey(f.key, f.environment, f.tenant_id);
      const st = flagState(f, kills.get(sk), retired.get(sk));
      return matches(q.q, f.key) && (!q.env || f.environment === q.env) && (!q.state || (q.state === "killed" ? kills.has(sk) : st.label.toLowerCase().startsWith(q.state)));
    });
    const pg = page(rows, q);
    const sel = q.id ? flags.find((f) => f.flag_id === q.id) : undefined;
    const envs = [...new Set(flags.map((f) => f.environment))].sort();
    body = flagsR.ok ? (
      <RegisterBody
        drawer={
          sel && (
            <FlagDrawer
              f={sel}
              def={defByKey.get(sel.key)}
              state={flagState(sel, kills.get(scopeKey(sel.key, sel.environment, sel.tenant_id)), retired.get(scopeKey(sel.key, sel.environment, sel.tenant_id)))}
              plan={plans.get(scopeKey(sel.key, sel.environment, sel.tenant_id))}
              isRetired={retired.has(scopeKey(sel.key, sel.environment, sel.tenant_id))}
              closeHref={closeHref}
            />
          )
        }
      >
        <RegisterToolbar
          action="/admin/settings"
          keep={{ tab }}
          search={{ name: "q", value: q.q ?? "", placeholder: "Search a feature…" }}
          filters={[
            { name: "env", allLabel: "All environments", options: envs.map((e) => [e, e] as const), value: q.env ?? "" },
            { name: "state", allLabel: "Any state", options: [["on", "On"], ["off", "Off"], ["killed", "Kill switch on"], ["retired", "Retired"]] as const, value: q.state ?? "" },
          ]}
          clearHref={q.q || q.env || q.state ? href({ tab }) : undefined}
        />
        <RegisterTable
          columns={[{ label: "Feature" }, { label: "Environment" }, { label: "Applies to" }, { label: "State" }, { label: "Since" }]}
          rows={pg.rows.map((f) => {
            const sk = scopeKey(f.key, f.environment, f.tenant_id);
            const st = flagState(f, kills.get(sk), retired.get(sk));
            const open = href(keepTab({ env: q.env ?? "", state: q.state ?? "", page: q.page ?? "", id: f.flag_id }));
            return {
              key: f.flag_id,
              href: open,
              selected: f.flag_id === q.id,
              cells: [
                <RowLink key="k" href={open}>
                  {f.key}
                </RowLink>,
                f.environment,
                scopeLabel(f.tenant_id),
                <Badge key="s" tone={st.tone}>
                  {st.label}
                </Badge>,
                fmt(f.effective_from),
              ],
            };
          })}
          empty={q.q || q.env || q.state ? "Nothing matches." : "No feature has a state yet. Register one, then set it."}
          maxRows={VISIBLE_ROWS}
        />
        <RegisterPager page={pg.page} pageSize={10} total={pg.total} noun="feature states" hrefFor={(p) => href(q, { page: String(p) })} />
      </RegisterBody>
    ) : (
      <Failed text={why(flagsR)!} />
    );
  }

  if (tab === "settings") {
    const rows = settings.filter((s) => matches(q.q, s.key) && (!q.env || s.environment === q.env));
    const pg = page(rows, q);
    const sel = q.id ? settings.find((s) => s.config_id === q.id) : undefined;
    const envs = [...new Set(settings.map((s) => s.environment))].sort();
    body = settingsR.ok ? (
      <RegisterBody drawer={sel && <SettingDrawer s={sel} def={defByKey.get(sel.key)} overrides={overrides.filter((o) => o.key === sel.key)} closeHref={closeHref} />}>
        <RegisterToolbar
          action="/admin/settings"
          keep={{ tab }}
          search={{ name: "q", value: q.q ?? "", placeholder: "Search a setting…" }}
          filters={[{ name: "env", allLabel: "All environments", options: envs.map((e) => [e, e] as const), value: q.env ?? "" }]}
          clearHref={q.q || q.env ? href({ tab }) : undefined}
        />
        <RegisterTable
          columns={[{ label: "Setting" }, { label: "Value" }, { label: "Environment" }, { label: "Applies to" }, { label: "Since" }]}
          rows={pg.rows.map((s) => {
            const open = href(keepTab({ env: q.env ?? "", page: q.page ?? "", id: s.config_id }));
            return {
              key: s.config_id,
              href: open,
              selected: s.config_id === q.id,
              cells: [
                <RowLink key="k" href={open}>
                  {s.key}
                </RowLink>,
                <code key="v" className="text-[11.5px]">
                  {valueLine(s.value)}
                </code>,
                s.environment,
                scopeLabel(s.tenant_id),
                fmt(s.effective_from),
              ],
            };
          })}
          empty={q.q || q.env ? "Nothing matches." : "No setting has a value yet."}
          maxRows={VISIBLE_ROWS}
        />
        <RegisterPager page={pg.page} pageSize={10} total={pg.total} noun="settings" hrefFor={(p) => href(q, { page: String(p) })} />
      </RegisterBody>
    ) : (
      <Failed text={why(settingsR)!} />
    );
  }

  if (tab === "changes") {
    const rows = changes.filter((c) => (!q.status || c.status === q.status) && matches(q.q, c.change_id, ...c.parts.map((p) => p.key)));
    const pg = page(rows, q);
    const sel = q.id ? changes.find((c) => c.change_id === q.id) : undefined;
    body = changesR.ok ? (
      <RegisterBody drawer={sel && <ChangeDrawer c={sel} me={me} closeHref={closeHref} />}>
        <RegisterToolbar
          action="/admin/settings"
          keep={{ tab }}
          search={{ name: "q", value: q.q ?? "", placeholder: "Search a key or change id…" }}
          filters={[
            {
              name: "status",
              allLabel: "All stages",
              options: ["PROPOSED", "APPROVED", "APPLYING", "VERIFIED", "ROLLED_BACK", "FAILED"].map((s) => [s, s.toLowerCase().replace("_", " ")] as const),
              value: q.status ?? "",
            },
          ]}
          clearHref={q.q || q.status ? href({ tab }) : undefined}
        />
        <RegisterTable
          columns={[{ label: "Change" }, { label: "What" }, { label: "Class" }, { label: "Stage" }, { label: "Proposed" }]}
          rows={pg.rows.map((c) => {
            const open = href(keepTab({ status: q.status ?? "", page: q.page ?? "", id: c.change_id }));
            return {
              key: c.change_id,
              href: open,
              selected: c.change_id === q.id,
              cells: [
                <RowLink key="id" href={open}>
                  {c.change_id.slice(0, 8)}
                </RowLink>,
                <TwoLine key="w" primary={c.parts[0] ? partLine(c.parts[0]) : "—"} secondary={`${c.environment}${c.parts.length > 1 ? ` · +${c.parts.length - 1} parts` : ""}${c.rollback_change_id ? " · rollback" : ""}`} />,
                <Badge key="c" tone={c.change_class === "C2" || c.change_class === "C3" ? "danger" : "neutral"}>
                  {c.change_class}
                </Badge>,
                <Badge key="s" tone={changeTone(c.status)}>
                  {c.status.toLowerCase().replace("_", " ")}
                </Badge>,
                <TwoLine key="b" primary={principalLabel(c.created_by_principal_id)} secondary={fmt(c.created_at)} />,
              ],
            };
          })}
          empty={q.q || q.status ? "Nothing matches." : "No change set yet. Use “Propose change”."}
          maxRows={VISIBLE_ROWS}
        />
        <RegisterPager page={pg.page} pageSize={10} total={pg.total} noun="change sets" hrefFor={(p) => href(q, { page: String(p) })} />
      </RegisterBody>
    ) : (
      <Failed text={why(changesR)!} />
    );
  }

  if (tab === "emergency") {
    const rows = emergencies.filter((e) => (!q.status || e.status === q.status) && matches(q.q, e.key, e.incident_id, e.reason));
    const pg = page(rows, q);
    const sel = q.id ? emergencies.find((e) => e.emergency_change_id === q.id) : undefined;
    body = emergR.ok ? (
      <RegisterBody drawer={sel && <EmergencyDrawer e={sel} now={now} closeHref={closeHref} />}>
        <RegisterToolbar
          action="/admin/settings"
          keep={{ tab }}
          search={{ name: "q", value: q.q ?? "", placeholder: "Search a key, incident or reason…" }}
          filters={[{ name: "status", allLabel: "All statuses", options: ["OPEN", "ACTIVE", "EXPIRED", "CLOSED"].map((s) => [s, s.toLowerCase()] as const), value: q.status ?? "" }]}
          clearHref={q.q || q.status ? href({ tab }) : undefined}
        />
        <RegisterTable
          columns={[{ label: "Key" }, { label: "Incident" }, { label: "Status" }, { label: "Expires" }, { label: "Retrospective" }]}
          rows={pg.rows.map((e) => {
            const open = href(keepTab({ status: q.status ?? "", page: q.page ?? "", id: e.emergency_change_id }));
            return {
              key: e.emergency_change_id,
              href: open,
              selected: e.emergency_change_id === q.id,
              cells: [
                <RowLink key="k" href={open}>
                  {e.key}
                </RowLink>,
                <TwoLine key="i" primary={e.incident_id} secondary={e.reason} />,
                <Badge key="s" tone={emergencyTone(e.status)}>
                  {e.status.toLowerCase()}
                </Badge>,
                fmt(e.expires_at),
                e.retrospective_closed_at ? `Closed · ${e.retrospective_reference ?? ""}` : e.retrospective_due_at ? `Due ${fmt(e.retrospective_due_at)}` : "—",
              ],
            };
          })}
          empty={q.q || q.status ? "Nothing matches." : "No break-glass change has been recorded."}
          maxRows={VISIBLE_ROWS}
        />
        <RegisterPager page={pg.page} pageSize={10} total={pg.total} noun="emergency changes" hrefFor={(p) => href(q, { page: String(p) })} />
      </RegisterBody>
    ) : (
      <Failed text={why(emergR)!} />
    );
  }

  if (tab === "overrides") {
    const rows = overrides.filter((o) => matches(q.q, o.key, o.scope_id) && (!q.layer || o.layer === q.layer));
    const pg = page(rows, q);
    const sel = q.id ? overrides.find((o) => o.override_id === q.id) : undefined;
    body = overridesR.ok ? (
      <RegisterBody drawer={sel && <OverrideDrawer o={sel} closeHref={closeHref} />}>
        <RegisterToolbar
          action="/admin/settings"
          keep={{ tab }}
          search={{ name: "q", value: q.q ?? "", placeholder: "Search a key, service or org unit…" }}
          filters={[{ name: "layer", allLabel: "All layers", options: [["USER_PREFERENCE", "User preference"], ["ORG_UNIT", "Org unit"], ["SERVICE", "Service"]] as const, value: q.layer ?? "" }]}
          clearHref={q.q || q.layer ? href({ tab }) : undefined}
        />
        <RegisterTable
          columns={[{ label: "Key" }, { label: "Layer" }, { label: "For" }, { label: "Value" }, { label: "Since" }]}
          rows={pg.rows.map((o) => {
            const open = href(keepTab({ layer: q.layer ?? "", page: q.page ?? "", id: o.override_id }));
            return {
              key: o.override_id,
              href: open,
              selected: o.override_id === q.id,
              cells: [
                <RowLink key="k" href={open}>
                  {o.key}
                </RowLink>,
                o.layer.toLowerCase().replace("_", " "),
                o.layer === "USER_PREFERENCE" ? principalLabel(o.scope_id ?? "") : (o.scope_id ?? "—"),
                <code key="v" className="text-[11.5px]">
                  {valueLine(o.value)}
                </code>,
                fmt(o.effective_from),
              ],
            };
          })}
          empty="No service, org-unit or personal override is set. Tenant and environment values are under Settings."
          maxRows={VISIBLE_ROWS}
        />
        <RegisterPager page={pg.page} pageSize={10} total={pg.total} noun="overrides" hrefFor={(p) => href(q, { page: String(p) })} />
      </RegisterBody>
    ) : (
      <Failed text={why(overridesR)!} />
    );
  }

  if (tab === "drift") {
    const rows = drift.filter((d) => matches(q.q, d.runtime_id, d.environment) && (!q.status || d.remediation_status === q.status));
    const pg = page(rows, q);
    const sel = q.id ? drift.find((d) => d.drift_id === q.id) : undefined;
    body = driftR.ok ? (
      <RegisterBody drawer={sel && <DriftDrawer d={sel} closeHref={closeHref} />}>
        <RegisterToolbar
          action="/admin/settings"
          keep={{ tab }}
          search={{ name: "q", value: q.q ?? "", placeholder: "Search a runtime or environment…" }}
          filters={[{ name: "status", allLabel: "Any remediation", options: [["OPEN", "Open"], ["REMEDIATED", "Remediated"], ["ESCALATED", "Escalated"]] as const, value: q.status ?? "" }]}
          clearHref={q.q || q.status ? href({ tab }) : undefined}
        />
        <RegisterTable
          columns={[{ label: "Runtime" }, { label: "Environment" }, { label: "Class" }, { label: "Severity" }, { label: "Detected" }]}
          rows={pg.rows.map((d) => {
            const open = href(keepTab({ status: q.status ?? "", page: q.page ?? "", id: d.drift_id }));
            return {
              key: d.drift_id,
              href: open,
              selected: d.drift_id === q.id,
              cells: [
                <RowLink key="r" href={open}>
                  {d.runtime_id}
                </RowLink>,
                d.environment,
                d.drift_class.toLowerCase(),
                <Badge key="s" tone={d.severity === "CRITICAL" || d.severity === "HIGH" ? "danger" : d.severity === "MEDIUM" ? "warning" : "neutral"}>
                  {d.severity.toLowerCase()}
                </Badge>,
                fmt(d.detected_at),
              ],
            };
          })}
          empty="No runtime has reported a snapshot that differs from the one issued."
          maxRows={VISIBLE_ROWS}
        />
        <RegisterPager page={pg.page} pageSize={10} total={pg.total} noun="drift findings" hrefFor={(p) => href(q, { page: String(p) })} />
      </RegisterBody>
    ) : (
      <Failed text={why(driftR)!} />
    );
  }

  return (
    <div className="space-y-5" data-testid="cfg-console">
      <PageHeader
        title="Feature Flags & Configuration"
        description="Declare every feature and setting once, change material values only through approved change sets, and see exactly what each service reads."
        actions={
          <>
            <ButtonLink href="/admin/settings/tools" icon={Wrench} size="md">
              Tools
            </ButtonLink>
            <ResolveDialog />
            <RegisterKeyDialog />
            <EmergencyDialog />
            <ProposeChangeDialog />
          </>
        }
      />
      {unread && (
        <p role="status" className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-2 text-[12.5px] text-amber-800 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200">
          Figures could not be read: {unread}
        </p>
      )}
      {kpis}
      {panels}
      <RegisterCard active={tab} tabs={TABS.map((t) => ({ key: t.key, label: t.label, count: counts[t.key] ?? null, href: href({ tab: t.key }) }))}>
        {body}
      </RegisterCard>
      <ControlsFooter right="configuration-feature-flag-svc · live">
        Required controls: every key declared before it is set · material (S2/S3) keys change only through approved change sets · the proposer never approves a
        C2/C3 change · approval reference to publish S2/S3 · emergency changes revert at expiry and need a retrospective · every change kept as history
      </ControlsFooter>
    </div>
  );
}

// ── drawers ─────────────────────────────────────────────────────────────────

function Commands({ children }: { children: ReactNode }) {
  return <div className="mt-4 flex flex-wrap gap-2 border-t border-slate-200 pt-4 dark:border-slate-800">{children}</div>;
}

function DefinitionDrawer({ d, closeHref }: { d: Definition; closeHref: string }) {
  const material = isMaterial(d.safety_class);
  return (
    <DetailDrawer
      heading={d.flag_class ? "Feature definition" : "Setting definition"}
      closeHref={closeHref}
      icon={FileCode2}
      title={d.key}
      subtitle={`Owner ${d.owner}`}
      status={{ label: d.lifecycle.toLowerCase(), tone: lifecycleTone(d.lifecycle) }}
    >
      <DrawerFacts
        items={[
          { label: "Holds", value: d.flag_class ? `On / off (${d.flag_class.toLowerCase()})` : d.value_type },
          { label: "Safety class", value: SAFETY_LABEL[d.safety_class] ?? d.safety_class },
          { label: "May be set at", value: d.allowed_scopes.map((s) => s.toLowerCase().replace("_", " ")).join(", ") },
          { label: "If unreachable", value: d.fallback_policy.toLowerCase().replaceAll("_", " ") },
          { label: "Default", value: valueLine(d.default_value) },
          { label: "Sensitivity", value: d.sensitivity.toLowerCase().replaceAll("_", " ") },
          { label: "Published", value: d.latest_version ? `v${d.latest_version} · ${fmt(d.latest_published_at)}` : "Never" },
          ...(d.latest_approval_reference ? [{ label: "Approval", value: d.latest_approval_reference }] : []),
          ...(d.retirement_deadline ? [{ label: "Retire by", value: fmt(d.retirement_deadline) }] : []),
        ]}
      />
      {material && <DrawerNote>Material key: no direct writes. Values change only through an approved C2/C3 change set, or a time-boxed emergency change.</DrawerNote>}
      <Commands>
        {d.lifecycle !== "RETIRED" && <PublishDialog keyName={d.key} material={material} lifecycle="published" />}
        {d.lifecycle === "PUBLISHED" && <PublishDialog keyName={d.key} material={material} lifecycle="deprecated" />}
        {(d.lifecycle === "PUBLISHED" || d.lifecycle === "DEPRECATED") && <PublishDialog keyName={d.key} material={material} lifecycle="retired" />}
        {d.lifecycle === "PUBLISHED" && <ProposeChangeDialog keyName={d.key} isFlag={!!d.flag_class} material={material} />}
        {d.lifecycle === "PUBLISHED" && material && <EmergencyDialog keyName={d.key} isFlag={!!d.flag_class} />}
      </Commands>
    </DetailDrawer>
  );
}

function FlagDrawer({
  f,
  def,
  state,
  plan,
  isRetired,
  closeHref,
}: {
  f: FeatureFlag;
  def?: Definition;
  state: ReturnType<typeof flagState>;
  plan?: ReturnType<typeof latestPlans> extends Map<string, infer P> ? P : never;
  isRetired: boolean;
  closeHref: string;
}) {
  const material = isMaterial(def?.safety_class);
  const ctx = { keyName: f.key, environment: f.environment, scope: (f.tenant_id ? "tenant" : "global") as "tenant" | "global" };
  return (
    <DetailDrawer heading="Feature" closeHref={closeHref} icon={ToggleRight} title={f.key} subtitle={`${f.environment} · ${scopeLabel(f.tenant_id)}`} status={{ label: state.label, tone: state.tone }}>
      <DrawerFacts
        items={[
          { label: "Stored state", value: f.enabled ? `On · ${f.rollout_percentage}%` : "Off" },
          { label: "In effect", value: state.detail },
          { label: "Safety class", value: def ? (SAFETY_LABEL[def.safety_class] ?? def.safety_class) : "—" },
          { label: "Release plan", value: plan ? `v${plan.version} · ${plan.strategy.toLowerCase().replaceAll("_", " ")} · ${plan.targeting_rules?.percentage ?? 100}%` : "None" },
          { label: "Set by", value: principalLabel(f.created_by_principal_id) },
          { label: "Since", value: fmt(f.effective_from) },
        ]}
      />
      <Commands>
        {isRetired ? (
          <RemovalDialog keyName={f.key} environment={f.environment} />
        ) : (
          <>
            {!material && <SetFlagDialog {...ctx} enabled={f.enabled} rollout={f.rollout_percentage} />}
            {material && <ProposeChangeDialog keyName={f.key} isFlag material />}
            <KillSwitchDialog {...ctx} />
            <ReleasePlanDialog {...ctx} material={material} />
            <EvaluateDialog {...ctx} />
            <RetireDialog {...ctx} enabled={f.enabled} rollout={f.rollout_percentage} />
          </>
        )}
      </Commands>
    </DetailDrawer>
  );
}

function SettingDrawer({ s, def, overrides, closeHref }: { s: ConfigEntry; def?: Definition; overrides: LayerOverride[]; closeHref: string }) {
  const material = isMaterial(def?.safety_class);
  const ctx = { keyName: s.key, environment: s.environment, scope: (s.tenant_id ? "tenant" : "global") as "tenant" | "global" };
  return (
    <DetailDrawer heading="Setting" closeHref={closeHref} icon={Settings2} title={s.key} subtitle={`${s.environment} · ${scopeLabel(s.tenant_id)}`}>
      <DrawerFacts
        items={[
          { label: "Value", value: <code className="text-[11.5px]">{valueLine(s.value)}</code> },
          { label: "Type", value: def?.value_type ?? "—" },
          { label: "Safety class", value: def ? (SAFETY_LABEL[def.safety_class] ?? def.safety_class) : "—" },
          { label: "Other layers", value: overrides.length ? overrides.map((o) => `${o.layer.toLowerCase()} = ${valueLine(o.value)}`).join("; ") : "None" },
          { label: "Set by", value: principalLabel(s.created_by_principal_id) },
          { label: "Since", value: fmt(s.effective_from) },
        ]}
      />
      <Commands>
        {!material && <SetValueDialog {...ctx} current={typeof s.value === "string" ? s.value : JSON.stringify(s.value)} />}
        {!material && <OverrideDialog keyName={s.key} environment={s.environment} />}
        <ProposeChangeDialog keyName={s.key} isFlag={false} material={material} />
        {material && <EmergencyDialog keyName={s.key} isFlag={false} />}
      </Commands>
    </DetailDrawer>
  );
}

function ChangeDrawer({ c, me, closeHref }: { c: Change; me: string; closeHref: string }) {
  const gate = approvalGate(c, me);
  const next = changeNext(c);
  return (
    <DetailDrawer
      heading={c.rollback_change_id ? "Rollback change" : "Change set"}
      closeHref={closeHref}
      icon={GitPullRequestArrow}
      title={c.change_id}
      subtitle={`${c.change_class} · ${c.environment} · ${scopeLabel(c.tenant_id)}`}
      status={{ label: c.status.toLowerCase().replace("_", " "), tone: changeTone(c.status) }}
    >
      <DrawerFacts
        items={[
          { label: "Proposed by", value: `${principalLabel(c.created_by_principal_id)} · ${fmt(c.created_at)}` },
          { label: "Approval", value: c.approval ? `${c.approval.approved ? "Approved" : "Turned down"} by ${principalLabel(c.approval.by_principal_id)} · ${fmt(c.approval.approved_at)}` : c.approval_required ? "Required, not given" : "Not required" },
          { label: "Activated", value: fmt(c.activated_at) },
          { label: "Verified", value: fmt(c.verified_at) },
          { label: "Before snapshot", value: c.before_snapshot_id ? c.before_snapshot_id.slice(0, 8) : "—" },
          { label: "After snapshot", value: c.proposed_snapshot_id ? c.proposed_snapshot_id.slice(0, 8) : "—" },
          ...(c.rollback_change_id ? [{ label: "Rolls back", value: c.rollback_change_id.slice(0, 8) }] : []),
        ]}
      />
      <div className="mt-3">
        <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Parts</p>
        <ul className="mt-1 space-y-1 text-[12.5px] text-slate-700 dark:text-slate-200">
          {c.parts.map((p, i) => (
            <li key={i}>• {partLine(p)}</li>
          ))}
        </ul>
      </div>
      {next === "approve" && <DrawerNote>{gate.why}</DrawerNote>}
      <Commands>
        {next === "approve" && gate.canApprove && <DecideChangeDialogs changeId={c.change_id} />}
        {next === "activate" && <ActivateChangeDialog changeId={c.change_id} />}
        {next === "rollback" && <RollbackChangeDialog changeId={c.change_id} />}
        {next === "none" && <span className="text-[12px] text-slate-500">No command: this change is finished.</span>}
      </Commands>
    </DetailDrawer>
  );
}

function EmergencyDrawer({ e, now, closeHref }: { e: EmergencyChange; now: number; closeHref: string }) {
  const next = emergencyNext(e, now);
  return (
    <DetailDrawer heading="Emergency change" closeHref={closeHref} icon={Siren} title={e.key} subtitle={`${e.environment} · ${scopeLabel(e.tenant_id)}`} status={{ label: e.status.toLowerCase(), tone: emergencyTone(e.status) }}>
      <DrawerFacts
        items={[
          { label: "Emergency value", value: <code className="text-[11.5px]">{valueLine(e.new_value)}</code> },
          { label: "Incident", value: e.incident_id },
          { label: "Reason", value: e.reason },
          { label: "Recorded by", value: `${principalLabel(e.actor_principal_id)} · ${fmt(e.created_at)}` },
          { label: "Activated", value: fmt(e.activated_at) },
          { label: "Expires", value: fmt(e.expires_at) },
          { label: "After expiry", value: e.had_prior ? "Reverts to the prior value" : "The value is removed" },
          { label: "Retrospective", value: e.retrospective_closed_at ? `Closed · ${e.retrospective_reference}` : e.retrospective_due_at ? `Due ${fmt(e.retrospective_due_at)}` : "Opens at expiry" },
        ]}
      />
      <Commands>
        {next === "activate" && <ActivateEmergencyDialog id={e.emergency_change_id} />}
        {next === "retrospective" && <RetrospectiveDialog id={e.emergency_change_id} />}
        {next === "none" && <span className="text-[12px] text-slate-500">{e.status === "ACTIVE" ? "In force until it expires; then it reverts and a retrospective opens." : "No command now."}</span>}
      </Commands>
    </DetailDrawer>
  );
}

function OverrideDrawer({ o, closeHref }: { o: LayerOverride; closeHref: string }) {
  return (
    <DetailDrawer heading="Override" closeHref={closeHref} icon={Activity} title={o.key} subtitle={`${o.layer.toLowerCase().replace("_", " ")} · ${o.environment}`}>
      <DrawerFacts
        items={[
          { label: "Value", value: <code className="text-[11.5px]">{valueLine(o.value)}</code> },
          { label: "For", value: o.layer === "USER_PREFERENCE" ? principalLabel(o.scope_id ?? "") : (o.scope_id ?? "—") },
          { label: "Set by", value: principalLabel(o.created_by_principal_id) },
          { label: "Since", value: fmt(o.effective_from) },
        ]}
      />
      <DrawerNote>The most specific layer wins: user preference, then org unit, tenant, service, environment. Setting a new value end-dates this one.</DrawerNote>
      <Commands>
        <OverrideDialog keyName={o.key} environment={o.environment} />
      </Commands>
    </DetailDrawer>
  );
}

function DriftDrawer({ d, closeHref }: { d: Drift; closeHref: string }) {
  return (
    <DetailDrawer heading="Drift finding" closeHref={closeHref} icon={Radar} title={d.runtime_id} subtitle={`${d.environment} · ${d.drift_class.toLowerCase()}`} status={{ label: d.remediation_status.toLowerCase(), tone: d.remediation_status === "OPEN" ? "warning" : "success" }}>
      <DrawerFacts
        items={[
          { label: "Class", value: d.drift_class },
          { label: "Severity", value: d.severity },
          { label: "Issued snapshot", value: d.desired_snapshot_id ? `${d.desired_snapshot_id.slice(0, 8)} · epoch ${d.desired_epoch ?? "—"}` : "Nothing issued" },
          { label: "Issued digest", value: <code className="text-[11px]">{d.desired_digest ?? "—"}</code> },
          { label: "Runtime reported", value: d.observed_snapshot_id ? `${d.observed_snapshot_id.slice(0, 8)} · epoch ${d.observed_epoch ?? "—"}` : `epoch ${d.observed_epoch ?? "—"}` },
          { label: "Reported digest", value: <code className="text-[11px]">{d.observed_digest ?? "—"}</code> },
          { label: "Detected", value: fmt(d.detected_at) },
        ]}
      />
      <DrawerNote>
        {d.drift_class === "STALE"
          ? "The runtime serves an older snapshot than the one issued: restart or refresh its configuration."
          : d.drift_class === "UNAUTHORIZED"
            ? "The runtime claims a snapshot this service never issued. Treat it as a security finding."
            : "Nothing was issued in this environment when the runtime reported."}
      </DrawerNote>
      <p className="mt-3 text-[11.5px] text-slate-500">
        <Link href="/admin/settings?tab=drift" className="hover:underline">
          All drift findings
        </Link>
      </p>
    </DetailDrawer>
  );
}
