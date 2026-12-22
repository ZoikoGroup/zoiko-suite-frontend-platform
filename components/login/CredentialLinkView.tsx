"use client";

// /activate and /reset-password: the page an emailed link opens. The person
// chooses a password; identity-context-svc redeems the one-time token, checks
// the password against its policy (length, breached list, the last few used)
// and either activates the account or replaces the password and ends every
// session the person held. Same card and scene as the login page.

import { useActionState, useState } from "react";
import { useRouter } from "next/navigation";
import { CircleCheck } from "lucide-react";
import { cn } from "@/lib/utils";
import { redeemLink } from "@/app/activate/actions";
import { LINK_IDLE } from "./credential-link-state";
import { Banner, CardHeading, GOLD, INK, MUTED, PasswordField, PrimaryButton, Steps, px } from "./parts";

type Purpose = "activation" | "reset";

const COPY: Record<Purpose, { title: string; subtitle: string; submit: string; done: string; doneBody: string; steps: string[] }> = {
  activation: {
    title: "Activate your account",
    subtitle: "Choose the password you'll sign in with.",
    submit: "Activate account",
    done: "Your account is active",
    doneBody: "Sign in with your work email and the password you just chose.",
    steps: [
      "Your administrator added you to Zoiko Suite and sent this link.",
      "Choose a password of at least 12 characters.",
      "Sign in with your work email and the new password.",
    ],
  },
  reset: {
    title: "Choose a new password",
    // The link comes from either path: your own "Forgot password?" request or
    // an administrator's reset that a second administrator approved.
    subtitle: "Choose the password you will sign in with from now on.",
    submit: "Set new password",
    done: "Password changed",
    doneBody: "Every session you had open has been signed out. Sign in with the new password.",
    steps: [
      "Choose a password of at least 12 characters that you haven't used recently.",
      "Every session you have open is signed out when it's saved.",
      "Sign in again with your work email and the new password.",
    ],
  },
};

export function CredentialLinkView({ purpose, token }: { purpose: Purpose; token: string }) {
  const [state, submit, pending] = useActionState(redeemLink, LINK_IDLE);
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [shown, setShown] = useState(false);
  const router = useRouter();
  const copy = COPY[purpose];
  const done = state.status === "done";
  const expired = state.status === "expired" || !token;

  return (
    <div
      data-testid="credential-link-card"
      className={cn(
        "flex w-full flex-1 flex-col bg-[#f6f8fc] text-[#070a22] shadow-[0_12px_40px_rgba(6,18,45,0.22)]",
        "[--u:calc(1cqw/6)] [--tap:0px] max-lg:[--tap:42px] [&_button:not(:disabled)]:cursor-pointer",
        "animate-fade-in motion-reduce:animate-none",
      )}
      style={{ borderRadius: px(18), padding: px(15.5) }}
    >
      <div
        className="flex flex-1 flex-col bg-[linear-gradient(to_bottom,#ffffff_60%,#f9fafe)] shadow-[0_1px_2px_rgba(15,23,42,0.04),0_10px_28px_rgba(15,23,42,0.06)]"
        style={{ padding: `${px(6)} ${px(29)} ${px(30)} ${px(33)}`, borderRadius: px(14) }}
      >
        <CardHeading title={copy.title} subtitle={copy.subtitle} subtitleLineHeight={1.25} />

        {done ? (
          <div role="status" className="my-auto flex flex-col items-center text-center" style={{ marginTop: px(30) }}>
            <span
              className="flex items-center justify-center rounded-full bg-[#fbf3e6] ring-1 ring-[#ecd9b6]"
              style={{ width: px(76), height: px(76), color: GOLD }}
            >
              <CircleCheck strokeWidth={1.6} style={{ width: px(36), height: px(36) }} aria-hidden="true" />
            </span>
            <h3 className="font-bold tracking-[-0.02em]" style={{ marginTop: px(18), fontSize: px(28, 20), lineHeight: 1.1, color: INK }}>
              {copy.done}
            </h3>
            <p className="text-balance" style={{ marginTop: px(10), fontSize: px(16.5, 13), lineHeight: 1.45, color: MUTED }}>
              {state.email ? (
                <>
                  <strong className="font-semibold text-[#070a22]">{state.email}</strong> is ready.{" "}
                </>
              ) : null}
              {copy.doneBody}
            </p>
            <PrimaryButton type="button" marginTop={24} onClick={() => router.push("/login")}>
              Go to log in
            </PrimaryButton>
          </div>
        ) : expired ? (
          <div className="my-auto">
            <Banner kind="error">
              {state.message ?? "This link is incomplete. Open it again from your email, or ask your administrator for a new one."}
            </Banner>
            <PrimaryButton type="button" marginTop={24} onClick={() => router.push("/login")}>
              Back to log in
            </PrimaryButton>
          </div>
        ) : (
          <>
            <form action={submit}>
              <input type="hidden" name="purpose" value={purpose} />
              <input type="hidden" name="token" value={token} />
              <PasswordField
                id="link-password"
                name="password"
                label="New password"
                value={password}
                onChange={setPassword}
                autoComplete="new-password"
                autoFocus
                shown={shown}
                onToggleShown={() => setShown((v) => !v)}
                marginTop={28}
              />
              <PasswordField
                id="link-confirm"
                name="confirm"
                label="Confirm password"
                value={confirm}
                onChange={setConfirm}
                autoComplete="new-password"
                shown={shown}
                onToggleShown={() => setShown((v) => !v)}
                invalid={confirm.length > 0 && confirm !== password}
              />
              {state.status === "error" && state.message && <Banner kind="error">{state.message}</Banner>}
              <PrimaryButton loading={pending} marginTop={18}>
                {copy.submit}
              </PrimaryButton>
            </form>
            <Steps title="How it works" steps={copy.steps} />
          </>
        )}
      </div>
    </div>
  );
}
