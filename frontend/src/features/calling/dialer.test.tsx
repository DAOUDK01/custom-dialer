import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { CallState, LineState } from "./use-softphone";

const softphone = {
  line: { status: "ready" } as LineState,
  call: { phase: "idle" } as CallState,
  muted: false,
  audioRef: { current: null },
  dial: vi.fn(),
  hangup: vi.fn(),
  toggleMute: vi.fn(),
  sendDigit: vi.fn(),
  reset: vi.fn(),
  reconnect: vi.fn(),
};
vi.mock("./use-softphone", () => ({ useSoftphone: () => softphone }));

const { Dialer } = await import("./dialer");

function mockStatus(body: unknown, status = 200) {
  vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response(JSON.stringify(body), { status }));
}

function renderDialer() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <Dialer />
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  softphone.line = { status: "ready" };
  softphone.call = { phase: "idle" };
  softphone.muted = false;
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.clearAllMocks();
});

describe("Dialer", () => {
  it("explains when calling is not set up on the server", async () => {
    mockStatus({ configured: false, callerId: null });
    renderDialer();
    expect(await screen.findByText("Calling is not available")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Call" })).not.toBeInTheDocument();
  });

  it("shows the caller ID and dials a typed number in E.164", async () => {
    mockStatus({ configured: true, callerId: "+12025550100" });
    renderDialer();
    expect(await screen.findByText(/Calling from \(202\) 555-0100/)).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText("Phone number"), { target: { value: "(415) 555-0199" } });
    fireEvent.click(screen.getByRole("button", { name: "Call" }));
    expect(softphone.dial).toHaveBeenCalledWith("+14155550199");
  });

  it("builds the number from the keypad", async () => {
    mockStatus({ configured: true, callerId: "+12025550100" });
    renderDialer();
    await screen.findByRole("group", { name: "Keypad" });
    for (const key of "4155550199") fireEvent.click(screen.getByRole("button", { name: key }));
    expect(screen.getByLabelText("Phone number")).toHaveValue("4155550199");
    fireEvent.click(screen.getByRole("button", { name: "Call" }));
    expect(softphone.dial).toHaveBeenCalledWith("+14155550199");
  });

  it("refuses invalid and international numbers without dialing", async () => {
    mockStatus({ configured: true, callerId: "+12025550100" });
    renderDialer();
    const input = await screen.findByLabelText("Phone number");

    fireEvent.change(input, { target: { value: "+44 20 7946 0958" } });
    fireEvent.click(screen.getByRole("button", { name: "Call" }));
    expect(screen.getByText("Only US and Canada (+1) numbers can be called")).toBeInTheDocument();
    expect(softphone.dial).not.toHaveBeenCalled();
  });

  it("disables calling until the line is ready, and offers reconnect on error", async () => {
    softphone.line = { status: "error", message: "Calling is unavailable: SignalWire rejected the project credentials" };
    mockStatus({ configured: true, callerId: "+12025550100" });
    renderDialer();
    expect(await screen.findByRole("alert")).toHaveTextContent("SignalWire rejected the project credentials");
    expect(screen.getByRole("button", { name: "Call" })).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "Reconnect" }));
    expect(softphone.reconnect).toHaveBeenCalled();
  });

  it("shows in-call controls and sends DTMF only once connected", async () => {
    softphone.call = { phase: "connected", to: "+14155550199", connectedAt: Date.now() };
    mockStatus({ configured: true, callerId: "+12025550100" });
    renderDialer();
    expect(await screen.findByText("(415) 555-0199")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Mute" }));
    expect(softphone.toggleMute).toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "Show keypad" }));
    fireEvent.click(screen.getByRole("button", { name: "Pound" }));
    expect(softphone.sendDigit).toHaveBeenCalledWith("#");

    fireEvent.click(screen.getByRole("button", { name: "Hang up" }));
    expect(softphone.hangup).toHaveBeenCalled();
  });

  it("warns when no caller ID number is configured", async () => {
    mockStatus({ configured: true, callerId: null });
    renderDialer();
    expect(await screen.findByText(/No caller ID number is set/)).toBeInTheDocument();
  });
});
