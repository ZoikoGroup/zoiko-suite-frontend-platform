import { cookies } from "next/headers";
import { SESSION_COOKIE, decodeSession, type SessionIdentity } from "@/lib/auth";

/** The signed-in identity for a Round 2 page, or null when the session is missing. */
export async function sessionIdentity(): Promise<SessionIdentity | null> {
  const store = await cookies();
  const s = decodeSession(store.get(SESSION_COOKIE)?.value);
  if (!s?.email) return null;
  return { principalId: s.principalId, tenantId: s.tenantId, legalEntityId: s.legalEntityId, envelopeJwt: s.envelopeJwt };
}
