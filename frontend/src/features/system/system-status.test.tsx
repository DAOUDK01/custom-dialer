import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { SystemStatus } from "./system-status";

function renderWithQuery() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <SystemStatus />
    </QueryClientProvider>,
  );
}

function routeFetch(routes: Record<string, () => Promise<Response>>) {
  vi.spyOn(globalThis, "fetch").mockImplementation((input) => {
    const url = String(input);
    const key = Object.keys(routes).find((k) => url.endsWith(k));
    return key ? routes[key]() : Promise.reject(new TypeError("Failed to fetch"));
  });
}

const json = (status: number, body: unknown) =>
  Promise.resolve(new Response(JSON.stringify(body), { status }));

const card = (title: string) => screen.getByText(title).closest("[data-slot=card]") as HTMLElement;

afterEach(() => vi.restoreAllMocks());

describe("SystemStatus", () => {
  it("shows API and database as operational", async () => {
    routeFetch({
      "/health": () => json(200, { status: "ok", service: "business-dialer-api", uptimeSeconds: 5 }),
      "/health/ready": () => json(200, { status: "ok", details: { database: { status: "up" } } }),
    });
    renderWithQuery();
    expect(await within(card("API server")).findByText("Operational")).toBeInTheDocument();
    expect(await within(card("Database")).findByText("Operational")).toBeInTheDocument();
  });

  it("shows the database as unavailable when readiness returns 503", async () => {
    routeFetch({
      "/health": () => json(200, { status: "ok", service: "business-dialer-api", uptimeSeconds: 5 }),
      "/health/ready": () =>
        json(503, { statusCode: 503, details: { database: { status: "down", message: "ECONNREFUSED" } } }),
    });
    renderWithQuery();
    expect(await within(card("API server")).findByText("Operational")).toBeInTheDocument();
    expect(await within(card("Database")).findByText("Unavailable")).toBeInTheDocument();
  });

  it("shows the API as unavailable when it cannot be reached", async () => {
    routeFetch({});
    renderWithQuery();
    expect(await within(card("API server")).findByText("Unavailable")).toBeInTheDocument();
    expect(await screen.findByText("Cannot reach the API server")).toBeInTheDocument();
  });
});
