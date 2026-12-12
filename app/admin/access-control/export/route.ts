// GET /admin/access-control/export — the current register view as CSV.
//
// The rows of the tab (role catalog, permission matrix, user assignments,
// privileged access or access reviews) under its search and filters. Read with
// the caller's own identity, so the file holds exactly what the page shows.

import { cookies } from "next/headers";
import { NextResponse, type NextRequest } from "next/server";
import { SESSION_COOKIE, decodeSession, toIdentity } from "@/lib/auth";
import { loadRolesAccess } from "@/components/admin/roles-access/console/data";
import { FILTER_KEYS, csvFor, tabOf, type Query } from "@/lib/roles-access";

export async function GET(request: NextRequest) {
  const store = await cookies();
  const session = decodeSession(store.get(SESSION_COOKIE)?.value);
  if (!session?.principalId || !session.tenantId) {
    return NextResponse.json({ error: "sign in again" }, { status: 401 });
  }
  const data = await loadRolesAccess(toIdentity(session));
  if (data.unread) {
    return NextResponse.json({ error: data.problems.join(" ") || "the role catalogue could not be read" }, { status: 502 });
  }

  const sp = request.nextUrl.searchParams;
  const query: Query = Object.fromEntries(["tab", ...FILTER_KEYS].map((k) => [k, sp.get(k) ?? undefined]));
  const tab = tabOf(query);
  const { name, body } = csvFor(tab, data.model, query, data.names);

  const stamp = new Date(data.now).toISOString().slice(0, 10);
  return new NextResponse(body, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${name}-${stamp}.csv"`,
      "Cache-Control": "no-store",
    },
  });
}
