"use client";

import { useState, type CSSProperties, type FormEvent, type ReactNode } from "react";
import Image from "next/image";
import { ArrowRight, Check, ChevronRight, CircleAlert, Eye, EyeOff, Loader2, Mail } from "lucide-react";
import { cn } from "@/lib/utils";
import { firebaseLoginEnabled } from "@/lib/firebase/config";
import type { SocialProvider } from "@/lib/firebase/client";

// The card is drawn to the login mock, where it is 600 px wide. Every length below is
// in those mock pixels. px() turns one into a share of the card's real width (--u on
// the root, from the container the page wraps the card in), so the card keeps the
// mock's proportions at any size. A floor keeps type readable when the card is small;
// tap() adds a touch-size floor that only applies below the desktop breakpoint.
function px(n: number, min = 0): string {
  const length = `calc(${n} * var(--u))`;
  return min > 0 ? `max(${min}px, ${length})` : length;
}

function tap(n: number): string {
  return `max(var(--tap), calc(${n} * var(--u)))`;
}

// Tab widths as drawn in the mock. The active tab is a folder tab 166 px wide whose right
// side slopes out to 185 px where it joins the panel; its text sits right of its centre,
// over the gold rule. The other two tabs centre their text where the mock puts it.
const TABS = [
  { label: "Login", width: 166, nudge: 28 },
  { label: "Register", width: 207, nudge: 0 },
  { label: "Reset Password", width: 147, nudge: 0 },
] as const;
const FOOTER_LINKS = ["Privacy", "Terms", "Accessibility", "Help"];

// Colours sampled from the mock.
const INK = "#01041a"; // headings, active tab
const TEXT = "#070a22"; // labels, button text, field text
const MUTED = "#5f6579"; // subtitle
const GOLD = "#b8822f"; // the button runs #b8822f → #d19b4a
const ICON = "#5d6378"; // field icons

// Browsers tint autofilled fields (Chrome: light blue) with a background colour pages
// cannot override; an inset shadow paints white over it, as in the mock.
const fieldClass =
  "block w-full border-[1.5px] border-[#e8e9ee] bg-white text-[#070a22] outline-none " +
  "transition-colors duration-150 placeholder:text-[#7b7f90] " +
  "autofill:shadow-[inset_0_0_0_1000px_#fff] autofill:[-webkit-text-fill-color:#070a22] " +
  "focus:border-[#c48c38] focus:ring-[3px] focus:ring-[#c48c38]/15";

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

/** The mock's padlock: narrower and taller than lucide's. */
function LockIcon({ style }: { style: CSSProperties }) {
  return (
    <svg viewBox="0 0 16 22" fill="none" stroke="currentColor" strokeWidth="1.6" style={style} aria-hidden="true">
      <path d="M3.5 9.5V6.25a4.5 4.5 0 0 1 9 0V9.5" strokeLinecap="round" />
      <rect x="1" y="9.5" width="14" height="11.5" rx="2.25" />
      <path d="M8 14.25v2" strokeLinecap="round" strokeWidth="1.9" />
    </svg>
  );
}

/** A field's leading icon, centred in the 60-px column left of the text. */
function FieldIcon({ children }: { children: ReactNode }) {
  return (
    <span
      className="pointer-events-none absolute inset-y-0 left-0 flex items-center justify-center"
      style={{ width: px(60), color: ICON }}
    >
      {children}
    </span>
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
};

type LoginResponse = {
  success?: boolean;
  error?: string;
  /** "code": the account has two-step; ask for the authenticator code next. */
  step?: "code";
  /** The sign-in state expired; go back to email and password. */
  restart?: boolean;
  /** The account needs the identity service's own page (passkey, SSO). */
  identityPage?: string;
};

// One page for the reader: the server signs in at identity-context-svc with
// what is typed here (app/api/auth/login), so the session carries the refresh
// token that keeps it alive for its full eight hours.
export function LoginForm({ redirectTo = "/admin", notice }: LoginFormProps) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [step, setStep] = useState<"credentials" | "code">("credentials");
  const [identityPage, setIdentityPage] = useState<string | null>(null);
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [shake, setShake] = useState(false);
  const [info, setInfo] = useState<string | null>(null);
  const askingCode = step === "code";
  // Deployments without the identity stack sign in with Firebase
  // (lib/firebase): email and password, Google, Microsoft, Apple and the
  // password-reset email all go through it, then /api/auth/firebase issues the
  // console session.
  const firebase = firebaseLoginEnabled();

  // Register, Reset Password and the footer links are placeholders from the
  // mock: nothing backs them yet, so they render inert. So do Microsoft,
  // Google, Apple and "Forgot password?" unless Firebase is on. Company SSO
  // starts the hosted identity sign-in (app/api/auth/oidc/start).
  const companySsoHref = `/api/auth/oidc/start?redirect=${encodeURIComponent(redirectTo)}`;

  function fail(message: string) {
    setError(message);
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
    if (!res.ok || !data?.success) return fail(data?.error ?? "Unable to sign in. Please try again.");
    window.location.assign(redirectTo);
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

  async function forgotPassword() {
    if (!firebase || loading) return;
    setError(null);
    setInfo(null);
    const address = email.trim();
    if (!address) return fail("Enter your work email address above, then choose “Forgot password?”.");
    setLoading(true);
    try {
      const fb = await import("@/lib/firebase/client");
      const { sendPasswordResetEmail } = await import("firebase/auth");
      try {
        await sendPasswordResetEmail(fb.firebaseAuth(), address);
      } catch (e) {
        const code = (e as { code?: string })?.code;
        // Whether the account exists is not revealed; only a malformed
        // address or a throttle is worth telling the reader.
        if (code === "auth/invalid-email" || code === "auth/too-many-requests" || code === "auth/network-request-failed") {
          return fail(fb.firebaseMessage(code));
        }
      }
      setInfo(`If ${address} has an account, a link to set a new password is on its way. Check your inbox.`);
      setLoading(false);
    } catch {
      fail("Network error — please try again.");
    }
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setLoading(true);
    setError(null);
    setInfo(null);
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
        setCode("");
        setLoading(false);
        return;
      }

      if (!res.ok || !data?.success) {
        if (data?.restart) {
          setStep("credentials");
          setCode("");
        }
        if (data?.identityPage) {
          const params = new URLSearchParams({ redirect: redirectTo });
          if (email.trim()) params.set("login_hint", email.trim());
          setIdentityPage(`${data.identityPage.split("?")[0]}?${params.toString()}`);
        }
        setError(data?.error ?? "Unable to sign in. Please try again.");
        setShake(true);
        setTimeout(() => setShake(false), 400);
        setLoading(false);
        return;
      }

      // The server sets the auth cookie on a successful response. Use a full
      // browser navigation after the cookie is established so the protected
      // admin route loads with the correct session state instead of producing
      // the app-router "unexpected response from the server" error.
      window.location.assign(redirectTo);
    } catch {
      setError("Network error — please try again.");
      setLoading(false);
    }
  }

  const labelStyle: CSSProperties = { fontSize: px(14.8, 13), lineHeight: 1, color: TEXT };
  const fieldStyle: CSSProperties = {
    height: tap(46),
    borderRadius: px(9),
    paddingLeft: px(63),
    paddingRight: px(60),
    fontSize: px(15.5, 13),
  };
  const bannerStyle: CSSProperties = {
    marginTop: px(14),
    gap: px(8),
    borderRadius: px(8),
    padding: `${px(9)} ${px(12)}`,
    fontSize: px(14, 12),
    lineHeight: 1.35,
  };

  return (
    <div
      className={cn(
        "flex w-full flex-1 flex-col bg-[#f6f8fc] text-[#070a22] shadow-[0_12px_40px_rgba(6,18,45,0.22)]",
        // The mock's footer band glows a little bluer under the middle of the panel.
        "bg-[radial-gradient(60%_9%_at_50%_97%,#e8eefb_0%,rgba(232,238,251,0)_100%)]",
        "[--u:calc(1cqw/6)] [--tap:0px] max-lg:[--tap:42px]",
        "animate-fade-in motion-reduce:animate-none",
      )}
      style={{ borderRadius: px(18), padding: `${px(15.5)} ${px(14.5)} 0 ${px(20.5)}` }}
    >
      {/* The tabs sit on the card itself; the active one is a white folder tab that runs into the panel below. */}
      <section className="flex flex-1 flex-col">
        <nav className="relative z-10 flex" style={{ height: px(54), paddingLeft: px(2) }}>
          {TABS.map((tab) => {
            const active = tab.label === "Login";
            return (
              <button
                key={tab.label}
                type="button"
                aria-current={active ? "page" : undefined}
                className={cn(
                  "relative flex shrink-0 items-center justify-center whitespace-nowrap transition-colors",
                  active ? "font-semibold" : "font-medium hover:text-[#01041a]",
                )}
                style={{
                  width: px(tab.width),
                  paddingLeft: px(tab.nudge),
                  paddingBottom: px(active ? 6 : 4),
                  fontSize: active ? px(16.2, 13) : px(15.6, 13),
                  color: active ? INK : "#050a2e",
                }}
              >
                {active && (
                  <svg
                    aria-hidden="true"
                    viewBox="0 0 185 54"
                    preserveAspectRatio="none"
                    className="absolute top-0 left-0 -z-10 drop-shadow-[0_-1px_2px_rgba(15,23,42,0.05)]"
                    style={{ width: px(185), height: `calc(${px(54)} + 1px)` }}
                  >
                    <path
                      fill="#ffffff"
                      d="M0 55V11Q0 0 11 0H157Q163.5 0 165.5 6L176.5 46Q179 54 186 54V55Z"
                    />
                  </svg>
                )}
                {tab.label}
                {active && (
                  <span
                    aria-hidden="true"
                    className="absolute bottom-0 bg-linear-to-r from-[#ad7420] via-[#c88d37] to-[#e8b049]"
                    style={{ left: px(31.5), width: px(133), height: px(4.5), borderRadius: px(2.25) }}
                  />
                )}
              </button>
            );
          })}
        </nav>

        <div
          className={cn(
            "flex flex-1 flex-col bg-[linear-gradient(to_bottom,#ffffff_60%,#f9fafe)]",
            "shadow-[0_1px_2px_rgba(15,23,42,0.04),0_10px_28px_rgba(15,23,42,0.06)]",
          )}
          style={{
            padding: `${px(6)} ${px(29)} ${px(30)} ${px(33)}`,
            borderRadius: `0 ${px(14)} ${px(18)} ${px(18)}`,
          }}
        >
          <Image
            src="/logo-transparent.png"
            alt="Zoiko Suite"
            width={336}
            height={144}
            loading="eager"
            className="h-auto self-center"
            style={{ width: px(306), marginTop: px(1), marginLeft: px(11) }}
          />

          <h2
            className="text-center font-bold tracking-[-0.028em]"
            style={{ marginTop: px(3), fontSize: px(44, 24), lineHeight: 1, color: INK }}
          >
            Welcome back!
          </h2>
          <p className="text-center" style={{ marginTop: px(7), fontSize: px(20, 13), lineHeight: 1.1, color: MUTED }}>
            {askingCode ? "Enter the 6-digit code from your authenticator app." : "Sign in to your Zoiko Suite account."}
          </p>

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

          {notice && (
            <div className="flex items-start bg-amber-50 text-amber-800 ring-1 ring-amber-200" style={bannerStyle}>
              <CircleAlert className="mt-px shrink-0" style={{ width: px(16), height: px(16) }} aria-hidden="true" />
              <span>{notice}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} className={cn(shake && "animate-[shake_0.4s_ease-in-out]")}>
            {askingCode ? (
              <div style={{ marginTop: px(19) }}>
                <label htmlFor="code" className="block font-medium" style={labelStyle}>
                  Authenticator code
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
                <button
                  type="button"
                  onClick={() => {
                    setStep("credentials");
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
                <div style={{ marginTop: px(19) }}>
                  <label htmlFor="email" className="block font-medium" style={labelStyle}>
                    Work email address
                  </label>
                  <div className="relative" style={{ marginTop: px(7.6) }}>
                    <FieldIcon>
                      <Mail strokeWidth={1.6} style={{ width: px(25), height: px(25) }} aria-hidden="true" />
                    </FieldIcon>
                    <input
                      id="email"
                      type="email"
                      required
                      autoComplete="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="name@company.com"
                      className={fieldClass}
                      style={{ ...fieldStyle, paddingRight: px(16) }}
                    />
                  </div>
                </div>

                <div style={{ marginTop: px(17) }}>
                  <label htmlFor="password" className="block font-medium" style={labelStyle}>
                    Password
                  </label>
                  <div className="relative" style={{ marginTop: px(7.6) }}>
                    <FieldIcon>
                      <LockIcon style={{ width: px(14), height: px(19.25) }} />
                    </FieldIcon>
                    <input
                      id="password"
                      type={showPassword ? "text" : "password"}
                      required
                      autoComplete="current-password"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Enter your password"
                      className={fieldClass}
                      style={fieldStyle}
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((v) => !v)}
                      aria-label={showPassword ? "Hide password" : "Show password"}
                      className="absolute inset-y-0 right-0 flex items-center justify-center text-[#5f6478] transition-colors hover:text-[#070a22]"
                      style={{ width: px(56) }}
                      tabIndex={-1}
                    >
                      {showPassword ? (
                        <EyeOff strokeWidth={1.75} style={{ width: px(28), height: px(28) }} aria-hidden="true" />
                      ) : (
                        <Eye strokeWidth={1.75} style={{ width: px(28), height: px(28) }} aria-hidden="true" />
                      )}
                    </button>
                  </div>
                </div>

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
                  <button
                    type="button"
                    onClick={firebase ? () => void forgotPassword() : undefined}
                    className="font-semibold transition-colors hover:text-[#7f5a22]"
                    style={{ fontSize: px(15.5, 13), color: "#93672a" }}
                  >
                    Forgot password?
                  </button>
                </div>
              </>
            )}

            {info && !error && (
              <div role="status" className="flex items-start bg-emerald-50 text-emerald-800 ring-1 ring-emerald-200" style={bannerStyle}>
                <Check className="mt-px shrink-0" style={{ width: px(16), height: px(16) }} aria-hidden="true" />
                <span>{info}</span>
              </div>
            )}

            {error && (
              <div role="alert" className="flex items-start bg-rose-50 text-rose-700 ring-1 ring-rose-200" style={bannerStyle}>
                <CircleAlert className="mt-px shrink-0" style={{ width: px(16), height: px(16) }} aria-hidden="true" />
                <span>
                  {error}
                  {identityPage && (
                    <>
                      {" "}
                      <a href={identityPage} className="font-semibold underline">
                        Continue on the identity sign-in page
                      </a>
                    </>
                  )}
                </span>
              </div>
            )}

            <button
              type="submit"
              disabled={loading}
              className={cn(
                "flex w-full items-center justify-center font-semibold text-white",
                "bg-[linear-gradient(100deg,#b8822f_0%,#c48c38_55%,#d19b4a_100%)] shadow-[0_6px_16px_rgba(184,130,47,0.28)]",
                "transition-[filter,box-shadow] duration-150 hover:brightness-105 hover:shadow-[0_8px_20px_rgba(184,130,47,0.35)] active:brightness-95",
                "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#c48c38]/50 focus-visible:ring-offset-2",
                "disabled:cursor-not-allowed disabled:opacity-70",
              )}
              style={{ marginTop: px(13), height: tap(54), borderRadius: px(10), fontSize: px(21, 15), gap: px(12) }}
            >
              {loading ? (
                <Loader2 className="animate-spin" style={{ width: px(24), height: px(24) }} aria-hidden="true" />
              ) : (
                <>
                  {askingCode ? "Verify" : "Log in"}
                  <ArrowRight strokeWidth={2.5} style={{ width: px(24), height: px(24) }} aria-hidden="true" />
                </>
              )}
            </button>
          </form>

          <p
            className="flex items-baseline justify-center text-[#2c344c]"
            style={{ marginTop: px(20), gap: px(13), fontSize: px(16.5, 13), lineHeight: 1.1 }}
          >
            New to Zoiko Suite?
            <button
              type="button"
              className="font-bold transition-colors hover:text-[#7f5a22]"
              style={{ fontSize: px(20, 14), color: "#9a6a24" }}
            >
              Register
            </button>
          </p>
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
