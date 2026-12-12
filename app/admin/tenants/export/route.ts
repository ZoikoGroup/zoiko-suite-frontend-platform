// GET /admin/tenants/export — the Tenants & Entities register as CSV.
//
// The ticked rows (?ids=<kind>:<uuid>, repeated) or, when none is ticked,
// every row under the current tab, search and filters. Read with the caller's
// own identity, so the file holds exactly what the page shows them.

import { NextResponse, type NextRequest } from "next/server";
import { currentSession } from "@/lib/authz-inbox";
import { person } from "@/lib/directory";
import { loadTenants } from "@/components/admin/tenants/console/data";
import { boundaryRows, entityRows, eventRows, tabOf, tenantRows, toCsv, type Query } from "@/lib/tenants-console";

export async function GET(request: NextRequest) {
  const current = await currentSession();
  if (!current) return NextResponse.json({ error: "sign in again" }, { status: 401 });

  const sp = request.nextUrl.searchParams;
  const query: Query = { q: sp.get("q") ?? undefined, status: sp.get("status") ?? undefined, region: sp.get("region") ?? undefined, kind: sp.get("kind") ?? undefined };
  const tab = tabOf({ tab: sp.get("tab") ?? undefined });
  const ids = new Set(sp.getAll("ids"));
  const pick = <T extends { key: string }>(list: T[]) => (ids.size ? list.filter((r) => ids.has(r.key)) : list);

  const { model } = await loadTenants(current.identity);
  let csv: string;
  if (tab === "entities") {
    csv = toCsv(
      ["Entity code", "Legal name", "Trading name", "Type", "Jurisdiction", "Data region", "Parent", "Status", "Needs review", "Entity ID"],
      pick(entityRows(model, query)).map((r) => [
        r.ref,
        r.name,
        r.entity.trading_name ?? "",
        r.type,
        r.jurisdiction ? `${r.jurisdiction.code} ${r.jurisdiction.name}` : r.entity.primary_jurisdiction_id,
        r.region?.name ?? "",
        r.parent?.name ?? "",
        r.status.label,
        r.review.join(" "),
        r.id,
      ]),
    );
  } else if (tab === "boundaries") {
    csv = toCsv(
      ["Policy code", "Name", "Data rule", "Region", "Entities", "If a request breaks it", "Status", "Tenant default", "Policy ID"],
      pick(boundaryRows(model, query)).map((r) => [r.ref, r.name, r.mode, r.region?.name ?? "", r.entities.length, r.conflict, r.status.label, r.isDefault ? "Yes" : "No", r.id]),
    );
  } else if (tab === "history") {
    csv = toCsv(
      ["When", "Change", "Record", "By", "Detail", "Status"],
      pick(eventRows(model, query)).map((r) => [r.at, r.label, r.subject?.name ?? "", r.actor ? person(r.actor).name : "System", r.detail, r.status.label]),
    );
  } else {
    csv = toCsv(
      ["ID", "Name", "Kind", "Environment", "Primary region", "Entities", "Users", "Status", "Record ID"],
      pick(tenantRows(model, query)).map((r) => [r.ref, r.name, r.kind === "tenant" ? "Tenant" : "Workspace", r.env, r.region?.name ?? "", r.entities, r.users ?? "", r.status.label, r.id]),
    );
  }

  const stamp = new Date().toISOString().slice(0, 10);
  return new NextResponse(csv, {
    headers: {
      "content-type": "text/csv; charset=utf-8",
      "content-disposition": `attachment; filename="tenants-${tab}-${stamp}.csv"`,
      "cache-control": "no-store",
    },
  });
}
