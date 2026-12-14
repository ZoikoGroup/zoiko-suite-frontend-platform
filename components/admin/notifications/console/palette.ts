// Colours of the Notifications & Communications mock (2048×1603, sampled),
// each with a dark-mode partner. A state always carries a word too, never
// colour alone.

import type { Category, Priority, Tone } from "@/lib/notification-inbox";

export const INK = "text-[#0b1b3a] dark:text-slate-100";
export const BODY = "text-[#2b3445] dark:text-slate-200";
export const MUTED = "text-[#66707e] dark:text-slate-400";
export const FAINT = "text-[#8b93a0] dark:text-slate-500";
export const LINK = "text-[#245b92] hover:underline dark:text-blue-300";

export const CARD =
  "rounded-[12px] border border-[#e4e9f0] bg-white shadow-[0_1px_2px_rgba(16,24,40,0.04)] dark:border-slate-800 dark:bg-slate-900";

export const DIVIDE = "border-[#edf0f4] dark:border-slate-800";

export const OUTLINE =
  "border border-[#dfe4ec] bg-white text-[#14223d] hover:bg-[#f6f8fb] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#245b92]/40 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:hover:bg-slate-800";

/** The one gold command in the header. */
export const GOLD =
  "bg-[linear-gradient(90deg,#c98626,#e8ad4d)] text-white shadow-[0_2px_6px_rgba(201,134,38,0.28)] hover:brightness-[1.05] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#c69a4f] focus-visible:ring-offset-2";

export const NAVY =
  "bg-[#0b315e] text-white hover:bg-[#0e3b70] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0b315e]/40 focus-visible:ring-offset-2 dark:bg-blue-600 dark:hover:bg-blue-500";

export const CHIP: Record<Tone | "violet", string> = {
  red: "bg-[#ffecec] text-[#b4283f] dark:bg-rose-500/15 dark:text-rose-300",
  amber: "bg-[#fdf1dc] text-[#9c6f22] dark:bg-amber-500/15 dark:text-amber-300",
  blue: "bg-[#e5f0ff] text-[#2f5d92] dark:bg-blue-500/15 dark:text-blue-300",
  green: "bg-[#e1f8ee] text-[#0c7a4c] dark:bg-emerald-500/15 dark:text-emerald-300",
  slate: "bg-[#eef1f5] text-[#5b6472] dark:bg-slate-800 dark:text-slate-300",
  violet: "bg-[#efecfd] text-[#5b4fb0] dark:bg-violet-500/15 dark:text-violet-300",
};

export const PRIORITY_TONE: Record<Priority, Tone> = { critical: "red", high: "amber", normal: "blue" };

export const CATEGORY_TONE: Record<Category, Tone | "violet"> = {
  security: "violet",
  governance: "blue",
  operations: "slate",
  finance: "amber",
};

/** Icon tiles: the KPI cards and the list rows. */
export const TILE = {
  blue: "bg-[#e9f3ff] text-[#2a6cb0] dark:bg-blue-500/15 dark:text-blue-300",
  amber: "bg-[#fff2df] text-[#c98a2b] dark:bg-amber-500/15 dark:text-amber-300",
  red: "bg-[#fef0ef] text-[#d23c4f] dark:bg-rose-500/15 dark:text-rose-300",
  violet: "bg-[#f2eefd] text-[#6a55c4] dark:bg-violet-500/15 dark:text-violet-300",
  green: "bg-[#eafbf3] text-[#1f9a5c] dark:bg-emerald-500/15 dark:text-emerald-300",
} as const;

export const DOT: Record<Tone, string> = {
  green: "bg-[#0e9a62]",
  amber: "bg-[#d08f33]",
  red: "bg-[#d23c4f]",
  blue: "bg-[#2a6cb0]",
  slate: "bg-[#a3abb7]",
};

export const WORD: Record<Tone, string> = {
  green: "text-[#2b3445] dark:text-slate-200",
  amber: "text-[#a26d1f] dark:text-amber-300",
  red: "text-[#c23b50] dark:text-rose-300",
  blue: "text-[#2f5d92] dark:text-blue-300",
  slate: "text-[#66707e] dark:text-slate-400",
};
