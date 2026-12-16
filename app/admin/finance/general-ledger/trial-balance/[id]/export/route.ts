// GET /admin/finance/general-ledger/trial-balance/{id}/export: one trial-balance
// dataset as CSV, passed through exactly as general-ledger-svc renders it.
//
// The service authorizes the export against the dataset's own legal entity
// (GL_TRIAL_BALANCE_EXPORT, separate from viewing). This route only forwards
// the session's identity, and keeps the service's identity headers on the file
// so a downloaded CSV can always be traced back to the dataset it came from.

import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { SESSION_COOKIE, decodeSession, toIdentity } from "@/lib/auth";
import { explainBooksError, fetchTrialBalanceExport } from "@/lib/api/general-ledger-books";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const PASSED_HEADERS = ["X-Trial-Balance-Id", "X-Trial-Balance-Status", "X-Ledger-Watermark", "X-Ledger-Entry-Watermark"];

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!UUID.test(id)) return NextResponse.json({ error: "not a trial balance id" }, { status: 400 });

  const store = await cookies();
  const session = decodeSession(store.get(SESSION_COOKIE)?.value);
  if (!session?.principalId || !session.tenantId) {
    return NextResponse.json({ error: "sign in again" }, { status: 401 });
  }

  const result = await fetchTrialBalanceExport(toIdentity(session), id);
  if (!result.ok) {
    const status = result.error.status && result.error.status >= 400 ? result.error.status : 502;
    return NextResponse.json({ error: explainBooksError(result.error.message) }, { status });
  }

  const { response } = result;
  const headers = new Headers({
    "Content-Type": response.headers.get("Content-Type") ?? "text/csv; charset=utf-8",
    "Content-Disposition": response.headers.get("Content-Disposition") ?? `attachment; filename="trial-balance-${id}.csv"`,
    "Cache-Control": "no-store",
  });
  for (const h of PASSED_HEADERS) {
    const v = response.headers.get(h);
    if (v) headers.set(h, v);
  }
  return new NextResponse(response.body, { headers });
}
