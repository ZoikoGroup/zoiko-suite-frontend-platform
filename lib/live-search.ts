// Live search: the timing and URL rules every console search box shares
// (design: docs/superpowers/specs/2026-12-16-live-search-design.md).
//
// A search box runs its search 350 ms after the person stops typing
// (debounce). While they keep typing it still runs at most once a second
// (throttle, as a debounce max-wait), so a long query shows progress without a
// request per keystroke.

export const LIVE_WAIT_MS = 350;
export const LIVE_MAX_WAIT_MS = 1000;

export type LiveTimer = {
  /** Queue `value`; replaces any queued value. */
  schedule(value: string): void;
  /** Run the queued value now, if any. */
  flush(): void;
  /** Drop the queued value. */
  cancel(): void;
  pending(): boolean;
};

/**
 * A trailing-edge debounce with a max wait: `run` gets the latest value
 * `wait` ms after the last schedule, and never later than `maxWait` ms after
 * the first schedule of a burst.
 */
export function createLiveTimer(opts: { wait: number; maxWait: number }, run: (value: string) => void): LiveTimer {
  let timer: ReturnType<typeof setTimeout> | null = null;
  let burstStart = 0;
  let queued: string | null = null;

  const fire = () => {
    timer = null;
    const value = queued;
    queued = null;
    if (value !== null) run(value);
  };

  return {
    schedule(value) {
      const now = Date.now();
      if (queued === null) burstStart = now;
      queued = value;
      if (timer) clearTimeout(timer);
      const left = Math.max(0, opts.maxWait - (now - burstStart));
      timer = setTimeout(fire, Math.min(opts.wait, left));
    },
    flush() {
      if (timer) clearTimeout(timer);
      fire();
    },
    cancel() {
      if (timer) clearTimeout(timer);
      timer = null;
      queued = null;
    },
    pending: () => queued !== null,
  };
}

/**
 * The URL a GET search form would submit, with the search field set to
 * `value` (trimmed): every other field kept, empty fields and `page` dropped
 * (a new query starts on page 1). The path is the form's action, else
 * `pathname`.
 */
export function liveSearchHref(form: HTMLFormElement, name: string, value: string, pathname: string): string {
  const params = new URLSearchParams();
  for (const [key, v] of new FormData(form)) {
    if (typeof v !== "string" || key === name || key === "page" || v === "") continue;
    params.append(key, v);
  }
  const q = value.trim();
  if (q) params.set(name, q);
  const path = form.getAttribute("action") || pathname;
  const query = params.toString();
  return query ? `${path}?${query}` : path;
}
