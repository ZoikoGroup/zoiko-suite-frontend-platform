// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { LIVE_MAX_WAIT_MS, LIVE_WAIT_MS, createLiveTimer, liveSearchHref } from "./live-search";

describe("createLiveTimer", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("uses the agreed timings", () => {
    expect(LIVE_WAIT_MS).toBe(350);
    expect(LIVE_MAX_WAIT_MS).toBe(1000);
  });

  it("debounces: runs once, 350 ms after the last change", () => {
    const run = vi.fn();
    const t = createLiveTimer({ wait: 350, maxWait: 1000 }, run);
    t.schedule("v");
    vi.advanceTimersByTime(100);
    t.schedule("ve");
    vi.advanceTimersByTime(349);
    expect(run).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(run).toHaveBeenCalledTimes(1);
    expect(run).toHaveBeenCalledWith("ve");
    expect(t.pending()).toBe(false);
  });

  it("throttles continuous typing: at most one run per second, then one after the last key", () => {
    const run = vi.fn();
    const t = createLiveTimer({ wait: 350, maxWait: 1000 }, run);
    const at: number[] = [];
    run.mockImplementation(() => at.push(Date.now()));
    const start = Date.now();
    for (let ms = 0; ms < 2500; ms += 100) {
      t.schedule(`q${ms}`);
      vi.advanceTimersByTime(100);
    }
    vi.advanceTimersByTime(2000);
    const rel = at.map((x) => x - start);
    // Two max-wait runs during the burst, one trailing run after it.
    expect(rel).toEqual([1000, 2000, 2400 + 350]);
    expect(run).toHaveBeenLastCalledWith("q2400");
  });

  it("flush runs now and clears the pending run", () => {
    const run = vi.fn();
    const t = createLiveTimer({ wait: 350, maxWait: 1000 }, run);
    t.schedule("x");
    expect(t.pending()).toBe(true);
    t.flush();
    expect(run).toHaveBeenCalledWith("x");
    vi.advanceTimersByTime(2000);
    expect(run).toHaveBeenCalledTimes(1);
  });

  it("flush with nothing pending does nothing", () => {
    const run = vi.fn();
    createLiveTimer({ wait: 350, maxWait: 1000 }, run).flush();
    expect(run).not.toHaveBeenCalled();
  });

  it("cancel drops the pending run", () => {
    const run = vi.fn();
    const t = createLiveTimer({ wait: 350, maxWait: 1000 }, run);
    t.schedule("x");
    t.cancel();
    vi.advanceTimersByTime(2000);
    expect(run).not.toHaveBeenCalled();
    expect(t.pending()).toBe(false);
  });
});

describe("liveSearchHref", () => {
  function form(html: string, action = "/admin/governance"): HTMLFormElement {
    const f = document.createElement("form");
    if (action) f.setAttribute("action", action);
    f.innerHTML = html;
    return f;
  }

  const FIELDS = `
    <input type="hidden" name="tab" value="replays">
    <input type="hidden" name="days" value="7">
    <input type="hidden" name="page" value="3">
    <select name="status"><option value="">All</option><option value="APPROVED" selected>Approved</option></select>
    <select name="domain"><option value="" selected>All</option></select>
    <input type="search" name="q" value="old">`;

  it("keeps the other filters, drops page and empty fields, uses the typed value", () => {
    expect(liveSearchHref(form(FIELDS), "q", "  vendor ", "/x")).toBe("/admin/governance?tab=replays&days=7&status=APPROVED&q=vendor");
  });

  it("a blank value removes the search parameter", () => {
    expect(liveSearchHref(form(FIELDS), "q", "   ", "/x")).toBe("/admin/governance?tab=replays&days=7&status=APPROVED");
  });

  it("falls back to the current path and gives a bare path with no parameters", () => {
    expect(liveSearchHref(form(`<input name="q" value="">`, ""), "q", "", "/admin/policies")).toBe("/admin/policies");
  });

  it("encodes the value", () => {
    expect(liveSearchHref(form(`<input name="q">`), "q", "a&b c", "/x")).toBe("/admin/governance?q=a%26b+c");
  });
});
