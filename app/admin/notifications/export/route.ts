// GET /admin/notifications/export — the inbox's "Export audit receipt".
//
//   ?id=<notification id> → a Markdown receipt of that one notice: what it
//                           said, every channel it went to, and its history.
//   no id                 → the whole inbox as CSV, one line per notice.
//
// Read with the caller's own identity, so the file holds exactly what their
// page shows them: their own notices, never anyone else's.

import { cookies } from "next/headers";
import { NextResponse, type NextRequest } from "next/server";
import { SESSION_COOKIE, decodeSession, toIdentity } from "@/lib/auth";
import { loadAttempts, loadInbox } from "@/components/admin/notifications/console/data";
import { inboxCsv, receiptOf } from "@/lib/notification-inbox";

export async function GET(request: NextRequest) {
  const store = await cookies();
  const session = decodeSession(store.get(SESSION_COOKIE)?.value);
  if (!session?.principalId || !session.tenantId) {
    return NextResponse.json({ error: "sign in again" }, { status: 401 });
  }
  const identity = toIdentity(session);
  const data = await loadInbox(identity);
  if (data.unread) {
    return NextResponse.json({ error: data.problems.join(" ") || "your notices could not be read" }, { status: 502 });
  }
  const names = { entity: data.entityName };
  const stamp = new Date(data.now).toISOString().slice(0, 10);

  const id = request.nextUrl.searchParams.get("id");
  if (id) {
    const m = data.messages.find((x) => x.id === id || x.copies.some((c) => c.notification_id === id));
    if (!m) return NextResponse.json({ error: "that notice is not in your inbox" }, { status: 404 });
    const attempts = await loadAttempts(identity, m, data);
    return new NextResponse(receiptOf(m, names, data.now, attempts), {
      headers: {
        "Content-Type": "text/markdown; charset=utf-8",
        "Content-Disposition": `attachment; filename="notification-receipt-${m.ref}-${stamp}.md"`,
        "Cache-Control": "no-store",
      },
    });
  }

  return new NextResponse(inboxCsv(data.messages, names, data.now), {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="notifications-inbox-${stamp}.csv"`,
      "Cache-Control": "no-store",
    },
  });
}
