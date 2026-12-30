"use client";

// Instant inbox search (18 Dec 2026). The list filters the notices already in
// the browser on every keystroke, and on every step of a keyboard composition
// too: transliteration and text-suggestion keyboards type through one, and the
// shared live-search box waited for it to end, so for those readers nothing
// happened until Enter. The URL follows on the console's live-search timing
// (350 ms after a pause, at least once a second), so a reload, Back or a
// shared link keeps the search, and the server re-renders the details card
// for it. The search box, the list and "Mark visible read" share one state.

import { createContext, useContext, useEffect, useMemo, useRef, useState, useTransition, type ReactNode } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";
import { cn } from "@/lib/utils";
import { LIVE_MAX_WAIT_MS, LIVE_WAIT_MS, createLiveTimer, liveSearchHref, type LiveTimer } from "@/lib/live-search";
import { BASE, href, searchItems, type ListItem, type Query } from "@/lib/notification-inbox";
import { InboxPager, InboxRows, ShowingStrip } from "./inbox";
import { MarkReadButton } from "./client";
import { LINK, MUTED } from "./palette";

type Search = {
  /** What is in the box now. */
  raw: string;
  type(value: string): void;
  /** Enter: put the box's value in the URL now. */
  submit(): void;
  clear(): void;
  /** Callback ref for the search form (its fields build the URL). */
  setForm(el: HTMLFormElement | null): void;
  /** A URL update is loading. */
  pending: boolean;
  /** The box's value is the one in the URL. */
  synced: boolean;
  /** Notices in the tab and filters, before the search. */
  itemCount: number;
  rows: ListItem[];
  visible: ListItem[];
  page: number;
  pages: number;
  pageSize: number;
};

const SearchContext = createContext<Search | null>(null);

function useSearch(): Search {
  const s = useContext(SearchContext);
  if (!s) throw new Error("inbox search parts must sit inside <InboxSearchScope>");
  return s;
}

/**
 * `items` are the notices of the current tab and filters (not the search);
 * `urlQ` and `urlPage` are what the URL says now.
 */
export function InboxSearchScope({
  items,
  urlQ,
  urlPage,
  pageSize,
  children,
}: {
  items: ListItem[];
  urlQ: string;
  urlPage: number;
  pageSize: number;
  children: ReactNode;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const [raw, setRaw] = useState(urlQ);
  const [pending, startTransition] = useTransition();
  const form = useRef<HTMLFormElement>(null);
  const lastSent = useRef(urlQ.trim());
  // Values sent since the URL last changed from outside: while one is loading,
  // a render carrying an older one is not news.
  const sent = useRef(new Set<string>());
  const pendingRef = useRef(false);
  const timer = useRef<LiveTimer | null>(null);

  function sync(value: string) {
    const f = form.current;
    if (!f) return;
    const q = value.trim();
    lastSent.current = q;
    sent.current.add(q);
    startTransition(() => router.replace(liveSearchHref(f, "q", q, pathname), { scroll: false }));
  }
  const syncRef = useRef(sync);
  useEffect(() => {
    syncRef.current = sync;
    pendingRef.current = pending;
  });
  useEffect(() => () => timer.current?.cancel(), []);

  // The URL's search changed from outside (Clear link, KPI card, Back): show it.
  useEffect(() => {
    const q = urlQ.trim();
    if (q === lastSent.current) return;
    if (pendingRef.current && sent.current.has(q)) return;
    lastSent.current = q;
    sent.current.clear();
    timer.current?.cancel();
    setRaw(urlQ);
  }, [urlQ]);

  const rows = useMemo(() => searchItems(items, raw), [items, raw]);
  const synced = raw.trim() === urlQ.trim();
  const pages = Math.max(1, Math.ceil(rows.length / pageSize));
  // A new search starts on page 1, as the URL will once it catches up.
  const page = synced ? Math.min(Math.max(1, urlPage), pages) : 1;
  const visible = rows.slice((page - 1) * pageSize, page * pageSize);

  const search: Search = {
    raw,
    type(value) {
      setRaw(value);
      const q = value.trim();
      if (q === lastSent.current) {
        timer.current?.cancel();
        return;
      }
      if (!q) {
        timer.current?.cancel();
        sync("");
        return;
      }
      timer.current ??= createLiveTimer({ wait: LIVE_WAIT_MS, maxWait: LIVE_MAX_WAIT_MS }, (v) => syncRef.current(v));
      timer.current.schedule(value);
    },
    submit() {
      timer.current?.cancel();
      // Already in the URL (the timer got there first): nothing to send twice.
      if (raw.trim() !== lastSent.current) sync(raw);
    },
    clear() {
      timer.current?.cancel();
      setRaw("");
      if (lastSent.current) sync("");
    },
    setForm(el) {
      form.current = el;
    },
    pending,
    synced,
    itemCount: items.length,
    rows,
    visible,
    page,
    pages,
    pageSize,
  };
  return <SearchContext.Provider value={search}>{children}</SearchContext.Provider>;
}

/**
 * The search box. A plain GET form underneath, so Enter still searches without
 * JavaScript; with it, Enter only hurries the URL along.
 */
export function InstantSearchForm({ hidden, className }: { hidden: [string, string][]; className: string }) {
  const { raw, type, submit, clear, setForm, pending, rows } = useSearch();
  const input = useRef<HTMLInputElement>(null);
  // Text typed before the page's script ran is in the box but not in the
  // search state (React keeps the typed value when it takes the box over):
  // search it now rather than at the next keystroke.
  useEffect(() => {
    const typed = input.current?.value ?? "";
    if (typed !== raw) type(typed);
    // Once, when the box comes alive.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return (
    <form
      ref={setForm}
      action={BASE}
      method="get"
      role="search"
      className="relative min-w-0 flex-1"
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
    >
      {hidden.map(([k, v]) => (
        <input key={k} type="hidden" name={k} value={v} />
      ))}
      <input
        ref={input}
        type="search"
        name="q"
        value={raw}
        onChange={(e) => type(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Escape" && raw && !e.nativeEvent.isComposing) {
            e.preventDefault();
            clear();
          }
        }}
        autoComplete="off"
        aria-label="Search notifications"
        placeholder="Search notifications, entities, reference IDs..."
        data-testid="nt-search"
        data-pending={pending ? "" : undefined}
        className={className}
      />
      {pending && (
        <Loader2
          aria-hidden
          className={cn("pointer-events-none absolute top-1/2 h-3.5 w-3.5 -translate-y-1/2 animate-spin text-slate-400", raw ? "right-8" : "right-3")}
        />
      )}
      <span role="status" aria-live="polite" className="sr-only">
        {raw.trim() ? `${rows.length} notification${rows.length === 1 ? "" : "s"} found` : ""}
      </span>
    </form>
  );
}

/** "Mark visible read" for the rows on screen now, not the last server render. */
export function LiveMarkVisible({ className, children }: { className: string; children: ReactNode }) {
  const s = useSearch();
  return (
    <MarkReadButton ids={s.visible.flatMap((i) => i.unreadIds)} testId="nt-mark-visible" className={className}>
      {children}
    </MarkReadButton>
  );
}

/** The "Showing" strip, the rows and the pager, drawn from the search state. */
export function LiveResults({
  query,
  serverSelectedId,
  now,
  empty,
  note,
}: {
  query: Query;
  /** The details card's notice in the last server render. */
  serverSelectedId?: string;
  now: number;
  /** What the server says when the tab and filters hold nothing. */
  empty: ReactNode;
  note: string;
}) {
  const s = useSearch();
  const q = s.raw.trim();
  // Links carry what is on screen now, even before the URL catches up.
  const live: Query = { ...query, q: q || undefined, page: s.page > 1 ? String(s.page) : undefined };
  const names = useMemo(() => new Map(s.rows.map((i) => [i.entityId, i.entityName])), [s.rows]);
  const entityName = (id: string) => names.get(id) ?? "";
  const selectedId = query.id === "none" ? undefined : query.id || (s.synced ? serverSelectedId : s.visible[0]?.id);

  const noMatch =
    s.rows.length === 0 && q && s.itemCount > 0 ? (
      <div className={cn("max-w-[460px] px-6 py-14 text-center text-[13.5px] leading-relaxed", MUTED)} data-testid="nt-empty">
        Nothing matches this search or these filters.{" "}
        <Link href={href({ tab: query.tab })} scroll={false} className={cn("font-semibold", LINK)}>
          Clear them
        </Link>
      </div>
    ) : (
      empty
    );

  return (
    <>
      <ShowingStrip query={live} shown={s.visible.length} total={s.rows.length} />
      <InboxRows rows={s.visible} query={live} selectedId={selectedId} entityName={entityName} now={now} empty={noMatch} />
      <InboxPager
        m={
          s.rows.length
            ? {
                from: (s.page - 1) * s.pageSize + 1,
                to: Math.min(s.rows.length, s.page * s.pageSize),
                total: s.rows.length,
                page: s.page,
                pages: s.pages,
                at: (p) => href(live, { page: p === 1 ? undefined : String(p), id: undefined, pane: undefined }),
              }
            : null
        }
        note={note}
      />
    </>
  );
}
