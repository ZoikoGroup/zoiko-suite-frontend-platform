// GET /admin/evidence/manifests/{id}/download: the sealed archive for one
// manifest, passed through as evidence-manifest-svc built it, so it can be
// re-verified offline. The service authorizes against the manifest's own legal
// entity; this route only forwards the session's identity.

import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { SESSION_COOKIE, decodeSession, toIdentity } from "@/lib/auth";
import { fetchManifestArchive } from "@/lib/api/manifests";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!UUID.test(id)) return NextResponse.json({ error: "not a manifest reference" }, { status: 400 });

  const store = await cookies();
  const session = decodeSession(store.get(SESSION_COOKIE)?.value);
  if (!session?.principalId || !session.tenantId) {
    return NextResponse.json({ error: "sign in again" }, { status: 401 });
  }

  const result = await fetchManifestArchive(toIdentity(session), id);
  if (!result.ok) {
    const status = result.error.status && result.error.status >= 400 ? result.error.status : 502;
    return NextResponse.json({ error: result.error.message }, { status });
  }
  const { response } = result;
  return new NextResponse(response.body, {
    headers: {
      "Content-Type": response.headers.get("Content-Type") ?? "application/zip",
      "Content-Disposition": response.headers.get("Content-Disposition") ?? `attachment; filename="manifest-${id}.zip"`,
      "Cache-Control": "no-store",
    },
  });
}
