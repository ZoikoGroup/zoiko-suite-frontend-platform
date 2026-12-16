import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DownloadButton } from "./DownloadButton";

function reply(status: number, body: BodyInit, headers: Record<string, string> = {}) {
  return Promise.resolve(new Response(body, { status, headers }));
}

describe("DownloadButton", () => {
  const fetchMock = vi.fn();
  const created = vi.fn(() => "blob:x");
  const revoked = vi.fn();
  let clicked: string[] = [];

  beforeEach(() => {
    fetchMock.mockReset();
    created.mockClear();
    revoked.mockClear();
    vi.stubGlobal("fetch", fetchMock);
    URL.createObjectURL = created;
    URL.revokeObjectURL = revoked;
    clicked = [];
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (this: HTMLAnchorElement) {
      clicked.push(this.download);
    });
  });
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  const press = async () => {
    await act(async () => {
      fireEvent.click(screen.getByRole("link", { name: /Export/ }));
    });
  };

  it("keeps a plain link for no-JavaScript readers", () => {
    render(<DownloadButton href="/admin/x/export?q=a">Export</DownloadButton>);
    expect(screen.getByRole("link", { name: /Export/ }).getAttribute("href")).toBe("/admin/x/export?q=a");
  });

  it("downloads the file under the server's name, staying on the page", async () => {
    fetchMock.mockReturnValue(reply(200, "a,b\n1,2\n", { "Content-Disposition": 'attachment; filename="governance-log-1.csv"' }));
    render(<DownloadButton href="/admin/x/export">Export</DownloadButton>);
    await press();
    expect(fetchMock).toHaveBeenCalledWith("/admin/x/export", expect.objectContaining({ credentials: "same-origin" }));
    expect(created).toHaveBeenCalledTimes(1);
    expect(clicked).toEqual(["governance-log-1.csv"]);
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("a refusal shows a warning toast in words, not the raw reply", async () => {
    fetchMock.mockReturnValue(
      reply(403, JSON.stringify({ error: "governance-decision-log-svc rejected the request (403) — AUTHORIZATION_DENIED: Principal not authorized" }), {
        "Content-Type": "application/json",
      }),
    );
    render(<DownloadButton href="/admin/x/export" refusedText="You do not hold the permission to export the Governance Log.">Export</DownloadButton>);
    await press();
    const toast = screen.getByRole("alert");
    expect(toast.textContent).toContain("Export refused");
    expect(toast.textContent).toContain("You do not hold the permission to export the Governance Log.");
    expect(toast.textContent).not.toContain("AUTHORIZATION_DENIED");
    expect(created).not.toHaveBeenCalled();
  });

  it("an ended session says so", async () => {
    fetchMock.mockReturnValue(reply(401, JSON.stringify({ error: "sign in again" })));
    render(<DownloadButton href="/admin/x/export">Export</DownloadButton>);
    await press();
    expect(screen.getByRole("alert").textContent).toContain("Your session has ended");
  });

  it("any other failure shows the server's reason", async () => {
    fetchMock.mockReturnValue(reply(503, JSON.stringify({ error: "governance-decision-log-svc unreachable" })));
    render(<DownloadButton href="/admin/x/export">Export</DownloadButton>);
    await press();
    expect(screen.getByRole("alert").textContent).toContain("governance-decision-log-svc unreachable");
  });

  it("the toast can be closed and closes itself", async () => {
    vi.useFakeTimers();
    fetchMock.mockReturnValue(reply(403, "{}"));
    render(<DownloadButton href="/admin/x/export">Export</DownloadButton>);
    await press();
    fireEvent.click(screen.getByRole("button", { name: "Dismiss" }));
    expect(screen.queryByRole("alert")).toBeNull();
    await press();
    expect(screen.getByRole("alert")).toBeTruthy();
    await act(async () => {
      vi.advanceTimersByTime(8000);
    });
    expect(screen.queryByRole("alert")).toBeNull();
    vi.useRealTimers();
  });
});
