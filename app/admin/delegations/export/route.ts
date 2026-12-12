// GET /admin/delegations/export — the delegation register as CSV.
//
// Every grant under the register's current tab (register / queue / expiring),
// search and filters. Read with the caller's own identity, so the file holds
// exactly what the page shows them.

import { cookies } from "next/headers";
import { NextResponse, type NextRequest } from "next/server";
import { SESSION_COOKIE, decodeSession, toIdentity } from "@/lib/auth";
import { loadDelegations } from "@/components/admin/delegations/console/data";
import { rowsFor, tabOf, toCsv, type Query } from "@/lib/delegated-authority";

export async function GET(request: NextRequest) {
  const store = await cookies();
  const session = decodeSession(store.get(SESSION_COOKIE)?.value);
  if (!session?.principalId || !session.tenantId) {
    return NextResponse.json({ error: "sign in again" }, { status: 401 });
  }
  const identity = toIdentity(session);
  const data = await loadDelegations(identity, request.nextUrl.searchParams.get("entity") ?? undefined);
  if (data.unread) {
    return NextResponse.json({ error: data.problems.join(" ") || "the delegation register could not be read" }, { status: 502 });
  }

  const sp = request.nextUrl.searchParams;
  const query: Query = Object.fromEntries(["tab", "q", "entity", "status", "action", "party"].map((k) => [k, sp.get(k) ?? undefined]));
  const asked = tabOf(query);
  const tab = asked === "queue" || asked === "expiring" ? asked : "register";
  const rows = rowsFor(data.grants, query, tab, data.now, identity.principalId, data.names);

  const stamp = new Date(data.now).toISOString().slice(0, 10);
  return new NextResponse(toCsv(rows, data.now, data.names), {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="delegated-authority-${tab}-${stamp}.csv"`,
      "Cache-Control": "no-store",
    },
  });
}
