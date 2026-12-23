import { afterEach, describe, expect, it, vi } from "vitest";
import { render, screen, fireEvent, cleanup } from "@testing-library/react";

const run = vi.fn();
vi.mock("@/app/admin/legal/round2-governance-actions", () => ({ runRound2Command: (...a: unknown[]) => run(...a) }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));

import { CommandForm } from "./CommandForm";

afterEach(cleanup);

describe("CommandForm", () => {
  it("previews the evidence references and the body before anything is sent, and sends nothing on review", () => {
    render(<CommandForm commandKey="proxy.revoke" targetId="r1" targetSub="d1" />);
    fireEvent.change(screen.getByLabelText(/Reason/), { target: { value: "Instrument withdrawn" } });
    fireEvent.click(screen.getByRole("button", { name: /Review before sending/ }));
    expect(screen.getByText(/Review what will be sent/)).toBeTruthy();
    expect(screen.getByText("Instrument withdrawn")).toBeTruthy();
    expect(run).not.toHaveBeenCalled();
    expect(screen.queryByText(/Confirmed by the service/)).toBeNull();
  });
  it("shows the live evidence preview while typing references", () => {
    render(<CommandForm commandKey="dispute.resolve" targetId="d1" version={3} />);
    fireEvent.change(screen.getByLabelText(/Evidence references/), { target: { value: "doc-1, doc-2" } });
    expect(screen.getByText(/2 references will be recorded as cited, not read/)).toBeTruthy();
  });
  it("blocks review with a visible reason when a required field is missing", () => {
    render(<CommandForm commandKey="proxy.revoke" targetId="r1" targetSub="d1" />);
    fireEvent.click(screen.getByRole("button", { name: /Review before sending/ }));
    expect(screen.getByRole("alert").textContent).toMatch(/Reason is required/);
  });
});
