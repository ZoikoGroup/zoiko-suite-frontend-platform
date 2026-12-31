"use server";

// One Server Action for the Round 2 Legal console (fe1). The session is verified here and the command must be one in
// the whitelist (lib/legal-r2-fe1-commands.ts). The services authorize each step; their refusal is shown with its
// reason code. A success is reported from the service's response and the page is re-read: nothing is shown as
// certified, approved or applied before the service says so.

import { cookies } from "next/headers";
import { refresh } from "next/cache";
import { SESSION_COOKIE, decodeSession } from "@/lib/auth";
import { apiPost } from "@/lib/api/client";
import { R2_COMMAND_BY_KEY, classifyRefusal, confirmedStatus } from "@/lib/legal-r2-fe1-commands";
import type { R2State } from "./state";

export async function runR2Action(_prev: R2State, fd: FormData): Promise<R2State> {
  const store = await cookies();
  const session = decodeSession(store.get(SESSION_COOKIE)?.value);
  if (!session?.email) return { status: "unauthorized", message: "Your session has expired. Sign in again; nothing was changed.", code: "" };

  const cmd = R2_COMMAND_BY_KEY.get(String(fd.get("command") ?? ""));
  if (!cmd) return { status: "error", message: "Unknown command.", code: "" };
  const bad = (message: string): R2State => ({ status: "error", message, code: "" });

  const id = String(fd.get("record_id") ?? "").trim();
  const sub = String(fd.get("sub_id") ?? "").trim();
  if (cmd.key !== "ip_constraint_create" && cmd.key !== "signing_profile_create" && !id) return bad("No record is selected.");
  if (cmd.needsSub && !sub) return bad("Pick the item this applies to.");
  if (cmd.confirm && String(fd.get("confirm") ?? "") !== "on") return bad("Confirm that you intend this. It is recorded in the legal history.");
  const key = String(fd.get("correlation_id") ?? "").trim();
  if (!key) return bad("A correlation id is required; it is the idempotency key.");
  const entity = String(fd.get("legal_entity_id") ?? "").trim() || session.legalEntityId || "";
  if (!entity) return bad("No legal entity is selected.");

  const values: Record<string, string> = {};
  for (const f of cmd.fields) values[f.name] = String(fd.get(f.name) ?? "");
  const built = cmd.body(values, session.principalId);
  if (!built.ok) return bad(built.message);

  const body = built.body;
  const rawVersion = String(fd.get("expected_version") ?? "").trim();
  const version = Number(rawVersion);
  const hasVersion = Number.isInteger(version) && version >= 1;
  if (cmd.version === "mandatory" && !hasVersion) return { status: "version_required", message: "This page does not hold the version of the record. Reload the record and try again. Nothing was sent.", code: "expected_version_required" };
  if (cmd.version !== "none" && hasVersion) body.expected_version = version;

  const path = cmd.path(id, sub) + (cmd.entityQuery ? `?legal_entity_id=${encodeURIComponent(entity)}` : "");
  const result = await apiPost<unknown>(cmd.service, path, body, {
    identity: { principalId: session.principalId, tenantId: session.tenantId, legalEntityId: entity },
    correlationId: key,
    idempotencyKey: key,
  });

  if (!result.ok) {
    const c = classifyRefusal(result.error.status, result.error.message, result.error.body);
    return { status: c.outcome === "ok" ? "error" : c.outcome, message: c.text, code: c.code };
  }
  refresh();
  const c = confirmedStatus(cmd, result.data);
  return { status: "ok", message: c.message, confirmed: c.confirmed };
}
