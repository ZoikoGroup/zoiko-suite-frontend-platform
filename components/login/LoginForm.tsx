"use client";

import { useEffect, useRef, useState, type CSSProperties, type FormEvent, type KeyboardEvent, type ReactNode } from "react";
import { Check, ChevronRight, Mail } from "lucide-react";
import { cn } from "@/lib/utils";
import { firebaseLoginEnabled } from "@/lib/firebase/config";
import { uiZoom } from "@/lib/ui-zoom";
import type { SocialProvider } from "@/lib/firebase/messages";
import {
  Banner,
  CardHeading,
  GOLD,
  INK,
  PasswordField,
  PrimaryButton,
  SwitchLine,
  TEXT,
  TextButton,
  TextField,
  fieldClass,
  fieldStyle,
  labelStyle,
  px,
  tap,
  type LoginView,
} from "./parts";
import { RegisterView } from "./RegisterView";
import { ResetView } from "./ResetView";

export type { LoginView } from "./parts";

// The card is drawn to the login mock (600 px wide); px() and tap() in ./parts turn
// mock pixels into shares of the card's real width.
//
// Tab widths as drawn in the mock. The active tab is a white folder tab that runs into
// the panel below, with a gold rule under its text. Login, flush with the panel's left
// edge, is 166 px wide and its right side slopes out to 185 px; its text sits right of
// its centre, over the rule. Register and Reset Password slope out on both sides
// (FLARE px each) and centre their text and rule.
type Tab = { view: LoginView; label: string; width: number; nudge: number; rule: { left: number; width: number } };
const TABS: readonly Tab[] = [
  { view: "login", label: "Login", width: 166, nudge: 28, rule: { left: 31.5, width: 133 } },
  { view: "register", label: "Register", width: 207, nudge: 0, rule: { left: 37, width: 133 } },
  { view: "reset", label: "Reset Password", width: 147, nudge: 0, rule: { left: 20, width: 107 } },
];
const FLARE = 20;
const FOOTER_LINKS = ["Privacy", "Terms", "Accessibility", "Help"];

/** The Login tab: straight left side on the panel's edge, sloped right side. */
const FIRST_TAB_PATH = "M0 55V11Q0 0 11 0H157Q163.5 0 165.5 6L176.5 46Q179 54 186 54V55Z";

/** A tab sloping out on both sides, `w` wide including both flares (the Login tab's right side, mirrored). */
function folderPath(w: number): string {
  return `M0 55V54Q7 54 9.5 46L20.5 6Q22.5 0 29 0H${w - 29}Q${w - 22.5} 0 ${w - 20.5} 6L${w - 9.5} 46Q${w - 7} 54 ${w} 54V55Z`;
}

const ssoClass =
  "group flex w-full items-center border border-[#e3e5ea] bg-white text-left font-medium text-[#070a22] " +
  "transition-colors duration-150 hover:border-[#cfd3db] hover:bg-[#fafbfd] " +
  "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#c48c38]/40";

function MicrosoftLogo() {
  return (
    <svg viewBox="0 0 21 21" className="size-full" aria-hidden="true">
      <rect x="1" y="1" width="9" height="9" fill="#F25022" />
      <rect x="11" y="1" width="9" height="9" fill="#7FBA00" />
      <rect x="1" y="11" width="9" height="9" fill="#00A4EF" />
      <rect x="11" y="11" width="9" height="9" fill="#FFB900" />
    </svg>
  );
}

function GoogleLogo() {
  return (
    <svg viewBox="0 0 48 48" className="size-full" aria-hidden="true">
      <path
        fill="#FFC107"
        d="M43.611 20.083H42V20H24v8h11.303c-1.649 4.657-6.08 8-11.303 8-6.627 0-12-5.373-12-12s5.373-12 12-12c3.059 0 5.842 1.154 7.961 3.039l5.657-5.657C34.046 6.053 29.268 4 24 4 12.955 4 4 12.955 4 24s8.955 20 20 20 20-8.955 20-20c0-1.341-.138-2.65-.389-3.917z"
      />
      <path
        fill="#FF3D00"
        d="M6.306 14.691l6.571 4.819C14.655 15.108 18.961 12 24 12c3.059 0 5.842 1.154 7.961 3.039l5.657-5.657C34.046 6.053 29.268 4 24 4 16.318 4 9.656 8.337 6.306 14.691z"
      />
      <path
        fill="#4CAF50"
        d="M24 44c5.166 0 9.86-1.977 13.409-5.192l-6.19-5.238A11.91 11.91 0 0 1 24 36c-5.202 0-9.619-3.317-11.283-7.946l-6.522 5.025C9.505 39.556 16.227 44 24 44z"
      />
      <path
        fill="#1976D2"
        d="M43.611 20.083H42V20H24v8h11.303a12.04 12.04 0 0 1-4.087 5.571l.003-.002 6.19 5.238C36.971 39.205 44 34 44 24c0-1.341-.138-2.65-.389-3.917z"
      />
    </svg>
  );
}

function AppleLogo() {
  return (
    <svg viewBox="0 0 24 24" className="size-full" aria-hidden="true">
      <path
        fill="#111111"
        d="M12.152 6.896c-.948 0-2.415-1.078-3.96-1.04-2.04.027-3.91 1.183-4.961 3.014-2.117 3.675-.546 9.103 1.519 12.09 1.013 1.454 2.208 3.09 3.792 3.039 1.52-.065 2.09-.987 3.935-.987 1.831 0 2.35.987 3.96.948 1.637-.026 2.676-1.48 3.676-2.948 1.156-1.688 1.636-3.325 1.662-3.415-.039-.013-3.182-1.221-3.22-4.857-.026-3.04 2.48-4.494 2.597-4.559-1.429-2.09-3.623-2.324-4.39-2.376-2-.156-3.675 1.09-4.61 1.09zM15.53 3.83c.843-1.012 1.4-2.427 1.245-3.83-1.207.052-2.662.805-3.532 1.818-.78.896-1.454 2.338-1.273 3.714 1.338.104 2.715-.688 3.559-1.701"
      />
    </svg>
  );
}

/** The office block drawn in the mock: a tall block with six windows and a door, a low annex with two. */
function CompanyLogo() {
  return (
    <svg viewBox="0 0 27 28" className="size-[92%]" aria-hidden="true">
      <g fill="none" stroke="#0b1029" strokeWidth="2.5" strokeLinejoin="round">
        <rect x="1.25" y="1.25" width="13.5" height="25.5" rx="2" />
        <path d="M14.75 9.25h8.5a2 2 0 0 1 2 2v15.5h-10.5" />
      </g>
      <g fill="#0b1029">
        <rect x="4.4" y="5.6" width="2.4" height="2.4" />
        <rect x="9.2" y="5.6" width="2.4" height="2.4" />
        <rect x="4.4" y="10.4" width="2.4" height="2.4" />
        <rect x="9.2" y="10.4" width="2.4" height="2.4" />
        <rect x="4.4" y="15.2" width="2.4" height="2.4" />
        <rect x="9.2" y="15.2" width="2.4" height="2.4" />
        <rect x="6.7" y="20.4" width="2.6" height="6.4" />
        <rect x="18.8" y="13.6" width="2.4" height="2.4" />
        <rect x="18.8" y="18.2" width="2.4" height="2.4" />
      </g>
    </svg>
  );
}

type SsoButtonProps = {
  label: string;
  logo: ReactNode;
  /** Where the button goes. Without one (or onClick) it is a placeholder: no provider backs it yet. */
  href?: string;
  /** What the button does (Firebase sign-in with a provider). */
  onClick?: () => void;
  disabled?: boolean;
};

function SsoButton({ label, logo, href, onClick, disabled }: SsoButtonProps) {
  const style: CSSProperties = {
    height: tap(46),
    borderRadius: px(9),
    paddingLeft: px(23.5),
    paddingRight: px(17),
    fontSize: px(17, 13),
    letterSpacing: "-0.02em",
  };
  const body = (
    <>
      <span className="flex shrink-0 items-center justify-center" style={{ width: px(30), height: px(30) }}>
        {logo}
      </span>
      <span className="flex-1" style={{ marginLeft: px(33.5) }}>
        {label}
      </span>
      <ChevronRight
        className="shrink-0 text-[#474c5e] transition-transform group-hover:translate-x-0.5"
        strokeWidth={2}
        style={{ width: px(21), height: px(21) }}
        aria-hidden="true"
      />
    </>
  );
  return href ? (
    <a href={href} className={ssoClass} style={style}>
      {body}
    </a>
  ) : (
    <button type="button" className={cn(ssoClass, "disabled:cursor-not-allowed disabled:opacity-70")} style={style} onClick={onClick} disabled={disabled}>
      {body}
    </button>
  );
}

type LoginFormProps = {
  redirectTo?: string;
  /** Why the reader is here (session ended, sign-in failed, fallback). */
  notice?: string;
  /** The tab to open on (`/login?view=register|reset`). */
  initialView?: LoginView;
};

type LoginResponse = {
  success?: boolean;
  error?: string;
  /**
   * "code": the account has two-step; ask for the authenticator code next.
   * "enrol": it has none and the organisation requires one; set it up first
   * (secret + QR code), then ask for the app's first code.
   */
  step?: "code" | "enrol";
  /** With step "code": which second factors the account offers (a passkey, the code, or both). */
  code?: boolean;
  passkey?: boolean;
  /** With step "enrol": the new authenticator's secret, and its QR code as SVG. */
  secret?: string;
  qrSvg?: string;
  /** The sign-in state expired; go back to email and password. */
  restart?: boolean;
  /** A wrong password with a warning due: tries left before the lock (11 Dec 2026). */
  attemptsLeft?: number;
  /** Too many wrong passwords: locked until an administrator unlocks it. */
  locked?: boolean;
  /** The account needs the identity service's own page (passkey, SSO). */
  identityPage?: string;
  /** Firebase: the email is not verified yet; offer to send the link again. */
  reason?: "unverified";
};

/** Keep the open tab in the address bar, so a reload or a shared link opens it again. */
function syncViewToUrl(view: LoginView) {
  try {
    const params = new URLSearchParams(window.location.search);
    if (view === "login") params.delete("view");
    else params.set("view", view);
    const query = params.toString();
    window.history.replaceState(null, "", `${window.location.pathname}${query ? `?${query}` : ""}`);
  } catch {
    // The address bar is a convenience; the tab still switches.
  }
}

// One page for the reader: the server signs in at identity-context-svc with
// what is typed here (app/api/auth/login), so the session carries the refresh
// token that keeps it alive for its full eight hours.
export function LoginForm({ redirectTo = "/admin", notice, initialView = "login" }: LoginFormProps) {
  const [view, setView] = useState<LoginView>(initialView);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [step, setStep] = useState<"credentials" | "code" | "enrol">("credentials");
  // The authenticator being set up inside this sign-in (step "enrol"). Shown
  // once by the server; kept here so a wrong code does not lose it.
  const [setup, setSetup] = useState<{ secret: string; qrSvg: string } | null>(null);
  const [identityPage, setIdentityPage] = useState<string | null>(null);
  // The second factors this sign-in offers at step "code" (22 Dec 2026: a passkey here, not only on the identity service's page).
  const [methods, setMethods] = useState<{ code: boolean; passkey: boolean }>({ code: true, passkey: false });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // A "tries left" warning shows in amber; every other refusal, the lock
  // included, in red.
  const [errorTone, setErrorTone] = useState<"error" | "notice">("error");
  const [shake, setShake] = useState(false);
  const [info, setInfo] = useState<string | null>(null);
  // A registered account whose email is not verified yet: the refusal offers to send
  // the link again (Firebase still holds the sign-in in memory).
  const [unverified, setUnverified] = useState(false);
  const askingCode = step === "code" || step === "enrol";
  const settingUp = step === "enrol";
  // Below the desktop layout the card is as tall as its content, so a shorter tab would
  // pull the tab row down the screen. Leaving Login keeps the panel at Login's height
  // (the tallest view) until the window's width changes.
  const panelRef = useRef<HTMLDivElement>(null);
  const [reserve, setReserve] = useState<{ height: number; width: number } | null>(null);
  useEffect(() => {
    if (!reserve) return;
    const onResize = () => {
      if (window.innerWidth !== reserve.width) setReserve(null);
    };
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, [reserve]);
  // Deployments without the identity stack sign in with Firebase
  // (lib/firebase): email and password, Google, Microsoft, Apple, Register and
  // the password-reset email all go through it, then /api/auth/firebase issues
  // the console session.
  const firebase = firebaseLoginEnabled();

  // The footer links are placeholders from the mock: nothing backs them yet,
  // so they render inert. So do Microsoft, Google and Apple unless Firebase is
  // on. Company SSO starts the hosted identity sign-in (app/api/auth/oidc/start).
  const companySsoHref = `/api/auth/oidc/start?redirect=${encodeURIComponent(redirectTo)}`;

  /** Open a tab, optionally carrying an email address into the Login form. */
  function go(next: LoginView, carryEmail?: string) {
    if (carryEmail !== undefined) setEmail(carryEmail);
    if (next === "login") setReserve(null);
    else if (view === "login" && panelRef.current) setReserve({ height: panelRef.current.getBoundingClientRect().height / uiZoom(), width: window.innerWidth });
    setView(next);
    setError(null);
    setInfo(null);
    setUnverified(false);
    setIdentityPage(null);
    setLoading(false);
    if (next !== "login") {
      setStep("credentials");
      setSetup(null);
      setCode("");
    }
    syncViewToUrl(next);
  }

  function onTabKey(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    const last = TABS.length - 1;
    let to: number | null = null;
    if (event.key === "ArrowRight") to = index === last ? 0 : index + 1;
    else if (event.key === "ArrowLeft") to = index === 0 ? last : index - 1;
    else if (event.key === "Home") to = 0;
    else if (event.key === "End") to = last;
    if (to === null) return;
    event.preventDefault();
    go(TABS[to].view);
    document.getElementById(`login-tab-${TABS[to].view}`)?.focus();
  }

  function fail(message: string, tone: "error" | "notice" = "error") {
    setError(message);
    setErrorTone(tone);
    setShake(true);
    setTimeout(() => setShake(false), 400);
    setLoading(false);
  }

  /** Second half of every Firebase sign-in: exchange the ID token for the console session. */
  async function finishFirebase(idToken: string) {
    const res = await fetch("/api/auth/firebase", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "same-origin",
      body: JSON.stringify({ idToken }),
    });
    const data = (await res.json().catch(() => null)) as LoginResponse | null;
    if (!res.ok || !data?.success) {
      setUnverified(data?.reason === "unverified");
      return fail(data?.error ?? "Unable to sign in. Please try again.");
    }
    window.location.assign(redirectTo);
  }

  async function resendVerificationFromLogin() {
    if (loading) return;
    setLoading(true);
    try {
      const fb = await import("@/lib/firebase/client");
      await fb.resendVerification();
      setError(null);
      setUnverified(false);
      setInfo(`We sent a new verification link to ${email.trim()}. Open it, then log in again.`);
      setLoading(false);
    } catch (e) {
      const code = (e as { code?: string })?.code;
      fail(code === "auth/too-many-requests" ? "Too many attempts. Wait a few minutes and try again." : "The verification email could not be sent. Try again.");
    }
  }

  async function firebaseWithPassword() {
    const fb = await import("@/lib/firebase/client");
    const { signInWithEmailAndPassword } = await import("firebase/auth");
    try {
      const cred = await signInWithEmailAndPassword(fb.firebaseAuth(), email.trim(), password);
      await finishFirebase(await cred.user.getIdToken());
    } catch (e) {
      fail(fb.firebaseMessage((e as { code?: string })?.code));
    }
  }

  async function firebaseWithProvider(kind: SocialProvider) {
    if (loading) return;
    setLoading(true);
    setError(null);
    setInfo(null);
    setUnverified(false);
    try {
      const fb = await import("@/lib/firebase/client");
      const { signInWithPopup } = await import("firebase/auth");
      try {
        const cred = await signInWithPopup(fb.firebaseAuth(), fb.socialProvider(kind));
        await finishFirebase(await cred.user.getIdToken());
      } catch (e) {
        fail(fb.firebaseMessage((e as { code?: string })?.code, kind));
      }
    } catch {
      fail("Network error — please try again.");
    }
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setLoading(true);
    setError(null);
    setInfo(null);
    setUnverified(false);
    setIdentityPage(null);

    if (firebase && !askingCode) {
      try {
        await firebaseWithPassword();
      } catch {
        fail("Network error — please try again.");
      }
      return;
    }

    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify(askingCode ? { code } : { email, password }),
      });

      const data = (await res.json().catch(() => null)) as LoginResponse | null;

      if (data?.step === "code") {
        setStep("code");
        setMethods({ code: data.code !== false, passkey: data.passkey === true });
        setCode("");
        setLoading(false);
        return;
      }
      if (data?.step === "enrol" && data.secret && data.qrSvg) {
        setStep("enrol");
        setSetup({ secret: data.secret, qrSvg: data.qrSvg });
        setCode("");
        setLoading(false);
        return;
      }

      if (!res.ok || !data?.success) {
        if (data?.restart) {
          setStep("credentials");
          setSetup(null);
          setCode("");
        }
        if (data?.identityPage) {
          const params = new URLSearchParams({ redirect: redirectTo });
          if (email.trim()) params.set("login_hint", email.trim());
          setIdentityPage(`${data.identityPage.split("?")[0]}?${params.toString()}`);
        }
        fail(data?.error ?? "Unable to sign in. Please try again.", data?.attemptsLeft ? "notice" : "error");
        return;
      }

      // The server sets the auth cookie on a successful response. Use a full
      // browser navigation after the cookie is established so the protected
      // admin route loads with the correct session state instead of producing
      // the app-router "unexpected response from the server" error.
      window.location.assign(redirectTo);
    } catch {
      setError("Network error — please try again.");
      setErrorTone("error");
      setLoading(false);
    }
  }

  /** The second step by passkey: the service's challenge, the browser's assertion, then the same landing as a code. */
  async function signInWithPasskey() {
    if (loading) return;
    setError(null);
    setLoading(true);
    try {
      const begin = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({ passkey: "begin" }),
      });
      const b = (await begin.json().catch(() => null)) as { options?: { publicKey: Record<string, unknown> }; session?: string; error?: string; restart?: boolean } | null;
      if (!begin.ok || !b?.options || !b.session) {
        if (b?.restart) setStep("credentials");
        return fail(b?.error ?? "A passkey can't be used right now. Use your authenticator code.");
      }
      const { getPasskeyAssertion, passkeysSupported } = await import("@/lib/webauthn-browser");
      if (!passkeysSupported()) return fail("This browser can't use passkeys. Use your authenticator code.");
      let assertion: unknown;
      try {
        assertion = await getPasskeyAssertion(b.options);
      } catch {
        return fail("The passkey was not used. Try again, or use your authenticator code.");
      }
      const done = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({ passkey: "finish", session: b.session, assertion: JSON.stringify(assertion) }),
      });
      const d = (await done.json().catch(() => null)) as LoginResponse | null;
      if (!done.ok || !d?.success) {
        if (d?.restart) setStep("credentials");
        return fail(d?.error ?? "The passkey was not accepted. Try again, or use your authenticator code.");
      }
      window.location.assign(redirectTo);
    } catch {
      setError("Network error — please try again.");
      setErrorTone("error");
      setLoading(false);
    }
  }

  const loginView = (
    <>
      <CardHeading
        title="Welcome back!"
        subtitle={
          settingUp
            ? "Your organisation requires an authenticator app. Scan the code below, then enter the 6-digit code it shows."
            : askingCode
              ? !methods.code
                ? "Confirm it's you with your passkey."
                : methods.passkey
                  ? "Use your passkey, or enter the 6-digit code from your authenticator app."
                  : "Enter the 6-digit code from your authenticator app."
              : "Sign in to your Zoiko Suite account."
        }
      />

      <div className="grid" style={{ marginTop: px(21), gap: px(7) }}>
        <SsoButton
          label="Continue with Microsoft"
          logo={<MicrosoftLogo />}
          onClick={firebase ? () => void firebaseWithProvider("microsoft") : undefined}
          disabled={firebase && loading}
        />
        <SsoButton
          label="Continue with Google"
          logo={<GoogleLogo />}
          onClick={firebase ? () => void firebaseWithProvider("google") : undefined}
          disabled={firebase && loading}
        />
        <SsoButton
          label="Continue with Apple"
          logo={<AppleLogo />}
          onClick={firebase ? () => void firebaseWithProvider("apple") : undefined}
          disabled={firebase && loading}
        />
        <SsoButton label="Continue with Company SSO" logo={<CompanyLogo />} href={companySsoHref} />
      </div>

      <div
        className="flex items-center text-[#676d80]"
        style={{ marginTop: px(17), gap: px(18), fontSize: px(15, 12), lineHeight: 1 }}
      >
        <span className="h-px flex-1 bg-[#e4e3e7]" />
        or sign in with email
        <span className="h-px flex-1 bg-[#e4e3e7]" />
      </div>

      {notice && <Banner kind="notice">{notice}</Banner>}

      <form onSubmit={handleSubmit} className={cn(shake && "animate-[shake_0.4s_ease-in-out]")}>
        {askingCode ? (
          <div style={{ marginTop: px(19) }}>
            {settingUp && setup && (
              <div data-testid="authenticator-setup" style={{ marginBottom: px(14) }}>
                {/* The SVG is generated server-side from the otpauth:// URI by the qrcode package (app/api/auth/login). */}
                <div
                  className="mx-auto rounded-lg bg-white"
                  style={{ width: px(192), padding: px(8) }}
                  dangerouslySetInnerHTML={{ __html: setup.qrSvg }}
                />
                <p className="text-center text-[#676d80]" style={{ marginTop: px(8), fontSize: px(14, 11) }}>
                  Can&apos;t scan? Enter this key in the app:
                </p>
                <p data-testid="authenticator-secret" className="break-all text-center font-mono" style={{ fontSize: px(14, 11) }}>
                  {setup.secret}
                </p>
              </div>
            )}
            {!settingUp && methods.passkey && (
              <button
                type="button"
                onClick={() => void signInWithPasskey()}
                disabled={loading}
                data-testid="use-passkey"
                className="w-full rounded-lg border border-[#d9dbe4] bg-white font-semibold text-[#070a22] transition-colors hover:bg-[#f6f7fb] disabled:opacity-60"
                style={{ height: px(52, 40), fontSize: px(16, 12), marginBottom: methods.code ? px(14) : 0 }}
              >
                Use your passkey
              </button>
            )}
            {(settingUp || methods.code) && (
            <>
            <label htmlFor="code" className="block font-medium" style={labelStyle}>
              {settingUp ? "Code from your authenticator app" : methods.passkey ? "Or enter your authenticator code" : "Authenticator code"}
            </label>
            <div className="relative" style={{ marginTop: px(7.6) }}>
              <input
                id="code"
                inputMode="numeric"
                pattern="[0-9 ]{6,8}"
                required
                autoFocus
                autoComplete="one-time-code"
                value={code}
                onChange={(e) => setCode(e.target.value)}
                placeholder="123456"
                className={cn(fieldClass, "tracking-widest")}
                style={{ ...fieldStyle, paddingLeft: px(24), paddingRight: px(16) }}
              />
            </div>
            </>
            )}
            <button
              type="button"
              onClick={() => {
                setStep("credentials");
                setSetup(null);
                setCode("");
                setError(null);
              }}
              className="font-semibold transition-colors hover:text-[#9a6c2c]"
              style={{ marginTop: px(10), fontSize: px(16, 12), color: GOLD }}
            >
              Use a different account
            </button>
          </div>
        ) : (
          <>
            <TextField
              id="email"
              label="Work email address"
              icon={<Mail strokeWidth={1.6} style={{ width: px(25), height: px(25) }} aria-hidden="true" />}
              type="email"
              value={email}
              onChange={setEmail}
              autoComplete="email"
              placeholder="name@company.com"
              marginTop={19}
            />

            <PasswordField
              id="password"
              label="Password"
              value={password}
              onChange={setPassword}
              autoComplete="current-password"
              placeholder="Enter your password"
            />

            <div
              className="flex flex-wrap items-center justify-between"
              style={{ marginTop: px(14), columnGap: px(12), rowGap: px(8) }}
            >
              <label className="flex cursor-pointer items-center" style={{ fontSize: px(15.1, 13), color: TEXT }}>
                <span className="relative inline-flex shrink-0" style={{ width: px(27), height: px(27) }}>
                  <input
                    type="checkbox"
                    defaultChecked
                    className={cn(
                      "peer absolute inset-0 size-full cursor-pointer appearance-none border border-[#d9c7a0] bg-white",
                      "checked:border-[#b87a1c] checked:bg-[#b87a1c]",
                      "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#c48c38]/40",
                    )}
                    style={{ borderRadius: px(5) }}
                  />
                  <Check
                    className="pointer-events-none absolute inset-0 m-auto text-white opacity-0 peer-checked:opacity-100"
                    strokeWidth={3}
                    style={{ width: px(16), height: px(16) }}
                    aria-hidden="true"
                  />
                </span>
                <span style={{ marginLeft: px(13) }}>Remember me for 30 days</span>
              </label>
              <TextButton onClick={() => go("reset")}>Forgot password?</TextButton>
            </div>
          </>
        )}

        {info && !error && <Banner kind="info">{info}</Banner>}

        {error && (
          <Banner kind={errorTone}>
            {error}
            {unverified && (
              <>
                {" "}
                <button type="button" onClick={() => void resendVerificationFromLogin()} className="font-semibold underline">
                  Send the link again
                </button>
              </>
            )}
            {identityPage && (
              <>
                {" "}
                <a href={identityPage} className="font-semibold underline">
                  Continue on the identity sign-in page
                </a>
              </>
            )}
          </Banner>
        )}

        {(!askingCode || settingUp || methods.code) && <PrimaryButton loading={loading}>{askingCode ? "Verify" : "Log in"}</PrimaryButton>}
      </form>

      <div className="mt-auto">
        <SwitchLine prompt="New to Zoiko Suite?" action="Register" onClick={() => go("register")} />
      </div>
    </>
  );

  return (
    <div
      className={cn(
        "flex w-full flex-1 flex-col bg-[#f6f8fc] text-[#070a22] shadow-[0_12px_40px_rgba(6,18,45,0.22)]",
        // The mock's footer band glows a little bluer under the middle of the panel.
        "bg-[radial-gradient(60%_9%_at_50%_97%,#e8eefb_0%,rgba(232,238,251,0)_100%)]",
        "[--u:calc(1cqw/6)] [--tap:0px] max-lg:[--tap:42px]",
        // Tailwind v4 leaves buttons on the default arrow: every live button on the card
        // (tabs, sign-in, Log in / Register, text links, show-password, footer) gets the hand.
        "[&_button:not(:disabled)]:cursor-pointer",
        "animate-fade-in motion-reduce:animate-none",
      )}
      style={{ borderRadius: px(18), padding: `${px(15.5)} ${px(14.5)} 0 ${px(20.5)}` }}
    >
      {/* The tabs sit on the card itself; the active one is a white folder tab that runs into the panel below. */}
      <section className="flex flex-1 flex-col">
        <div role="tablist" aria-label="Account" className="relative z-10 flex" style={{ height: px(54), paddingLeft: px(2) }}>
          {TABS.map((tab, index) => {
            const active = tab.view === view;
            const first = index === 0;
            const shapeWidth = first ? 185 : tab.width + 2 * FLARE;
            return (
              <button
                key={tab.view}
                id={`login-tab-${tab.view}`}
                type="button"
                role="tab"
                aria-selected={active}
                aria-controls="login-card-panel"
                tabIndex={active ? 0 : -1}
                onClick={() => {
                  if (!active) go(tab.view);
                }}
                onKeyDown={(e) => onTabKey(e, index)}
                className={cn(
                  "relative flex shrink-0 items-center justify-center whitespace-nowrap transition-colors",
                  "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#c48c38]/40",
                  active ? "font-semibold" : "font-medium hover:text-[#01041a]",
                )}
                style={{
                  width: px(tab.width),
                  borderRadius: px(9),
                  paddingLeft: px(active ? tab.nudge : 0),
                  paddingBottom: px(active ? 6 : 4),
                  fontSize: active ? px(16.2, 13) : px(15.6, 13),
                  color: active ? INK : "#050a2e",
                }}
              >
                {active && (
                  <svg
                    aria-hidden="true"
                    viewBox={`0 0 ${shapeWidth} 54`}
                    preserveAspectRatio="none"
                    className="absolute top-0 -z-10 drop-shadow-[0_-1px_2px_rgba(15,23,42,0.05)]"
                    style={{ left: first ? 0 : px(-FLARE), width: px(shapeWidth), height: `calc(${px(54)} + 1px)` }}
                  >
                    <path fill="#ffffff" d={first ? FIRST_TAB_PATH : folderPath(shapeWidth)} />
                  </svg>
                )}
                {tab.label}
                {active && (
                  <span
                    aria-hidden="true"
                    className="absolute bottom-0 bg-linear-to-r from-[#ad7420] via-[#c88d37] to-[#e8b049]"
                    style={{ left: px(tab.rule.left), width: px(tab.rule.width), height: px(4.5), borderRadius: px(2.25) }}
                  />
                )}
              </button>
            );
          })}
        </div>

        <div
          ref={panelRef}
          id="login-card-panel"
          role="tabpanel"
          aria-labelledby={`login-tab-${view}`}
          className={cn(
            "flex flex-1 flex-col bg-[linear-gradient(to_bottom,#ffffff_60%,#f9fafe)]",
            "shadow-[0_1px_2px_rgba(15,23,42,0.04),0_10px_28px_rgba(15,23,42,0.06)]",
          )}
          style={{
            padding: `${px(6)} ${px(29)} ${px(30)} ${px(33)}`,
            // Square where the Login tab runs into it; rounded under the other tabs.
            borderRadius: `${view === "login" ? 0 : px(14)} ${px(14)} ${px(18)} ${px(18)}`,
            minHeight: view !== "login" && reserve ? reserve.height : undefined,
          }}
        >
          {view === "login" && loginView}
          {view === "register" && <RegisterView firebase={firebase} initialEmail={email} onSwitch={go} />}
          {view === "reset" && <ResetView firebase={firebase} initialEmail={email} onSwitch={go} />}
        </div>
      </section>

      {/* Wraps only when the card is too narrow for one line (phones). */}
      <footer
        className="flex flex-wrap items-center justify-between text-[#5a6378]"
        style={{
          minHeight: px(61.5),
          padding: `${px(8)} ${px(29.5)} ${px(8)} ${px(8)}`,
          rowGap: px(6),
          columnGap: px(12),
          fontSize: px(13, 10),
          lineHeight: 1,
        }}
      >
        <ul className="flex items-center whitespace-nowrap">
          {FOOTER_LINKS.map((link, i) => (
            <li key={link} className="flex items-center">
              {i > 0 && (
                <span aria-hidden="true" className="text-[#b9bfcc]" style={{ margin: `0 ${px(8)}` }}>
                  |
                </span>
              )}
              <button type="button" className="transition-colors hover:text-[#070a22]">
                {link}
              </button>
            </li>
          ))}
        </ul>
        <span className="whitespace-nowrap text-[#646b7f]" style={{ fontSize: px(11.75, 10) }}>
          © 2026 Zoiko Suite. All rights reserved.
        </span>
      </footer>
    </div>
  );
}
