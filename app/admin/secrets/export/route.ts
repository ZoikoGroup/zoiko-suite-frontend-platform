// GET /admin/secrets/export — the "Audit report": the last 30 days of the
// vault's access audit log as CSV, read with the caller's own identity (the
// service limits it to their tenant). Audit rows hold no secret values: paths,
// event types, who asked and who acted, lease ids and the vault's reason.

import { NextResponse } from "next/server";
import { currentSession } from "@/lib/authz-inbox";
import { loadVault } from "@/components/admin/secrets/console/data";
import { WINDOW_DAYS, auditCsv } from "@/lib/secret-vault-console";

export async function GET() {
  const current = await currentSession();
  if (!current) return NextResponse.json({ error: "sign in again" }, { status: 401 });

  const { input } = await loadVault(current.identity);
  if (!input.audit) return NextResponse.json({ error: "the access audit log could not be read" }, { status: 502 });

  const stamp = new Date(input.now).toISOString().slice(0, 10);
  return new NextResponse(auditCsv(input.audit), {
    headers: {
      "content-type": "text/csv; charset=utf-8",
      "content-disposition": `attachment; filename="secret-vault-audit-${WINDOW_DAYS}d-${stamp}.csv"`,
      "cache-control": "no-store",
    },
  });
}
