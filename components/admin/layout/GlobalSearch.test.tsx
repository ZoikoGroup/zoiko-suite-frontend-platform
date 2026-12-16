import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const submitSearch = vi.fn(async () => ({ status: "idle" }));
vi.mock("@/app/admin/search/actions", () => ({
  loadSearchSurfaces: async () => ({ ok: true, surfaces: [{ scope: "obligations" }] }),
  submitSearch: (...args: unknown[]) => submitSearch(...(args as [])),
}));
vi.mock("@/components/admin/search/SearchResults", () => ({
  ReasonBadge: () => null,
  SearchOutcomeNotes: () => null,
  SearchResultList: () => null,
}));

import { GlobalSearch } from "./GlobalSearch";

const box = () => screen.getByRole("searchbox", { name: "Search" }) as HTMLInputElement;

async function ready() {
  render(<GlobalSearch />);
  // The surface list loads on first focus.
  await act(async () => {
    fireEvent.focus(box());
    await vi.runAllTimersAsync();
  });
}

describe("GlobalSearch live search", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    submitSearch.mockClear();
  });
  afterEach(() => {
    cleanup();
    vi.useRealTimers();
  });

  it("submits 350 ms after typing stops, from 2 characters", async () => {
    await ready();
    fireEvent.change(box(), { target: { value: "o" } });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(2000);
    });
    expect(submitSearch).not.toHaveBeenCalled();
    fireEvent.change(box(), { target: { value: "obl" } });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(349);
    });
    expect(submitSearch).not.toHaveBeenCalled();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1);
    });
    expect(submitSearch).toHaveBeenCalledTimes(1);
    const form = submitSearch.mock.calls[0] as unknown as [unknown, FormData];
    expect(form[1].get("query")).toBe("obl");
    expect(form[1].get("scope")).toBe("obligations");
  });

  it("going back under 2 characters drops the queued search", async () => {
    await ready();
    fireEvent.change(box(), { target: { value: "ob" } });
    fireEvent.change(box(), { target: { value: "o" } });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(2000);
    });
    expect(submitSearch).not.toHaveBeenCalled();
  });
});
