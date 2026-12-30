import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const replace = vi.fn();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace, push: vi.fn(), refresh: vi.fn(), prefetch: vi.fn(), back: vi.fn(), forward: vi.fn() }),
  usePathname: () => "/admin/x",
}));

import { LiveSearchInput } from "./LiveSearchInput";

function Toolbar({ q = "" }: { q?: string }) {
  return (
    <form action="/admin/x">
      <input type="hidden" name="tab" value="a" />
      <label className="relative">
        <span className="sr-only">Search</span>
        <LiveSearchInput name="q" defaultValue={q} placeholder="Search…" announce="3 rows found" />
      </label>
    </form>
  );
}

const box = () => screen.getByPlaceholderText("Search…") as HTMLInputElement;
const type = (v: string) => fireEvent.change(box(), { target: { value: v } });

describe("LiveSearchInput", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    replace.mockClear();
  });
  afterEach(() => {
    cleanup();
    vi.useRealTimers();
  });

  it("searches 350 ms after typing stops, keeping the form's other fields", () => {
    render(<Toolbar />);
    type("a");
    type("ab");
    type("abc");
    act(() => vi.advanceTimersByTime(349));
    expect(replace).not.toHaveBeenCalled();
    act(() => vi.advanceTimersByTime(1));
    expect(replace).toHaveBeenCalledTimes(1);
    expect(replace).toHaveBeenCalledWith("/admin/x?tab=a&q=abc", { scroll: false });
  });

  it("Enter searches at once and does not submit the form", () => {
    const submit = vi.fn((e: Event) => e.preventDefault());
    render(<Toolbar />);
    box().form!.addEventListener("submit", submit);
    type("abc");
    const ev = fireEvent.keyDown(box(), { key: "Enter" });
    expect(ev).toBe(false); // default prevented
    expect(replace).toHaveBeenCalledWith("/admin/x?tab=a&q=abc", { scroll: false });
    act(() => vi.advanceTimersByTime(2000));
    expect(replace).toHaveBeenCalledTimes(1);
    expect(submit).not.toHaveBeenCalled();
  });

  it("Escape clears the box and shows everything at once", () => {
    render(<Toolbar q="abc" />);
    fireEvent.keyDown(box(), { key: "Escape" });
    expect(box().value).toBe("");
    expect(replace).toHaveBeenCalledWith("/admin/x?tab=a", { scroll: false });
  });

  it("an empty or blank box searches at once, without a q parameter", () => {
    render(<Toolbar q="abc" />);
    type("  ");
    expect(replace).toHaveBeenCalledWith("/admin/x?tab=a", { scroll: false });
  });

  it("keeps what is being typed when the page re-renders with the value it sent", () => {
    const { rerender } = render(<Toolbar />);
    type("abc");
    act(() => vi.advanceTimersByTime(350));
    type("abcd");
    rerender(<Toolbar q="abc" />);
    expect(box().value).toBe("abcd");
  });

  it("shows a value changed from outside (a KPI click or Clear link)", () => {
    const { rerender } = render(<Toolbar q="abc" />);
    rerender(<Toolbar q="" />);
    expect(box().value).toBe("");
    rerender(<Toolbar q="zzz" />);
    expect(box().value).toBe("zzz");
  });

  it("waits for IME composition to end", () => {
    render(<Toolbar />);
    fireEvent.compositionStart(box());
    type("नम");
    act(() => vi.advanceTimersByTime(2000));
    expect(replace).not.toHaveBeenCalled();
    fireEvent.compositionEnd(box());
    act(() => vi.advanceTimersByTime(350));
    expect(replace).toHaveBeenCalledWith("/admin/x?tab=a&q=%E0%A4%A8%E0%A4%AE", { scroll: false });
  });

  it("does not search after it is gone", () => {
    const { unmount } = render(<Toolbar />);
    type("abc");
    unmount();
    act(() => vi.advanceTimersByTime(2000));
    expect(replace).not.toHaveBeenCalled();
  });

  it("does not search again for the same query", () => {
    render(<Toolbar q="abc" />);
    type("abc ");
    act(() => vi.advanceTimersByTime(2000));
    expect(replace).not.toHaveBeenCalled();
  });

  it("announces the result after a live search, not on first render", () => {
    render(<Toolbar />);
    expect(screen.getByRole("status").textContent).toBe("");
    type("abc");
    act(() => vi.advanceTimersByTime(350));
    expect(screen.getByRole("status").textContent).toBe("3 rows found");
  });
});
