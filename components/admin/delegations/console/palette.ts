// Colours of the Delegated Authority mock (1800×1425, sampled), each with a
// dark-mode partner. States and decisions always carry a word too, never
// colour alone.

import type { State } from "@/lib/delegated-authority";

export const INK = "text-[#0d1f3c] dark:text-slate-100";
export const BODY = "text-[#2b3445] dark:text-slate-200";
export const MUTED = "text-[#727b87] dark:text-slate-400";
export const LINK = "text-[#1b4b7a] hover:underline dark:text-blue-300";

export const CARD =
  "rounded-[10px] border border-[#e3e8ef] bg-white shadow-[0_1px_2px_rgba(16,24,40,0.04)] dark:border-slate-800 dark:bg-slate-900";

export const CHIP = {
  blue: "bg-[#e6f0fb] text-[#1f5c99] dark:bg-blue-500/15 dark:text-blue-300",
  green: "bg-[#e2f5ea] text-[#1c8250] dark:bg-emerald-500/15 dark:text-emerald-300",
  amber: "bg-[#fcf0da] text-[#a8711c] dark:bg-amber-500/15 dark:text-amber-300",
  red: "bg-[#fde7ea] text-[#c23b50] dark:bg-rose-500/15 dark:text-rose-300",
  slate: "bg-[#eef1f5] text-[#5b6472] dark:bg-slate-800 dark:text-slate-300",
} as const;
export type Tone = keyof typeof CHIP;

export const STATE_TONE: Record<State, Tone> = {
  pending: "blue",
  scheduled: "blue",
  active: "green",
  expiring: "amber",
  suspended: "red",
  revoked: "slate",
  expired: "slate",
};

export const TILE = {
  blue: "bg-[#e9f3fd] text-[#2a6cb0] dark:bg-blue-500/15 dark:text-blue-300",
  amber: "bg-[#fbf1da] text-[#c98a2b] dark:bg-amber-500/15 dark:text-amber-300",
  red: "bg-[#ffedef] text-[#d6404f] dark:bg-rose-500/15 dark:text-rose-300",
  green: "bg-[#e3f7ec] text-[#1f9a5c] dark:bg-emerald-500/15 dark:text-emerald-300",
} as const;

export const WORD = {
  blue: "text-[#1f5c99] dark:text-blue-300",
  amber: "text-[#b07a22] dark:text-amber-300",
  red: "text-[#cc3d4f] dark:text-rose-300",
  green: "text-[#1c8a55] dark:text-emerald-300",
} as const;

/** The one gold command (header and drawer footer). */
export const GOLD =
  "bg-[linear-gradient(90deg,#b77b25,#edad53)] text-white shadow-[0_2px_6px_rgba(183,123,37,0.28)] hover:brightness-[1.05] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#c69751] focus-visible:ring-offset-2";

export const OUTLINE =
  "border border-[#dfe4ec] bg-white text-[#1d2a40] hover:bg-[#f6f8fb] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1b4b7a]/40 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:hover:bg-slate-800";
