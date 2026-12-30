// The governed commands of the Identity page's Federation tab: connect an
// enterprise identity provider, approve or reject a proposed version against
// its fingerprint, suspend / resume / revoke, rotate the signing-key location,
// refresh the keys, and link a person to their subject there. Each is one
// dialog posting to identityCommand; identity-context-svc refuses what a
// person may not do (approving their own proposal, acting without the
// federation grants) and the dialog shows its answer.

import type { ReactNode } from "react";
import { KeyRound, Link2, Plug, RefreshCw } from "lucide-react";
import { DrawerFacts, DrawerNote } from "@/components/admin/console";
import { ActionDialog } from "@/components/admin/authorization/kit/ActionDialog";
import { Field, FieldGrid, SelectField, TextArea } from "@/components/admin/authorization/ui";
import { identityCommand } from "@/app/admin/identity/actions";
import { formatDateTime } from "@/lib/format";
import type { ApiResult } from "@/lib/api/client";
import type { FederationConnection, FederationConnectionDetail, FederationLink, FederationLogin, FederationVersion } from "@/lib/api/identity";

const ALGS = ["RS256", "PS256", "ES256", "RS384"] as const;

function ConfigFields({ v }: { v?: FederationVersion["config"] }) {
  const algs = v?.allowed_algs ?? ["RS256"];
  return (
    <>
      <Field name="issuer" label="Issuer" defaultValue={v?.issuer} placeholder="https://login.example.com" required />
      <FieldGrid>
        <Field name="audience" label="Client id (audience)" defaultValue={v?.audience} required />
        <Field name="max_token_age_seconds" label="Oldest token accepted (seconds)" type="number" min={30} max={3600} defaultValue={v?.max_token_age_seconds ?? 300} />
      </FieldGrid>
      <Field name="jwks_uri" label="Signing keys (JWKS URL)" defaultValue={v?.jwks_uri} placeholder="https://login.example.com/.well-known/jwks.json" required />
      <fieldset className="text-[12.5px]">
        <legend className="mb-1 text-xs font-medium text-slate-600 dark:text-slate-400">Signature algorithms</legend>
        <div className="flex flex-wrap gap-3">
          {ALGS.map((a) => (
            <label key={a} className="flex items-center gap-1.5">
              <input type="checkbox" name="allowed_algs" value={a} defaultChecked={algs.includes(a)} /> {a}
            </label>
          ))}
        </div>
      </fieldset>
      <Field name="mfa_amr_values" label="Second-factor values it asserts (amr)" optional defaultValue={(v?.mfa_amr_values ?? ["mfa"]).join(", ")} hint="A sign-in without one of these is refused when two-step sign-in is required." />
      <FieldGrid>
        <SelectField
          name="outage_behavior"
          label="If its keys cannot be fetched"
          options={[
            ["FAIL_CLOSED", "Refuse sign-ins"],
            ["CACHED_KEYS", "Use the keys already fetched"],
          ]}
          defaultValue={v?.outage_behavior ?? "FAIL_CLOSED"}
        />
        {/* 0 (the FAIL_CLOSED default) is not a grace: leave the box empty. The service checks the range. */}
        <Field name="key_grace_seconds" label="For how long (seconds)" type="number" optional defaultValue={v?.key_grace_seconds || ""} />
      </FieldGrid>
      <label className="flex items-center gap-2 text-[12.5px]">
        <input type="checkbox" name="jit_enabled" defaultChecked={v?.jit_enabled} /> Create a person at their first sign-in (just-in-time)
      </label>
    </>
  );
}

/** The Federation tab's header command: connect an identity provider (v1, awaiting approval). */
export function ConnectIdpDialog() {
  return (
    <ActionDialog
      label="Connect identity provider"
      icon={<Plug className="h-4 w-4" />}
      tone="accent"
      title="Connect an enterprise identity provider"
      description="Proposes version 1 of the connection. Nobody signs in through it until someone else approves it against its fingerprint."
      action={identityCommand}
      refreshOnClose
      hidden={{ command: "fed_configure" }}
      submitLabel="Propose connection"
      variant="drawer"
    >
      <Field name="name" label="Name" placeholder="e.g. Acme Corp Entra ID" required />
      <ConfigFields />
    </ActionDialog>
  );
}

/** What can be done to one connection now, by its state and who is looking. */
export function ConnectionCommands({ c, d, me }: { c: FederationConnection; d: FederationConnectionDetail | null; me: string }) {
  const latest = d?.versions?.find((v) => v.version === c.latest_version);
  const pending = latest?.status === "PENDING_APPROVAL" ? latest : undefined;
  const current = d?.versions?.find((v) => v.version === (c.active_version ?? c.latest_version));
  const out: ReactNode[] = [];
  if (pending && pending.created_by !== me) {
    out.push(
      <ActionDialog
        key="approve"
        label={`Approve v${pending.version}`}
        tone="accent"
        title={`Approve version ${pending.version}`}
        description="You approve exactly the configuration with this fingerprint; a different one is refused. It takes effect at once."
        action={identityCommand}
        refreshOnClose
        hidden={{ command: "fed_approve", id: c.connection_id, version: pending.version, fingerprint: pending.fingerprint }}
        submitLabel="Approve"
      >
        <p className="break-all rounded bg-slate-50 p-2 font-mono text-[11px] dark:bg-slate-800">{pending.fingerprint}</p>
        <TextArea name="reason" label="Why it is right" required minLength={5} />
      </ActionDialog>,
      <ActionDialog
        key="reject"
        label={`Reject v${pending.version}`}
        tone="danger"
        title={`Reject version ${pending.version}`}
        action={identityCommand}
        refreshOnClose
        hidden={{ command: "fed_reject", id: c.connection_id, version: pending.version }}
        submitLabel="Reject"
      >
        <TextArea name="reason" label="Why" required minLength={5} />
      </ActionDialog>,
    );
  } else if (pending) {
    out.push(<DrawerNote key="own">You proposed version {pending.version}: someone else approves it.</DrawerNote>);
  }
  if (c.status !== "REVOKED") {
    const move = c.status === "SUSPENDED" ? "resume" : c.active_version ? "suspend" : null;
    if (move)
      out.push(
        <ActionDialog
          key={move}
          label={move === "suspend" ? "Suspend" : "Resume"}
          tone="secondary"
          title={move === "suspend" ? "Suspend this connection" : "Resume this connection"}
          description={move === "suspend" ? "No one signs in through it until it is resumed." : "Sign-ins through it are admitted again."}
          action={identityCommand}
          refreshOnClose
          hidden={{ command: `fed_${move}`, id: c.connection_id }}
          submitLabel={move === "suspend" ? "Suspend" : "Resume"}
        >
          <TextArea name="reason" label="Why" required minLength={5} />
        </ActionDialog>,
      );
    out.push(
      <ActionDialog
        key="refresh"
        label="Refresh keys"
        icon={<RefreshCw className="h-3.5 w-3.5" />}
        tone="secondary"
        title="Fetch the signing keys now"
        description="Reads the keys from the approved location at once, instead of waiting for the next scheduled fetch."
        action={identityCommand}
        refreshOnClose
        hidden={{ command: "fed_refresh", id: c.connection_id }}
        submitLabel="Fetch keys"
      />,
      // One proposal at a time: the service refuses a new version while one awaits approval (409).
      ...(pending
        ? []
        : [
      <ActionDialog
        key="rotate"
        label="Move keys"
        icon={<KeyRound className="h-3.5 w-3.5" />}
        tone="secondary"
        title="Point to a new signing-key location"
        description="Proposes a new version that differs only in where the keys are read; it takes effect once someone else approves it."
        action={identityCommand}
        refreshOnClose
        hidden={{ command: "fed_rotate", id: c.connection_id }}
        submitLabel="Propose"
      >
        <Field name="jwks_uri" label="New JWKS URL" defaultValue={current?.config.jwks_uri} required />
      </ActionDialog>,
      <ActionDialog
        key="version"
        label="Change settings"
        tone="secondary"
        title="Propose the next version"
        description="Every change is a new version with its own fingerprint, approved by someone else before it takes effect."
        action={identityCommand}
        refreshOnClose
        hidden={{ command: "fed_configure", id: c.connection_id }}
        submitLabel="Propose version"
        variant="drawer"
      >
        <ConfigFields v={current?.config} />
      </ActionDialog>,
          ]),
      <ActionDialog
        key="revoke"
        label="Revoke"
        tone="danger"
        title="Revoke this connection for good"
        description="No sign-in is admitted through it again, and the people linked through it are suspended from it. It cannot be undone; the record stays."
        action={identityCommand}
        refreshOnClose
        hidden={{ command: "fed_revoke", id: c.connection_id }}
        submitLabel="Revoke"
      >
        <TextArea name="reason" label="Why" required minLength={5} />
      </ActionDialog>,
    );
  }
  return out.length ? <>{out}</> : <DrawerNote>Revoked: nothing more can be done with it. Its record stays.</DrawerNote>;
}

/** Recent sign-ins through the connection and the people linked through it, with "Link a person". */
export function ConnectionActivity({
  c,
  logins,
  links,
  people,
  options,
}: {
  c: FederationConnection;
  logins: ApiResult<FederationLogin[]> | null;
  links: ApiResult<FederationLink[]> | null;
  people: Map<string, string>;
  options: (readonly [string, string])[];
}) {
  const name = (id?: string) => (id ? people.get(id) ?? id : "—");
  return (
    <>
      <section className="mt-4 rounded-lg border border-slate-200 p-3 dark:border-slate-800" data-testid="fed-logins">
        <h4 className="mb-2 text-[12.5px] font-semibold text-navy-950 dark:text-slate-100">Recent sign-ins through it</h4>
        {!logins ? null : !logins.ok ? (
          <DrawerNote>{`Sign-ins could not be read (${logins.error.status ?? logins.error.kind}).`}</DrawerNote>
        ) : logins.data.length === 0 ? (
          <DrawerNote>No one has signed in through it yet.</DrawerNote>
        ) : (
          <DrawerFacts
            items={logins.data.slice(0, 8).map((l) => ({
              label: formatDateTime(l.created_at),
              value: `${l.outcome.toLowerCase()} · ${l.principal_id ? name(l.principal_id) : l.subject}${l.reason ? ` · ${l.reason}` : ""}${l.mfa_asserted ? " · second factor" : ""}`,
            }))}
          />
        )}
      </section>
      <section className="mt-3 rounded-lg border border-slate-200 p-3 dark:border-slate-800" data-testid="fed-links">
        <h4 className="mb-2 flex items-center justify-between text-[12.5px] font-semibold text-navy-950 dark:text-slate-100">
          <span>People linked through it</span>
          {c.status !== "REVOKED" && (
            <ActionDialog
              label="Link a person"
              icon={<Link2 className="h-3.5 w-3.5" />}
              tone="secondary"
              size="sm"
              title="Link a person to their identity there"
              description="Their sign-in through this provider then reaches this person, by the provider's stable subject (never by email)."
              action={identityCommand}
              refreshOnClose
              hidden={{ command: "fed_link", id: c.connection_id }}
              submitLabel="Link"
            >
              <SelectField name="principal_id" label="Person" options={options} />
              <Field name="subject" label="Their subject at the provider" placeholder="the sub claim, e.g. 00u1abcd…" required />
            </ActionDialog>
          )}
        </h4>
        {!links ? null : !links.ok ? (
          <DrawerNote>{`Links could not be read (${links.error.status ?? links.error.kind}).`}</DrawerNote>
        ) : links.data.length === 0 ? (
          <DrawerNote>No one is linked through it.</DrawerNote>
        ) : (
          <DrawerFacts
            items={links.data.slice(0, 12).map((l) => ({
              label: name(l.principal_id),
              value: `${l.subject} · ${l.status.toLowerCase()} · ${l.link_source.toLowerCase().replaceAll("_", " ")}${l.last_login_at ? ` · last ${formatDateTime(l.last_login_at)}` : ""}`,
            }))}
          />
        )}
      </section>
    </>
  );
}
