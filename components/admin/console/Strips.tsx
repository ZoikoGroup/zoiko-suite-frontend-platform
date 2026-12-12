// Two small explanatory pieces the designs carry: the lifecycle strip under a page
// header (what a record goes through here) and the row of control cards at the
// foot of a page (what the platform enforces). Both are static text, so the words
// must describe what the page's services really do, not what a design hopes for.

import type { ReactNode } from "react";
import type { LucideIcon } from "lucide-react";

/** "Governed record lifecycle  Capture · screening · …" with optional scope chips on the right. */
export function LifecycleStrip({ title, steps, separator = "·", chips = [] }: { title: string; steps: string[]; separator?: string; chips?: string[] }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 rounded-xl border border-navy-100 bg-navy-50/70 px-4 py-2.5 text-[12.5px] dark:border-slate-800 dark:bg-slate-900/60">
      <p className="flex min-w-0 flex-wrap items-baseline gap-x-3 gap-y-0.5 text-slate-600 dark:text-slate-300">
        <span className="font-semibold text-navy-950 dark:text-slate-100">{title}</span>
        <span className="text-slate-300 dark:text-slate-600" aria-hidden>
          |
        </span>
        <span>{steps.join(` ${separator} `)}</span>
      </p>
      {chips.length > 0 && (
        <ul className="flex flex-wrap gap-2">
          {chips.map((c) => (
            <li key={c} className="rounded-md border border-navy-100 bg-white px-2 py-0.5 text-[11.5px] text-slate-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300">
              {c}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export type ControlCard = { icon: LucideIcon; title: string; body: ReactNode };

/** Three (or so) cards of what the platform enforces, as the page's closing statement. */
export function ControlCards({ cards }: { cards: ControlCard[] }) {
  return (
    <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
      {cards.map(({ icon: Icon, title, body }) => (
        <section key={title} className="rounded-xl border border-slate-200 bg-white px-4 py-3 dark:border-slate-800 dark:bg-slate-900">
          <h3 className="flex items-center gap-2 text-[13px] font-semibold text-navy-950 dark:text-slate-100">
            <Icon className="h-4 w-4 text-navy-600 dark:text-navy-300" aria-hidden />
            {title}
          </h3>
          <p className="mt-1 text-[12px] leading-relaxed text-slate-600 dark:text-slate-400">{body}</p>
        </section>
      ))}
    </div>
  );
}
