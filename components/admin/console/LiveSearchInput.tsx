"use client";

import { useEffect, useRef, useState, useSyncExternalStore, useTransition, type InputHTMLAttributes, type KeyboardEvent } from "react";
import { createPortal } from "react-dom";
import { usePathname, useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";
import { cn } from "@/lib/utils";
import { LIVE_MAX_WAIT_MS, LIVE_WAIT_MS, createLiveTimer, liveSearchHref, type LiveTimer } from "@/lib/live-search";

const noSubscribe = () => () => {};

/**
 * A register's search box that searches while the person types (design:
 * docs/superpowers/specs/2026-12-16-live-search-design.md). It sits inside the
 * register's GET form, which still works on Enter without JavaScript; with
 * JavaScript it replaces the URL from that form's fields 350 ms after typing
 * stops, at most once a second while typing goes on. Enter searches at once,
 * Escape clears. The parent must be `position: relative` (the spinner).
 *
 * The box keeps its own value: the server's re-render after a search passes
 * back the value it sent, which must not reset what has been typed since. A
 * different value (a Clear link, a KPI click) is shown.
 */
export function LiveSearchInput({
  name,
  defaultValue,
  announce,
  className,
  onKeyDown,
  ...rest
}: Omit<InputHTMLAttributes<HTMLInputElement>, "name" | "defaultValue" | "value" | "type" | "onChange"> & {
  name: string;
  /** The search value in the URL. */
  defaultValue: string;
  /** Said to screen readers when a live search settles, e.g. "6 decisions found". */
  announce?: string;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const [value, setValue] = useState(defaultValue);
  const [pending, startTransition] = useTransition();
  const [searched, setSearched] = useState(false);
  // True once in the browser (the status region is portalled to <body>).
  const mounted = useSyncExternalStore(noSubscribe, () => true, () => false);
  const input = useRef<HTMLInputElement>(null);
  const lastSent = useRef(defaultValue.trim());
  // Values sent since the URL last changed from outside: while a search is
  // loading, a re-render carrying one of them is an older answer, not news.
  const sent = useRef(new Set<string>());
  const pendingRef = useRef(false);
  const composing = useRef(false);
  const timer = useRef<LiveTimer | null>(null);

  function go(raw: string) {
    const form = input.current?.form;
    if (!form) return;
    const q = raw.trim();
    lastSent.current = q;
    sent.current.add(q);
    setSearched(true);
    startTransition(() => router.replace(liveSearchHref(form, name, q, pathname), { scroll: false }));
  }
  const goRef = useRef(go);

  function liveTimer(): LiveTimer {
    timer.current ??= createLiveTimer({ wait: LIVE_WAIT_MS, maxWait: LIVE_MAX_WAIT_MS }, (v) => goRef.current(v));
    return timer.current;
  }

  // Refs for the timer callback and the URL check, kept current after each
  // render (declared first: effects run in order, the URL check reads them).
  useEffect(() => {
    goRef.current = go;
    pendingRef.current = pending;
  });

  useEffect(() => () => timer.current?.cancel(), []);

  // The URL's value changed: adopt it unless it is what this box sent.
  useEffect(() => {
    const q = defaultValue.trim();
    if (q === lastSent.current) return;
    if (pendingRef.current && sent.current.has(q)) return;
    lastSent.current = q;
    sent.current.clear();
    timer.current?.cancel();
    setValue(defaultValue);
  }, [defaultValue]);

  function changed(v: string) {
    const q = v.trim();
    if (q === lastSent.current) {
      timer.current?.cancel();
      return;
    }
    if (!q) {
      timer.current?.cancel();
      go("");
      return;
    }
    liveTimer().schedule(v);
  }

  function keyDown(e: KeyboardEvent<HTMLInputElement>) {
    onKeyDown?.(e);
    if (e.defaultPrevented || composing.current) return;
    if (e.key === "Enter") {
      e.preventDefault();
      timer.current?.cancel();
      go(value);
    } else if (e.key === "Escape" && value) {
      e.preventDefault();
      timer.current?.cancel();
      setValue("");
      if (lastSent.current) go("");
    }
  }

  return (
    <>
      <input
        {...rest}
        ref={input}
        type="search"
        name={name}
        value={value}
        autoComplete="off"
        data-live-search=""
        data-pending={pending ? "" : undefined}
        aria-busy={pending || undefined}
        onChange={(e) => {
          setValue(e.target.value);
          if (!composing.current) changed(e.target.value);
        }}
        onCompositionStart={() => {
          composing.current = true;
        }}
        onCompositionEnd={(e) => {
          composing.current = false;
          changed(e.currentTarget.value);
        }}
        onKeyDown={keyDown}
        className={className}
      />
      {pending && (
        <Loader2
          aria-hidden
          className={cn(
            "pointer-events-none absolute top-1/2 h-3.5 w-3.5 -translate-y-1/2 animate-spin text-slate-400",
            // The browser's own clear (×) button sits at the right of a filled box.
            value ? "right-8" : "right-3",
          )}
        />
      )}
      {/* Outside the label, so the count is not read as part of the box's name. */}
      {mounted &&
        createPortal(
          <span role="status" aria-live="polite" className="sr-only">
            {searched && !pending ? (announce ?? "Results updated") : ""}
          </span>,
          document.body,
        )}
    </>
  );
}
