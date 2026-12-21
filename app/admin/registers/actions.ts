"use server";

// One Server Action for every write in the Corporate & Legal Registers console.
//
// Server Actions are reachable by direct POST, so the session is verified here and the command must be one named
// in the whitelist (lib/register-commands.ts): a crafted request cannot reach any other route through it. The
// services authorize each command; a refusal is shown as the service gave it.

import { cookies } from "next/headers";
import { refresh } from "next/cache";
import { SESSION_COOKIE, decodeSession } from "@/lib/auth";
import { apiPost, apiPut } from "@/lib/api/client";
import { COMMAND_BY_KEY, buildBody, resolvePath } from "@/lib/register-commands";
import { explainConflict } from "@/lib/legal-extra-commands";
import { withEntityQuery } from "@/lib/legal-governance-commands";
import { describeSignatureResult, explainProviderRefusal } from "@/lib/legal-signature-commands";
import { describeFilingResult } from "@/lib/legal-share-filing-commands";
import { describeEvidenceLinkResult } from "@/lib/legal-evidence-link-commands";
import { describeRosterResult } from "@/lib/legal-roster-commands";
import { describeDeadlineResult } from "@/lib/legal-licence-commands";
import { VERSION_CONFLICT_MESSAGE, isVersionConflict, withExpectedVersion } from "@/lib/versioned-commands";
import type { CommandState } from "./state";

const EXPIRED = "Your session has expired — sign in again.";

export async function runCommandAction(_prev: CommandState, formData: FormData): Promise<CommandState> {
  const store = await cookies();
  const session = decodeSession(store.get(SESSION_COOKIE)?.value);
  if (!session?.email) return { status: "unauthorized", message: EXPIRED };

  const cmd = COMMAND_BY_KEY.get(String(formData.get("command") ?? ""));
  if (!cmd) return { status: "error", message: "Unknown command." };

  const id = String(formData.get("record_id") ?? "").trim();
  const sub = String(formData.get("sub_id") ?? "").trim();
  if (cmd.kind !== "entity" && !id) return { status: "error", message: "No record is selected." };
  if (cmd.needsSub && !sub) return { status: "error", message: "Pick the item this applies to." };
  if (cmd.danger && String(formData.get("confirm") ?? "") !== "on") {
    return { status: "error", message: "Confirm that you intend this. It is recorded and may be final." };
  }

  const entityId = String(formData.get("legal_entity_id") ?? "").trim() || session.legalEntityId || "";
  const values: Record<string, string> = {};
  for (const f of cmd.fields) values[f.name] = String(formData.get(f.name) ?? "");
  const built = buildBody(cmd, values, entityId, session.principalId, sub, id);
  if (!built.ok) return { status: "error", message: built.message };

  const key = String(formData.get("correlation_id") ?? "").trim();
  if (!key) return { status: "error", message: "A correlation id is required; it is the idempotency key." };

  if (cmd.entityQuery && !entityId) return { status: "error", message: "No legal entity is selected." };
  const send = cmd.method === "PUT" ? apiPut : apiPost;
  const result = await send<unknown>(cmd.service, withEntityQuery(cmd, resolvePath(cmd, id, sub, values), entityId), withExpectedVersion(cmd.key, built.body, String(formData.get("expected_version") ?? "")), {
    identity: { principalId: session.principalId, tenantId: session.tenantId, legalEntityId: entityId || session.legalEntityId },
    correlationId: key,
    idempotencyKey: key,
    purposeContext: cmd.purpose,
  });

  if (!result.ok) {
    const { status, message } = result.error;
    if (status === 401) return { status: "unauthorized", message: EXPIRED };
    if (status === 403) return { status: "refused", message: message || "You do not hold the permission this needs." };
    if (status === 404) return { status: "error", message: "The service does not show this record to you." };
    if (isVersionConflict(status ?? 0, message || "")) return { status: "conflict", message: VERSION_CONFLICT_MESSAGE };
    if (status === 409 || status === 422) return { status: "conflict", message: explainConflict(message) };
    const provider = explainProviderRefusal(status, message || "");
    if (provider) return { status: "error", message: provider };
    return { status: "error", message: message || "The service could not complete this." };
  }

  refresh();
  const note = describeSignatureResult(cmd.key, result.data) ?? describeFilingResult(cmd.key, result.data) ?? describeEvidenceLinkResult(cmd.key, result.data) ?? describeRosterResult(cmd.key, result.data) ?? describeDeadlineResult(cmd.key, result.data);
  return note ? note : { status: "ok", message: cmd.done };
}
