"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { ChevronDown } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * The period box on a chart card. The period lives in the URL, so the server
 * renders the chart; choosing one navigates to that URL.
 */
export function RangeSelect({
  label,
  value,
  options,
}: {
  label: string;
  value: string;
  options: { value: string; label: string; href: string }[];
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <label className={cn("relative block", pending && "opacity-60")}>
      <span className="sr-only">{label}</span>
      <select
        value={value}
        onChange={(e) => {
          const next = options.find((o) => o.value === e.target.value);
          if (next) start(() => router.push(next.href, { scroll: false }));
        }}
        className="h-[32px] w-[132px] cursor-pointer appearance-none rounded-lg border border-slate-200 bg-white pl-3 pr-8 text-[13px] text-[#0b1838] shadow-[0_1px_1px_rgba(16,24,40,0.03)] outline-none hover:border-slate-300 focus-visible:ring-2 focus-visible:ring-navy-500 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
      >
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
      <ChevronDown className="pointer-events-none absolute right-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
    </label>
  );
}
