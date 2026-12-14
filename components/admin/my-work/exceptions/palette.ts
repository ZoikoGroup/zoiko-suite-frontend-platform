// Colours of the Exceptions mock, sampled from it (1536×1024 at 1:1), with a
// dark-mode partner for each. Severity and status always carry a word too,
// never colour alone.

import type { Severity, Stage } from "@/lib/my-work-exceptions";

export const INK = "text-[#0b1838] dark:text-slate-100";
export const BODY = "text-[#27324d] dark:text-slate-200";
export const MUTED = "text-[#5d6982] dark:text-slate-400";

export const CARD =
  "rounded-[12px] border border-[#e6ebf3] bg-white shadow-[0_1px_3px_rgba(16,24,40,0.05)] dark:border-slate-800 dark:bg-slate-900";

/** Chart colours (SVG fills/strokes). */
export const SEVERITY_COLOR: Record<Severity, string> = {
  critical: "#f02f2a",
  high: "#fb7045",
  medium: "#eebf6d",
  low: "#0b5fc0",
  unrated: "#9aa3b2",
};

export const SEVERITY_CHIP: Record<Severity, string> = {
  critical: "bg-[#ffdcd9] text-[#de2f28] dark:bg-rose-500/20 dark:text-rose-300",
  high: "bg-[#ffe3df] text-[#e2493c] dark:bg-orange-500/20 dark:text-orange-300",
  medium: "bg-[#fff0d9] text-[#c4800f] dark:bg-amber-500/20 dark:text-amber-300",
  low: "bg-[#e3f0fd] text-[#1f6fd1] dark:bg-blue-500/20 dark:text-blue-300",
  unrated: "bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300",
};

/** Status chips: by source status where the mock gives one a colour of its own. */
export function statusChip(status: string, stage: Stage): string {
  if (status === "INVESTIGATING") return "bg-[#efe7fe] text-[#7a4fe0] dark:bg-violet-500/20 dark:text-violet-300";
  if (status === "ESCALATED") return "bg-[#fff0d9] text-[#b8700c] dark:bg-amber-500/20 dark:text-amber-300";
  if (stage === "open") return "bg-[#feebe6] text-[#e4542f] dark:bg-orange-500/20 dark:text-orange-300";
  if (stage === "in_progress") return "bg-[#e2edfc] text-[#1d58c9] dark:bg-blue-500/20 dark:text-blue-300";
  if (status === "RESOLVED" || status === "CLOSED") return "bg-[#dcf5e6] text-[#17804a] dark:bg-emerald-500/20 dark:text-emerald-300";
  return "bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300";
}

export const TREND = {
  opened: "#ef3b36",
  resolved: "#22a55a",
  overdue: "#eaa93b",
};

/** Ageing bars, oldest first (red → grey), as gradients. */
export const AGE_FILL: Record<string, string> = {
  "30+": "linear-gradient(90deg,#f02f2a,#f8423c)",
  "15-30": "linear-gradient(90deg,#f8603f,#fd7a4f)",
  "7-14": "linear-gradient(90deg,#e6a43c,#f6cd7e)",
  "1-6": "linear-gradient(90deg,#0b5fc0,#5b9fe6)",
  "0": "linear-gradient(90deg,#8e8e8e,#a3a3a3)",
};

/** Domain bars: the two largest navy, the rest light blue (the mock). */
export function domainFill(i: number): string {
  return i < 2 ? "#0a3f84" : "#62a2e6";
}

/** Recurring-type bars: navy fading to blue by rank. */
export const TOP_FILL = [
  "linear-gradient(90deg,#023e84,#0a4c97)",
  "linear-gradient(90deg,#0b62bd,#2f7fd6)",
  "linear-gradient(90deg,#2b7bd3,#5598e2)",
  "linear-gradient(90deg,#2f80d8,#4f95e0)",
  "linear-gradient(90deg,#2f80d8,#4f95e0)",
];

export const TILE = {
  red: "bg-[#fde8e7] text-[#e5322d] dark:bg-rose-500/15 dark:text-rose-300",
  amber: "bg-[#fcf0d8] text-[#d48f22] dark:bg-amber-500/15 dark:text-amber-300",
  blue: "bg-[#e2effc] text-[#1d5fd1] dark:bg-blue-500/15 dark:text-blue-300",
  green: "bg-[#dcf6e6] text-[#1d9a52] dark:bg-emerald-500/15 dark:text-emerald-300",
} as const;

export const SPARK = {
  red: "#ef4444",
  amber: "#f0b33f",
  blue: "#2563eb",
  green: "#22a55a",
} as const;
