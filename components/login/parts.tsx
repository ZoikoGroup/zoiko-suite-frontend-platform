"use client";

// Pieces the login card's three views share (Login, Register, Reset Password).
//
// The card is drawn to the login mock, where it is 600 px wide. Every length below is
// in those mock pixels. px() turns one into a share of the card's real width (--u on
// the card root, from the container the page wraps the card in), so the card keeps the
// mock's proportions at any size. A floor keeps type readable when the card is small;
// tap() adds a touch-size floor that only applies below the desktop breakpoint.

import { useEffect, useState, type CSSProperties, type ReactNode } from "react";
import Image from "next/image";
import { ArrowRight, Check, CircleAlert, Eye, EyeOff, Info, Loader2, MailCheck } from "lucide-react";
import { cn } from "@/lib/utils";

/** The card's three views, one per tab. */
export type LoginView = "login" | "register" | "reset";

export function px(n: number, min = 0): string {
  const length = `calc(${n} * var(--u))`;
  return min > 0 ? `max(${min}px, ${length})` : length;
}

export function tap(n: number): string {
  return `max(var(--tap), calc(${n} * var(--u)))`;
}

// Colours sampled from the mock.
export const INK = "#01041a"; // headings, active tab
export const TEXT = "#070a22"; // labels, button text, field text
export const MUTED = "#5f6579"; // subtitle
export const GOLD = "#b8822f"; // the button runs #b8822f → #d19b4a
export const LINK = "#93672a"; // text links ("Forgot password?")
export const ICON = "#5d6378"; // field icons

// Browsers tint autofilled fields (Chrome: light blue) with a background colour pages
// cannot override; an inset shadow paints white over it, as in the mock.
export const fieldClass =
  "block w-full border-[1.5px] border-[#e8e9ee] bg-white text-[#070a22] outline-none " +
  "transition-colors duration-150 placeholder:text-[#7b7f90] " +
  "autofill:shadow-[inset_0_0_0_1000px_#fff] autofill:[-webkit-text-fill-color:#070a22] " +
  "focus:border-[#c48c38] focus:ring-[3px] focus:ring-[#c48c38]/15 " +
  "aria-invalid:border-rose-300 aria-invalid:focus:ring-rose-200/60";

export const labelStyle: CSSProperties = {
  fontSize: px(14.8, 13),
  lineHeight: 1,
  color: TEXT,
};

export const fieldStyle: CSSProperties = {
  height: tap(46),
  borderRadius: px(9),
  paddingLeft: px(63),
  paddingRight: px(60),
  fontSize: px(15.5, 13),
};

/** The mock's padlock: narrower and taller than lucide's. */
export function LockIcon({ style }: { style: CSSProperties }) {
  return (
    <svg viewBox="0 0 16 22" fill="none" stroke="currentColor" strokeWidth="1.6" style={style} aria-hidden="true">
      <path d="M3.5 9.5V6.25a4.5 4.5 0 0 1 9 0V9.5" strokeLinecap="round" />
      <rect x="1" y="9.5" width="14" height="11.5" rx="2.25" />
      <path d="M8 14.25v2" strokeLinecap="round" strokeWidth="1.9" />
    </svg>
  );
}

/** A field's leading icon, centred in the 60-px column left of the text. */
export function FieldIcon({ children }: { children: ReactNode }) {
  return (
    <span className="pointer-events-none absolute inset-y-0 left-0 flex items-center justify-center" style={{ width: px(60), color: ICON }}>
      {children}
    </span>
  );
}

/** Logo, heading and subtitle at the top of every view. */
export function CardHeading({
  title,
  subtitle,
  subtitleLineHeight = 1.1,
}: {
  title: string;
  subtitle: ReactNode;
  subtitleLineHeight?: number;
}) {
  return (
    <>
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
        style={{
          marginTop: px(3),
          fontSize: px(44, 24),
          lineHeight: 1,
          color: INK,
        }}
      >
        {title}
      </h2>
      <p
        className="text-center text-balance"
        style={{
          marginTop: px(7),
          fontSize: px(20, 13),
          lineHeight: subtitleLineHeight,
          color: MUTED,
        }}
      >
        {subtitle}
      </p>
    </>
  );
}

export type BannerKind = "notice" | "info" | "error" | "neutral";

const BANNER_CLASS: Record<BannerKind, string> = {
  notice: "bg-amber-50 text-amber-800 ring-amber-200",
  info: "bg-emerald-50 text-emerald-800 ring-emerald-200",
  error: "bg-rose-50 text-rose-700 ring-rose-200",
  neutral: "bg-slate-50 text-slate-700 ring-slate-200",
};

export function Banner({ kind, children }: { kind: BannerKind; children: ReactNode }) {
  const Icon = kind === "info" ? Check : kind === "neutral" ? Info : CircleAlert;
  return (
    <div
      role={kind === "error" ? "alert" : "status"}
      className={cn("flex items-start ring-1", BANNER_CLASS[kind])}
      style={{
        marginTop: px(14),
        gap: px(8),
        borderRadius: px(8),
        padding: `${px(9)} ${px(12)}`,
        fontSize: px(14, 12),
        lineHeight: 1.35,
      }}
    >
      <Icon className="mt-px shrink-0" style={{ width: px(16), height: px(16) }} aria-hidden="true" />
      <span>{children}</span>
    </div>
  );
}

type PrimaryButtonProps = {
  children: ReactNode;
  loading?: boolean;
  disabled?: boolean;
  type?: "submit" | "button";
  onClick?: () => void;
  marginTop?: number;
};

/** The gold call to action, with the mock's arrow. */
export function PrimaryButton({ children, loading, disabled, type = "submit", onClick, marginTop = 13 }: PrimaryButtonProps) {
  return (
    <button
      type={type}
      onClick={onClick}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      className={cn(
        "flex w-full items-center justify-center font-semibold text-white",
        "bg-[linear-gradient(100deg,#b8822f_0%,#c48c38_55%,#d19b4a_100%)] shadow-[0_6px_16px_rgba(184,130,47,0.28)]",
        "transition-[filter,box-shadow] duration-150 hover:brightness-105 hover:shadow-[0_8px_20px_rgba(184,130,47,0.35)] active:brightness-95",
        "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#c48c38]/50 focus-visible:ring-offset-2",
        "disabled:cursor-not-allowed disabled:opacity-70",
      )}
      style={{
        marginTop: px(marginTop),
        height: tap(54),
        borderRadius: px(10),
        fontSize: px(21, 15),
        gap: px(12),
      }}
    >
      {loading ? (
        <Loader2 className="animate-spin" style={{ width: px(24), height: px(24) }} aria-hidden="true" />
      ) : (
        <>
          {children}
          <ArrowRight strokeWidth={2.5} style={{ width: px(24), height: px(24) }} aria-hidden="true" />
        </>
      )}
    </button>
  );
}

/** A gold text button ("Forgot password?", "Resend email"). */
export function TextButton({
  children,
  onClick,
  disabled,
  size = 15.5,
}: {
  children: ReactNode;
  onClick?: () => void;
  disabled?: boolean;
  size?: number;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className="font-semibold transition-colors hover:text-[#7f5a22] disabled:cursor-not-allowed disabled:text-[#9aa0b1]"
      style={{ fontSize: px(size, 13), color: disabled ? undefined : LINK }}
    >
      {children}
    </button>
  );
}

type FieldProps = {
  id: string;
  /** Form field name, for a form posted to a server action. */
  name?: string;
  label: string;
  icon: ReactNode;
  value: string;
  onChange: (value: string) => void;
  type?: string;
  autoComplete?: string;
  placeholder?: string;
  autoFocus?: boolean;
  required?: boolean;
  invalid?: boolean;
  /** Help or error text under the field, linked with aria-describedby. */
  hint?: ReactNode;
  /** Something drawn over the field's right end (the show-password eye). */
  trailing?: ReactNode;
  marginTop?: number;
};

export function TextField({
  id,
  name,
  label,
  icon,
  value,
  onChange,
  type = "text",
  autoComplete,
  placeholder,
  autoFocus,
  required = true,
  invalid,
  hint,
  trailing,
  marginTop = 17,
}: FieldProps) {
  const hintId = hint ? `${id}-hint` : undefined;
  return (
    <div style={{ marginTop: px(marginTop) }}>
      <label htmlFor={id} className="block font-medium" style={labelStyle}>
        {label}
      </label>
      <div className="relative" style={{ marginTop: px(7.6) }}>
        <FieldIcon>{icon}</FieldIcon>
        <input
          id={id}
          name={name}
          type={type}
          required={required}
          autoFocus={autoFocus}
          autoComplete={autoComplete}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder={placeholder}
          aria-invalid={invalid || undefined}
          aria-describedby={hintId}
          className={fieldClass}
          style={trailing ? fieldStyle : { ...fieldStyle, paddingRight: px(16) }}
        />
        {trailing}
      </div>
      {hint && <div id={hintId}>{hint}</div>}
    </div>
  );
}

type PasswordFieldProps = Omit<FieldProps, "icon" | "type" | "trailing"> & {
  /** Shared show/hide state, so one eye reveals both the password and its confirmation. */
  shown?: boolean;
  onToggleShown?: () => void;
};

export function PasswordField({ shown: shownProp, onToggleShown, ...field }: PasswordFieldProps) {
  const [ownShown, setOwnShown] = useState(false);
  const shown = shownProp ?? ownShown;
  const toggle = onToggleShown ?? (() => setOwnShown((v) => !v));
  return (
    <TextField
      {...field}
      type={shown ? "text" : "password"}
      icon={<LockIcon style={{ width: px(14), height: px(19.25) }} />}
      trailing={
        <button
          type="button"
          onClick={toggle}
          aria-label={shown ? "Hide password" : "Show password"}
          className="absolute inset-y-0 right-0 flex items-center justify-center text-[#5f6478] transition-colors hover:text-[#070a22]"
          style={{ width: px(56) }}
          tabIndex={-1}
        >
          {shown ? (
            <EyeOff strokeWidth={1.75} style={{ width: px(28), height: px(28) }} aria-hidden="true" />
          ) : (
            <Eye strokeWidth={1.75} style={{ width: px(28), height: px(28) }} aria-hidden="true" />
          )}
        </button>
      }
    />
  );
}

/** "Already have an account? Log in": the line under each view. */
export function SwitchLine({ prompt, action, onClick }: { prompt: string; action: string; onClick: () => void }) {
  return (
    <p
      className="flex items-baseline justify-center text-[#2c344c]"
      style={{
        marginTop: px(20),
        gap: px(13),
        fontSize: px(16.5, 13),
        lineHeight: 1.1,
      }}
    >
      {prompt}
      <button
        type="button"
        onClick={onClick}
        className="font-bold transition-colors hover:text-[#7f5a22]"
        style={{ fontSize: px(20, 14), color: "#9a6a24" }}
      >
        {action}
      </button>
    </p>
  );
}

/** "Check your inbox": what Register and Reset Password show once their email is sent. */
export function SentPanel({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div role="status" className="flex flex-col items-center text-center" style={{ marginTop: px(30) }}>
      <span
        className="flex items-center justify-center rounded-full bg-[#fbf3e6] ring-1 ring-[#ecd9b6]"
        style={{ width: px(76), height: px(76), color: GOLD }}
      >
        <MailCheck strokeWidth={1.6} style={{ width: px(36), height: px(36) }} aria-hidden="true" />
      </span>
      <h3
        className="font-bold tracking-[-0.02em]"
        style={{
          marginTop: px(18),
          fontSize: px(28, 20),
          lineHeight: 1.1,
          color: INK,
        }}
      >
        {title}
      </h3>
      <div
        className="text-balance"
        style={{
          marginTop: px(10),
          fontSize: px(16.5, 13),
          lineHeight: 1.45,
          color: MUTED,
        }}
      >
        {children}
      </div>
    </div>
  );
}

/** Seconds left before an email may be sent again; counts down once started. */
export function useCooldown(seconds: number): {
  left: number;
  start: () => void;
} {
  const [left, setLeft] = useState(0);
  useEffect(() => {
    if (left <= 0) return;
    const t = setTimeout(() => setLeft((s) => s - 1), 1000);
    return () => clearTimeout(t);
  }, [left]);
  return { left, start: () => setLeft(seconds) };
}

/** A short numbered "how it works" list under a form. */
export function Steps({ title, steps }: { title: string; steps: ReactNode[] }) {
  return (
    <div className="border-t border-[#eceef3]" style={{ marginTop: px(30), paddingTop: px(20) }}>
      <p
        className="font-semibold uppercase"
        style={{
          fontSize: px(12.5, 11),
          letterSpacing: "0.08em",
          color: MUTED,
        }}
      >
        {title}
      </p>
      <ol className="grid" style={{ marginTop: px(14), gap: px(13) }}>
        {steps.map((step, i) => (
          <li
            key={i}
            className="flex items-start"
            style={{
              gap: px(13),
              fontSize: px(15.5, 13),
              lineHeight: 1.35,
              color: TEXT,
            }}
          >
            <span
              aria-hidden="true"
              className="flex shrink-0 items-center justify-center rounded-full bg-[#fbf3e6] font-semibold ring-1 ring-[#ecd9b6]"
              style={{
                width: px(26, 20),
                height: px(26, 20),
                fontSize: px(13.5, 11),
                color: GOLD,
              }}
            >
              {i + 1}
            </span>
            <span style={{ paddingTop: px(3) }}>{step}</span>
          </li>
        ))}
      </ol>
    </div>
  );
}
