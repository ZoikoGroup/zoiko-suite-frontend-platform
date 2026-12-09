// GET /admin/overview/domain-health/export — every domain's service probes as
// CSV, or (?brief=<domain key>) one domain's incident brief as Markdown.
//
// Both probe again at download, so the file holds the state at the moment it
// was taken, not when the page was loaded.

import { cookies } from "next/headers";
import { NextResponse, type NextRequest } from "next/server";
import { SESSION_COOKIE, decodeSession } from "@/lib/auth";
import { readDomainHealth } from "@/lib/api/domain-health";
import { activeAlerts } from "@/lib/api/prometheus";
import { incidentBrief } from "@/components/admin/overview/health/brief";

export const dynamic = "force-dynamic";

function csvCell(v: unknown): string {
  const s = v === null || v === undefined ? "" : String(v);
  // Neutralise spreadsheet formula injection (=, +, -, @ at the start of a cell).
  const safe = /^[=+\-@]/.test(s) ? `'${s}` : s;
  return /[",\n\r]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

export async function GET(request: NextRequest) {
  const store = await cookies();
  const session = decodeSession(store.get(SESSION_COOKIE)?.value);
  if (!session?.principalId) {
    return NextResponse.json({ error: "sign in again" }, { status: 401 });
  }

  const { domains, checkedAt } = await readDomainHealth();
  const stamp = checkedAt.slice(0, 19).replace(/[:T]/g, "-");

  const briefKey = request.nextUrl.searchParams.get("brief");
  if (briefKey) {
    const domain = domains.find((d) => d.key === briefKey);
    if (!domain) return NextResponse.json({ error: `no domain ${briefKey}` }, { status: 404 });
    const alerts = await activeAlerts();
    return new NextResponse(incidentBrief(domain, alerts.ok ? alerts.data : null, checkedAt), {
      headers: {
        "Content-Type": "text/markdown; charset=utf-8",
        "Content-Disposition": `attachment; filename="incident-${domain.key}-${stamp}.md"`,
        "Cache-Control": "no-store",
      },
    });
  }

  const header = ["Domain", "Domain state", "Service", "Service name", "Probe state", "HTTP status", "Reason", "Latency ms", "Probe URL", "Shares address with", "Checked at (UTC)"];
  const lines = [header.map(csvCell).join(",")];
  for (const d of domains) {
    for (const p of d.probes) {
      lines.push(
        [d.label, d.state, p.service, p.label, p.state, p.httpStatus, p.reason, p.latencyMs, p.url, p.sharedWith.join("; "), checkedAt]
          .map(csvCell)
          .join(","),
      );
    }
  }
  return new NextResponse(lines.join("\r\n") + "\r\n", {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="domain-health-${stamp}.csv"`,
      "Cache-Control": "no-store",
    },
  });
}
