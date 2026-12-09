// GET /admin/obligations/export — the Obligation Register as CSV.
//
// The ticked rows (?ids=…, repeated) or, when none is ticked, every row under
// the register's current tab, search and filters. Read with the caller's own
// identity, so the file holds exactly what the page shows them.

import { cookies } from "next/headers";
import { NextResponse, type NextRequest } from "next/server";
import { SESSION_COOKIE, decodeSession, toIdentity } from "@/lib/auth";
import { loadConsole } from "@/components/admin/obligations/console/data";
import { SOURCE_LABEL, STATE_LABEL, filterRows, inTab, tabOf, type Row } from "@/components/admin/obligations/console/model";

function csvCell(v: unknown): string {
  const s = v === null || v === undefined ? "" : Array.isArray(v) ? v.join("; ") : String(v);
  // Neutralise spreadsheet formula injection (=, +, -, @ at the start of a cell).
  const safe = /^[=+\-@]/.test(s) ? `'${s}` : s;
  return /[",\n\r]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

export async function GET(request: NextRequest) {
  const store = await cookies();
  const session = decodeSession(store.get(SESSION_COOKIE)?.value);
  if (!session?.principalId || !session.tenantId) {
    return NextResponse.json({ error: "sign in again" }, { status: 401 });
  }
  const sp = request.nextUrl.searchParams;
  const data = await loadConsole(toIdentity(session));
  if (data.obligations.error) {
    return NextResponse.json({ error: data.obligations.error.message }, { status: data.obligations.error.status ?? 502 });
  }

  const ids = new Set(sp.getAll("ids"));
  const rows = ids.size
    ? data.model.rows.filter((r) => ids.has(r.id))
    : filterRows(data.model.rows, {
        q: sp.get("q") ?? undefined,
        entity: sp.get("entity") ?? undefined,
        jurisdiction: sp.get("jurisdiction") ?? undefined,
        source: sp.get("source") ?? undefined,
        status: sp.get("status") ?? undefined,
      }).filter((r) => inTab(r, tabOf(sp.get("tab") ?? undefined)));

  const columns: [string, (r: Row) => unknown][] = [
    ["Obligation ID", (r) => r.code],
    ["Title", (r) => (r.untitled ? "" : r.title)],
    ["Description", (r) => r.description],
    ["Entity", (r) => r.entityName],
    ["Jurisdiction", (r) => r.jurisdictionCode],
    ["Due date", (r) => r.dueDate.slice(0, 10)],
    ["Owner", (r) => (r.owner ? r.ownerName : "")],
    ["Responsible function", (r) => r.func],
    ["Status", (r) => STATE_LABEL[r.state]],
    ["Stored status", (r) => r.status],
    ["Lifecycle", (r) => r.lifecycle],
    ["Source", (r) => SOURCE_LABEL[r.group]],
    ["Source type", (r) => r.sourceType],
    ["Source document", (r) => r.sourceRef],
    ["Severity", (r) => r.severity],
    ["Type", (r) => r.type],
    ["Evidence items", (r) => r.evidence.length],
    ["Pending reviews", (r) => r.reviews.length],
    ["Created", (r) => new Date(r.createdAt).toISOString()],
    ["Obligation UUID", (r) => r.id],
  ];
  const lines = [columns.map(([h]) => csvCell(h)).join(",")];
  for (const r of rows) lines.push(columns.map(([, get]) => csvCell(get(r))).join(","));
  const stamp = new Date().toISOString().slice(0, 19).replace(/[-:]/g, "").replace("T", "-");
  return new NextResponse("﻿" + lines.join("\r\n") + "\r\n", {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="obligations-${stamp}.csv"`,
      "Cache-Control": "no-store",
    },
  });
}
