"use client";

// Register: creates a Firebase email and password account and sends its
// verification email. That is all a reader can do alone: the console lets in
// only accounts an administrator grants (lib/firebase/session.ts), and the
// grant needs the email verified (scripts/firebase-users.mjs grant). The view
// says so. Without Firebase (deployments on the identity stack) the form shows
// but cannot be sent.

import { useEffect, useRef, useState, type FormEvent } from "react";
import { Check, Mail, UserRound } from "lucide-react";
import { cn } from "@/lib/utils";
import { PASSWORD_RULES, passwordChecks, passwordOk } from "./password-rules";
import {
  Banner,
  CardHeading,
  GOLD,
  PasswordField,
  PrimaryButton,
  SentPanel,
  SwitchLine,
  TextButton,
  TextField,
  px,
  useCooldown,
  type LoginView,
} from "./parts";

type RegisterViewProps = {
  firebase: boolean;
  initialEmail: string;
  onSwitch: (view: LoginView, email?: string) => void;
};

const RESEND_SECONDS = 30;

function codeOf(e: unknown): string | undefined {
  return typeof e === "object" && e && "code" in e ? String((e as { code: unknown }).code) : undefined;
}

function PasswordRules({ password }: { password: string }) {
  const checks = passwordChecks(password);
  return (
    <ul
      className="flex flex-wrap items-center"
      aria-label="Password requirements"
      style={{
        marginTop: px(9),
        columnGap: px(16),
        rowGap: px(6),
        fontSize: px(13.5, 11.5),
        lineHeight: 1,
      }}
    >
      {PASSWORD_RULES.map((rule) => {
        const met = checks[rule.key];
        return (
          <li key={rule.key} className="flex items-center" style={{ gap: px(6), color: met ? "#8a5f22" : "#7b7f90" }}>
            <span
              className={cn(
                "flex shrink-0 items-center justify-center rounded-full transition-colors",
                met ? "text-white" : "border border-[#d5d8e0] bg-white text-transparent",
              )}
              style={{
                width: px(16, 13),
                height: px(16, 13),
                backgroundColor: met ? GOLD : undefined,
              }}
            >
              <Check strokeWidth={3.25} style={{ width: px(10, 8), height: px(10, 8) }} aria-hidden="true" />
            </span>
            <span>
              {rule.label}
              <span className="sr-only">{met ? " (done)" : " (needed)"}</span>
            </span>
          </li>
        );
      })}
    </ul>
  );
}

export function RegisterView({ firebase, initialEmail, onSwitch }: RegisterViewProps) {
  const [name, setName] = useState("");
  const [email, setEmail] = useState(initialEmail);
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [shown, setShown] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [shake, setShake] = useState(false);
  const [sent, setSent] = useState<{
    email: string;
    verificationSent: boolean;
  } | null>(null);
  const cooldown = useCooldown(RESEND_SECONDS);

  // The registered account stays signed in on this page only so "Resend
  // email" works; leaving the view forgets it.
  const registered = useRef(false);
  useEffect(
    () => () => {
      if (registered.current) void import("@/lib/firebase/client").then((fb) => fb.endRegistration()).catch(() => undefined);
    },
    [],
  );

  const mismatch = confirm.length > 0 && confirm !== password;

  function fail(message: string) {
    setError(message);
    setInfo(null);
    setShake(true);
    setTimeout(() => setShake(false), 400);
    setLoading(false);
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!firebase || loading) return;
    setError(null);
    const fullName = name.trim();
    const address = email.trim();
    if (!fullName) return fail("Enter your full name.");
    if (!passwordOk(password)) return fail("Your password needs 8+ characters, upper and lower case letters, and a number.");
    if (password !== confirm) return fail("The passwords don't match.");
    setLoading(true);
    try {
      const fb = await import("@/lib/firebase/client");
      try {
        const result = await fb.registerAccount({
          name: fullName,
          email: address,
          password,
        });
        registered.current = true;
        setSent({ email: address, ...result });
        setPassword("");
        setConfirm("");
        cooldown.start();
        setLoading(false);
      } catch (e) {
        fail(fb.registerMessage(codeOf(e)));
      }
    } catch {
      fail("Network error — please try again.");
    }
  }

  async function resend() {
    if (cooldown.left > 0 || loading) return;
    setError(null);
    setInfo(null);
    setLoading(true);
    try {
      const fb = await import("@/lib/firebase/client");
      try {
        await fb.resendVerification();
        setInfo("Sent again. Check your inbox and spam folder.");
        cooldown.start();
        setLoading(false);
      } catch (e) {
        const code = codeOf(e);
        fail(
          code === "auth/no-current-user"
            ? "The email can't be sent again from this page. Log in with your new password and choose “Send the link again”."
            : fb.registerMessage(code),
        );
      }
    } catch {
      fail("Network error — please try again.");
    }
  }

  if (sent) {
    return (
      <>
        <CardHeading title="Create your account" subtitle="Request access to Zoiko Suite." subtitleLineHeight={1.25} />
        <div className="my-auto">
          <SentPanel title="Check your inbox">
            <p>
              We sent a verification link to <strong className="font-semibold text-[#070a22]">{sent.email}</strong>.
            </p>
            <p style={{ marginTop: px(8) }}>
              Open it to confirm your address. An administrator then grants your access, and you can log in.
            </p>
          </SentPanel>
          {!sent.verificationSent && !info && !error && (
            <Banner kind="error">Your account was created, but the verification email could not be sent. Use “Resend email”.</Banner>
          )}
          {info && !error && <Banner kind="info">{info}</Banner>}
          {error && <Banner kind="error">{error}</Banner>}
          <PrimaryButton type="button" marginTop={24} onClick={() => onSwitch("login", sent.email)}>
            Back to log in
          </PrimaryButton>
          <div className="flex justify-center" style={{ marginTop: px(14) }}>
            <TextButton onClick={() => void resend()} disabled={cooldown.left > 0 || loading}>
              {cooldown.left > 0 ? `Resend email in ${cooldown.left}s` : "Resend email"}
            </TextButton>
          </div>
        </div>
        <div className="mt-auto">
          <SwitchLine prompt="Already verified?" action="Log in" onClick={() => onSwitch("login", sent.email)} />
        </div>
      </>
    );
  }

  return (
    <>
      <CardHeading title="Create your account" subtitle="Request access to Zoiko Suite." subtitleLineHeight={1.25} />

      {!firebase && (
        <Banner kind="neutral">Self-registration isn&apos;t available on this console. Ask your administrator for an account.</Banner>
      )}

      <form onSubmit={handleSubmit} className={cn(shake && "animate-[shake_0.4s_ease-in-out]")}>
        <TextField
          id="register-name"
          label="Full name"
          icon={<UserRound strokeWidth={1.6} style={{ width: px(24), height: px(24) }} aria-hidden="true" />}
          value={name}
          onChange={setName}
          autoComplete="name"
          placeholder="Jane Smith"
          marginTop={24}
        />
        <TextField
          id="register-email"
          label="Work email address"
          icon={<Mail strokeWidth={1.6} style={{ width: px(25), height: px(25) }} aria-hidden="true" />}
          type="email"
          value={email}
          onChange={setEmail}
          autoComplete="email"
          placeholder="name@company.com"
        />
        <PasswordField
          id="register-password"
          label="Password"
          value={password}
          onChange={setPassword}
          autoComplete="new-password"
          placeholder="Create a password"
          shown={shown}
          onToggleShown={() => setShown((v) => !v)}
          hint={<PasswordRules password={password} />}
        />
        <PasswordField
          id="register-confirm"
          label="Confirm password"
          value={confirm}
          onChange={setConfirm}
          autoComplete="new-password"
          placeholder="Enter it again"
          shown={shown}
          onToggleShown={() => setShown((v) => !v)}
          invalid={mismatch}
          hint={
            mismatch ? (
              <p
                className="text-rose-600"
                style={{
                  marginTop: px(7),
                  fontSize: px(13.5, 11.5),
                  lineHeight: 1,
                }}
              >
                The passwords don&apos;t match.
              </p>
            ) : undefined
          }
        />

        {error && <Banner kind="error">{error}</Banner>}

        <PrimaryButton loading={loading} disabled={!firebase} marginTop={18}>
          Create account
        </PrimaryButton>
      </form>

      {firebase && <Banner kind="neutral">You can log in once you verify your email and an administrator grants your access.</Banner>}

      <div className="mt-auto">
        <SwitchLine prompt="Already have an account?" action="Log in" onClick={() => onSwitch("login", email.trim() || undefined)} />
      </div>
    </>
  );
}
