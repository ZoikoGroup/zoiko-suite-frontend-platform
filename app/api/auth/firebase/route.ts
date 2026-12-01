// Firebase sign-in, second half: the login page signed in with Firebase
// (email and password, Google, Microsoft or Apple) and sends the ID token it
// got. This verifies it with Firebase Admin and, for an account an
// administrator has granted (custom claim `zoiko.role`), issues the console's
// own session cookie. proxy.ts then protects every console page with that
// cookie, exactly as for the other sign-in paths.

import { NextResponse, type NextRequest } from "next/server";
import { SESSION_COOKIE, SESSION_MAX_AGE_SECONDS, encodeSession, sessionCookieOptions } from "@/lib/auth";
import { firebaseAuthMode, sessionFromToken } from "@/lib/firebase/session";

export async function POST(request: NextRequest) {
  if (!firebaseAuthMode()) {
    return NextResponse.json({ error: "This console does not sign in with Firebase." }, { status: 404 });
  }
  const body = (await request.json().catch(() => null)) as { idToken?: unknown } | null;
  const idToken = typeof body?.idToken === "string" ? body.idToken.trim() : "";
  if (!idToken) return NextResponse.json({ error: "Sign in first." }, { status: 400 });

  const { verifySignIn } = await import("@/lib/firebase/admin");
  const verified = await verifySignIn(idToken);
  if (!verified.ok) {
    if (verified.kind === "unavailable") {
      console.error("[login] Firebase could not verify a sign-in", { detail: verified.detail });
      return NextResponse.json({ error: "The sign-in service isn't reachable right now. Try again shortly." }, { status: 503 });
    }
    const error =
      verified.kind === "disabled"
        ? "This account is disabled. Contact your administrator."
        : verified.kind === "revoked"
          ? "This sign-in was revoked. Sign in again."
          : "That sign-in could not be verified. Sign in again.";
    return NextResponse.json({ error }, { status: 401 });
  }

  const outcome = sessionFromToken(verified.token);
  if (!outcome.ok) {
    if (outcome.status === 403) console.warn("[login] Firebase account refused", { uid: verified.token.uid, reason: outcome.error });
    return NextResponse.json({ error: outcome.error, ...(outcome.reason ? { reason: outcome.reason } : {}) }, { status: outcome.status });
  }

  const s = outcome.session;
  const response = NextResponse.json({
    success: true,
    identityProvider: "firebase",
    user: { email: s.email, name: s.name, role: s.role },
  });
  response.cookies.set(SESSION_COOKIE, encodeSession(s), sessionCookieOptions(SESSION_MAX_AGE_SECONDS));
  return response;
}
