import type { Metadata } from "next";
import { CheckCircle2, Clock3, Eye, Inbox, LifeBuoy, UserRound } from "lucide-react";
import { PageHeader } from "@/components/admin/shared";
import {
  ConsolePanel,
  ControlsFooter,
  DetailDrawer,
  DrawerFacts,
  DrawerNote,
  KpiCard,
  KpiGrid,
  PanelGrid,
  PanelNote,
  RegisterCard,
  TwoLine,
} from "@/components/admin/console";
import { Badge } from "@/components/ui";
import { SignInAgain } from "@/components/admin/authorization/kit";
import { ActionDialog } from "@/components/admin/authorization/kit/ActionDialog";
import { RegisterView, hrefAt, type Query, type RegisterSpec, type Row } from "@/components/admin/authorization/console/register";
import { identityProblem } from "@/components/admin/identity/console/registers";
import { ago } from "@/components/admin/identity/console/data";
import { supportWorkCommand } from "./actions";
import {
  getPrincipalAs,
  listAuthenticationEvents,
  listMySupport,
  listSessions,
  type AuthenticationEvent,
  type MySupportRow,
  type Principal,
  type SessionSummary,
} from "@/lib/api/identity";
import type { ApiError } from "@/lib/api/client";
import { currentSession } from "@/lib/authz-inbox";
import { SUPPORT_REASONS, endedBy, supportStatus } from "@/lib/support-access";
import { formatDateTime } from "@/lib/format";

// Support Desk (11 Dec 2026): a support agent's queue of the people who asked
// them for help, and, while working under an approved request, a read-only view
// of that one person. The agent never signs in as them: every read goes out
// under the agent's own session, naming the grant, and is recorded against it.

export const metadata: Metadata = { title: "Support Desk | Zoiko Suite" };

const BASE = "/admin/support";

/** Read once per request, outside render. */
function requestTime(): number {
  return Date.now();
}

function personOf(r: MySupportRow): string {
  return r.subject_name || r.subject_principal_id || "—";
}

function queueRegister(rows: MySupportRow[], error: ApiError | null, now: number, me: string, workingOn: string | undefined): RegisterSpec {
  const list: Row[] = rows.map((r) => {
    const st = supportStatus(r, now);
    const working = workingOn === r.support_context_id;
    return {
      id: r.support_context_id,
      idLabel: r.ticket_ref,
      search: `${r.ticket_ref} ${personOf(r)} ${r.justification}`,
      facets: { status: st.key },
      cells: [
        <TwoLine key="p" primary={personOf(r)} secondary="Asked for help" />,
        <span key="w" className="text-[12px]">{SUPPORT_REASONS.find(([c]) => c === r.reason_code)?.[1] ?? r.reason_code}</span>,
        <Badge key="s" tone={working ? "info" : st.tone}>
          {working ? "Working now" : st.label}
        </Badge>,
        <span key="a" className="text-[12px] text-slate-500">{ago(r.granted_at, now)}</span>,
        <span key="e" className="text-[12px] text-slate-500">{st.key === "ACTIVE" ? formatDateTime(r.expires_at) : "—"}</span>,
      ],
    };
  });
  return {
    base: BASE,
    noun: "requests",
    idColumn: "Ticket",
    columns: [{ label: "Person" }, { label: "What for" }, { label: "Status" }, { label: "Asked" }, { label: "Ends" }],
    rows: list,
    filters: [
      {
        name: "status",
        allLabel: "All states",
        options: [["PENDING_APPROVAL", "Awaiting approval"], ["ACTIVE", "Active"], ["ENDED", "Ended"], ["EXPIRED", "Expired"]],
      },
    ],
    searchPlaceholder: "Search ticket, person or description",
    empty: "Nobody has asked you for help yet. People choose you from Get support on their Sign-in security page.",
    error,
    what: "support requests",
    problem: identityProblem("support requests"),
    drawer: (id, links) => {
      const r = rows.find((x) => x.support_context_id === id);
      if (!r) return null;
      const st = supportStatus(r, now);
      const working = workingOn === r.support_context_id;
      let actions;
      if (st.key === "ACTIVE") {
        actions = (
          <>
            {working ? (
              <ActionDialog
                label="Stop working"
                tone="secondary"
                title="Stop working on this account"
                description="You go back to your own access. The request stays active until it ends, so you can start again."
                action={supportWorkCommand}
                refreshOnClose
                hidden={{ command: "stop" }}
                submitLabel="Stop"
              />
            ) : (
              <ActionDialog
                label="Start working"
                tone="accent"
                title={`Work on ${personOf(r)}'s account`}
                description="You will read their profile, sessions and sign-in history under this request, as yourself. Every read is recorded against it. You cannot change anything except refreshing their access cache."
                action={supportWorkCommand}
                refreshOnClose
                hidden={{ command: "start", id: r.support_context_id, subject: r.subject_principal_id ?? "", subject_name: personOf(r) }}
                submitLabel="Start working"
              />
            )}
            <ActionDialog
              label="End access"
              tone="danger"
              title="End this support access"
              description="You stop seeing their records at once, for good. They can ask again if they need more help."
              action={supportWorkCommand}
              refreshOnClose
              hidden={{ command: "end", id: r.support_context_id }}
              submitLabel="End access"
            />
          </>
        );
      } else if (st.key === "PENDING_APPROVAL") {
        actions = <DrawerNote>Waiting for an administrator to approve. You cannot see anything until then.</DrawerNote>;
      } else {
        actions = <DrawerNote>{endedBy(r, me) || "This access has ended."}</DrawerNote>;
      }
      return (
        <DetailDrawer
          heading="Support request"
          closeHref={links.close}
          icon={LifeBuoy}
          title={`Ticket ${r.ticket_ref}`}
          subtitle={r.support_context_id}
          status={working ? { label: "Working now", tone: "info" } : st}
          actions={actions}
        >
          <DrawerFacts
            items={[
              { label: "Person", value: personOf(r) },
              { label: "What for", value: SUPPORT_REASONS.find(([c]) => c === r.reason_code)?.[1] ?? r.reason_code },
              { label: "Their description", value: r.justification },
              { label: st.key === "PENDING_APPROVAL" ? "Asked" : "Started", value: formatDateTime(r.granted_at) },
              { label: "Ends", value: st.key === "ACTIVE" ? formatDateTime(r.expires_at) : "—" },
              ...(r.revoked_at ? [{ label: "Ended", value: `${formatDateTime(r.revoked_at)} · ${endedBy(r, me)}` }] : []),
            ]}
          />
        </DetailDrawer>
      );
    },
  };
}

const EVENT: Record<string, string> = {
  LOGIN: "Sign-in",
  FAILED_LOGIN: "Failed sign-in",
  STEP_UP: "Step-up",
  MFA_CHALLENGE: "Second-factor check",
  LOGOUT: "Sign-out",
  SESSION_INVALIDATED: "Session ended",
  PASSWORD_RESET: "Password reset",
};

type Read<T> = { ok: true; data: T } | { ok: false; error: ApiError };

/** The read-only view of the person being helped, read under the grant. */
function WorkingView(props: {
  name: string;
  principal: Read<Principal>;
  sessions: Read<{ items: SessionSummary[] }>;
  events: Read<{ items: AuthenticationEvent[] }>;
  now: number;
}) {
  const refused = (e: ApiError) =>
    e.status === 403 ? "Refused: your support access has ended or does not cover this." : `Could not be read (${e.message}).`;
  return (
    <PanelGrid>
      <ConsolePanel title={`${props.name}: profile`} description="Read under your support request">
        {props.principal.ok ? (
          <DrawerFacts
            items={[
              { label: "Name", value: props.principal.data.display_name },
              { label: "Email", value: props.principal.data.email },
              { label: "Status", value: props.principal.data.status },
              { label: "Kind", value: props.principal.data.principal_type },
              { label: "Since", value: formatDateTime(props.principal.data.created_at) },
            ]}
          />
        ) : (
          <PanelNote>{refused(props.principal.error)}</PanelNote>
        )}
      </ConsolePanel>
      <ConsolePanel title="Their sessions" description="Newest 10">
        {!props.sessions.ok ? (
          <PanelNote>{refused(props.sessions.error)}</PanelNote>
        ) : props.sessions.data.items.length === 0 ? (
          <PanelNote>No sessions.</PanelNote>
        ) : (
          <ul className="divide-y divide-slate-100 text-[12px] dark:divide-slate-800">
            {props.sessions.data.items.slice(0, 10).map((s) => (
              <li key={s.session_context_id} className="flex items-center justify-between gap-3 py-2">
                <span>{ago(s.issued_at, props.now)}</span>
                <span className="text-slate-500">{s.mfa_verified ? "MFA" : "Password"}</span>
                <Badge tone={s.state === "ACTIVE" ? "success" : "neutral"}>{s.state.toLowerCase()}</Badge>
              </li>
            ))}
          </ul>
        )}
      </ConsolePanel>
      <ConsolePanel title="Their sign-in history" description="Newest 10">
        {!props.events.ok ? (
          <PanelNote>{refused(props.events.error)}</PanelNote>
        ) : props.events.data.items.length === 0 ? (
          <PanelNote>No sign-ins recorded.</PanelNote>
        ) : (
          <ul className="divide-y divide-slate-100 text-[12px] dark:divide-slate-800">
            {props.events.data.items.slice(0, 10).map((e) => (
              <li key={e.event_id} className="flex items-center justify-between gap-3 py-2">
                <span>{EVENT[e.event_type] ?? e.event_type}</span>
                <span className="text-slate-500">{ago(e.occurred_at, props.now)}</span>
                <Badge tone={e.outcome === "SUCCESS" ? "success" : "danger"}>{e.outcome.toLowerCase()}</Badge>
              </li>
            ))}
          </ul>
        )}
      </ConsolePanel>
    </PanelGrid>
  );
}

export default async function SupportDeskPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const params = await searchParams;
  const query: Query = Object.fromEntries(Object.entries(params).map(([k, v]) => [k, Array.isArray(v) ? v[0] : v]));
  query.tab = "queue";

  const current = await currentSession();
  if (!current || !current.session.envelopeJwt) {
    return (
      <div className="mx-auto max-w-3xl">
        <div className="rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
          <SignInAgain returnTo={BASE} />
        </div>
      </div>
    );
  }
  const now = requestTime();
  const me = current.identity.principalId;
  const read = await listMySupport(current.identity);
  const rows = read.ok ? read.data.items.filter((r) => r.my_role === "helper") : [];
  const working = current.session.supportContextId;
  const subject = current.session.supportSubjectId;

  const views =
    working && subject
      ? await Promise.all([
          getPrincipalAs(current.identity, subject),
          listSessions(current.identity, { principalId: subject, pageSize: 10 }),
          listAuthenticationEvents(current.identity, { principalId: subject, pageSize: 10 }),
        ])
      : null;

  const states = rows.map((r) => supportStatus(r, now).key);
  const count = (k: string) => states.filter((s) => s === k).length;
  const spec = queueRegister(rows, read.ok ? null : read.error, now, me, working);
  const workingRow = rows.find((r) => r.support_context_id === working);
  const name = current.session.supportSubjectName || (workingRow ? personOf(workingRow) : "this person");

  return (
    <div className="space-y-5">
      <PageHeader
        title="Support Desk"
        description="People who asked you for help. Once an administrator approves, you can read their records as yourself, until it ends."
        actions={
          working ? (
            <>
              <ActionDialog
                label="Refresh their access"
                tone="secondary"
                title={`Refresh ${name}'s access cache`}
                description="Their next page load reads what they may do afresh: the fix when a role they were just given does not show up yet. This is the only change support access allows."
                action={supportWorkCommand}
                refreshOnClose
                hidden={{ command: "refresh_cache" }}
                submitLabel="Refresh"
              />
              <ActionDialog
                label="Stop working"
                tone="accent"
                title="Stop working on this account"
                description="You go back to your own access."
                action={supportWorkCommand}
                refreshOnClose
                hidden={{ command: "stop" }}
                submitLabel="Stop"
              />
            </>
          ) : undefined
        }
      />

      <KpiGrid>
        <KpiCard label="Asked you" value={read.ok ? rows.length : "—"} icon={Inbox} tone="navy" status="All requests" helper="As their helper" />
        <KpiCard
          label="Awaiting approval"
          value={read.ok ? count("PENDING_APPROVAL") : "—"}
          icon={Clock3}
          tone={count("PENDING_APPROVAL") > 0 ? "amber" : "neutral"}
          status="Not visible yet"
          helper="An administrator approves"
        />
        <KpiCard
          label="Active"
          value={read.ok ? count("ACTIVE") : "—"}
          icon={CheckCircle2}
          tone={count("ACTIVE") > 0 ? "green" : "neutral"}
          status="You may read"
          helper="Until it ends"
        />
        <KpiCard
          label="Working on"
          value={working ? name : "Nobody"}
          icon={Eye}
          tone={working ? "navy" : "neutral"}
          status={working ? "Reads recorded" : "Your own access"}
          helper={working ? `Request ${workingRow?.ticket_ref ?? working}` : "Start from a request"}
        />
        <KpiCard
          label="Ended"
          value={read.ok ? count("ENDED") + count("EXPIRED") : "—"}
          icon={UserRound}
          tone="neutral"
          status="No access"
          helper="Ended or expired"
        />
      </KpiGrid>

      {views && <WorkingView name={name} principal={views[0]} sessions={views[1]} events={views[2]} now={now} />}

      <RegisterCard active="queue" tabs={[{ key: "queue", label: "Asked you", count: read.ok ? rows.length : null, href: hrefAt(BASE, { tab: "queue" }) }]}>
        <RegisterView spec={spec} query={query} />
      </RegisterCard>

      <ControlsFooter right="identity-context-svc · authorization-svc · live data">
        Required controls: the person asks for themselves · an administrator other than the two of you approves · you read as yourself,
        one person, for the window they chose · every read is recorded against the request · either of you can end it at once
      </ControlsFooter>
    </div>
  );
}
