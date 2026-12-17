import { afterEach, describe, expect, it, vi } from "vitest";
import { ApiError, apiFetch, NetworkError } from "./api-client";

function mockFetch(impl: () => Promise<Response>) {
  return vi.spyOn(globalThis, "fetch").mockImplementation(impl);
}

const json = (status: number, body: unknown) =>
  Promise.resolve(new Response(JSON.stringify(body), { status }));

afterEach(() => vi.restoreAllMocks());

describe("apiFetch", () => {
  it("calls the configured API base URL and returns JSON", async () => {
    const spy = mockFetch(() => json(200, { status: "ok" }));
    await expect(apiFetch("/health")).resolves.toEqual({ status: "ok" });
    expect(spy).toHaveBeenCalledWith(
      "http://localhost:4000/api/health",
      expect.objectContaining({ credentials: "include" }),
    );
  });

  it("throws ApiError carrying the backend error body", async () => {
    mockFetch(() =>
      json(404, {
        statusCode: 404,
        error: "Not Found",
        message: "Lead not found",
        path: "/api/leads/1",
        timestamp: "2026-01-01T00:00:00.000Z",
      }),
    );
    const err = await apiFetch("/leads/1").catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ApiError);
    expect((err as ApiError).status).toBe(404);
    expect((err as ApiError).message).toBe("Lead not found");
  });

  it("joins validation message arrays", async () => {
    mockFetch(() => json(400, { statusCode: 400, message: ["a is required", "b is invalid"] }));
    await expect(apiFetch("/x")).rejects.toThrow("a is required, b is invalid");
  });

  it("throws NetworkError when the server is unreachable", async () => {
    mockFetch(() => Promise.reject(new TypeError("Failed to fetch")));
    await expect(apiFetch("/health")).rejects.toBeInstanceOf(NetworkError);
  });
});
