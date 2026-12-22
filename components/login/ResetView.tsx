"use client";

// Reset Password: sends the password-reset email — Firebase's when the console
// signs in through Firebase, otherwise identity-context-svc's
// (POST /v1/account/password/forgot, whose link opens /reset-password).
// Whether an account exists for the address is never revealed: every send ends
// on the same "check your inbox" screen unless the address is malformed or the
// service throttles or cannot be reached.

import { useState, type FormEvent } from "react";
import { requestPasswordReset } from "@/app/login/actions";
import { Mail } from "lucide-react";
import { cn } from "@/lib/utils";
import {
  Banner,
  CardHeading,
  PrimaryButton,
  SentPanel,
  Steps,
  SwitchLine,
  TextButton,
  TextField,
  px,
  useCooldown,
  type LoginView,
} from "./parts";

type ResetViewProps = {
  firebase: boolean;
  initialEmail: string;
  onSwitch: (view: LoginView, email?: string) => void;
};

const RESEND_SECONDS = 30;

function codeOf(e: unknown): string | undefined {
  return typeof e === "object" && e && "code" in e ? String((e as { code: unknown }).code) : undefined;
}

export function ResetView({ firebase, initialEmail, onSwitch }: ResetViewProps) {
  const [email, setEmail] = useState(initialEmail);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [shake, setShake] = useState(false);
  const [sentTo, setSentTo] = useState<string | null>(null);
  const cooldown = useCooldown(RESEND_SECONDS);

  function fail(message: string) {
    setError(message);
    setInfo(null);
    setShake(true);
    setTimeout(() => setShake(false), 400);
    setLoading(false);
  }

  /** Send to `address`; true once sent (or silently not, for an unknown address). */
  async function send(address: string): Promise<boolean> {
    setError(null);
    setInfo(null);
    setLoading(true);
    if (!firebase) {
      try {
        const r = await requestPasswordReset(address);
        if (!r.ok) {
          fail(r.message);
          return false;
        }
        cooldown.start();
        setLoading(false);
        return true;
      } catch {
        fail("Network error — please try again.");
        return false;
      }
    }
    try {
      const fb = await import("@/lib/firebase/client");
      try {
        await fb.sendReset(address);
      } catch (e) {
        const message = fb.resetMessage(codeOf(e));
        if (message) {
          fail(message);
          return false;
        }
      }
      cooldown.start();
      setLoading(false);
      return true;
    } catch {
      fail("Network error — please try again.");
      return false;
    }
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (loading) return;
    const address = email.trim();
    if (!address) return fail("Enter your work email address.");
    if (await send(address)) setSentTo(address);
  }

  async function resend() {
    if (!sentTo || cooldown.left > 0 || loading) return;
    if (await send(sentTo)) setInfo("Sent again. Check your inbox and spam folder.");
  }

  if (sentTo) {
    return (
      <>
        <CardHeading title="Reset your password" subtitle="Follow the link in your email to choose a new one." subtitleLineHeight={1.25} />
        <div className="my-auto">
          <SentPanel title="Check your inbox">
            <p>
              If <strong className="font-semibold text-[#070a22]">{sentTo}</strong> has an account, a link to set a new password is on its
              way.
            </p>
            <p style={{ marginTop: px(8) }}>The link expires in 1 hour. Check your spam folder if it doesn&apos;t arrive.</p>
          </SentPanel>
          {info && !error && <Banner kind="info">{info}</Banner>}
          {error && <Banner kind="error">{error}</Banner>}
          <PrimaryButton type="button" marginTop={24} onClick={() => onSwitch("login", sentTo)}>
            Back to log in
          </PrimaryButton>
          <div className="flex flex-wrap items-center justify-between" style={{ marginTop: px(14), columnGap: px(12), rowGap: px(8) }}>
            <TextButton
              onClick={() => {
                setSentTo(null);
                setInfo(null);
                setError(null);
              }}
            >
              Use a different email
            </TextButton>
            <TextButton onClick={() => void resend()} disabled={cooldown.left > 0 || loading}>
              {cooldown.left > 0 ? `Resend link in ${cooldown.left}s` : "Resend link"}
            </TextButton>
          </div>
        </div>
        <div className="mt-auto">
          <SwitchLine prompt="Remembered it?" action="Log in" onClick={() => onSwitch("login", sentTo)} />
        </div>
      </>
    );
  }

  return (
    <>
      <CardHeading
        title="Reset your password"
        subtitle="Enter your work email and we'll send you a link to set a new password."
        subtitleLineHeight={1.25}
      />

      <form onSubmit={handleSubmit} className={cn(shake && "animate-[shake_0.4s_ease-in-out]")}>
        <TextField
          id="reset-email"
          label="Work email address"
          icon={<Mail strokeWidth={1.6} style={{ width: px(25), height: px(25) }} aria-hidden="true" />}
          type="email"
          value={email}
          onChange={setEmail}
          autoComplete="email"
          placeholder="name@company.com"
          marginTop={28}
        />

        {error && <Banner kind="error">{error}</Banner>}

        <PrimaryButton loading={loading} marginTop={18}>
          Send reset link
        </PrimaryButton>
      </form>

      <Steps
        title="How it works"
        steps={[
          "We email you a secure link to reset your password.",
          "Open it within 1 hour and choose a new password.",
          "Log in with your email and the new password.",
        ]}
      />

      <div className="mt-auto">
        <SwitchLine prompt="Remembered it?" action="Log in" onClick={() => onSwitch("login", email.trim() || undefined)} />
      </div>
    </>
  );
}
