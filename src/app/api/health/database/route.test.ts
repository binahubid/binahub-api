import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { GET } from "./route";

const transport = vi.fn<typeof fetch>();
const success = () => new Response(null, { headers: { "Content-Range": "*/0" } });

beforeEach(() => {
  vi.resetModules();
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://fake.invalid");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "anon-synthetic");
  vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "service-synthetic");
  vi.stubGlobal("fetch", transport.mockReset().mockImplementation(async () => success()));
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

async function expectUnavailable(response: Response) {
  expect(response.status).toBe(503);
  expect(response.headers.get("Cache-Control")).toContain("no-store");
  expect(await response.json()).toEqual({
    status: "degraded", service: "binahub-api", check: "database", database: "unavailable",
  });
}

describe("public database readiness", () => {
  it("only requests an empty count and serves no records or internal details", async () => {
    const response = await GET();
    expect(response.status).toBe(200);
    expect(response.headers.get("Cache-Control")).toContain("no-store");
    expect(await response.json()).toEqual({
      status: "ok", service: "binahub-api", check: "database", database: "ok",
    });
    expect(transport).toHaveBeenCalledTimes(1);
    const [input, options] = transport.mock.calls[0];
    const url = new URL(String(input));
    expect(url.origin + url.pathname).toBe("https://fake.invalid/rest/v1/assessment_jobs");
    expect(Object.fromEntries(url.searchParams)).toEqual({
      select: "assessment_id", assessment_id: "is.null",
    });
    expect(options?.method).toBe("HEAD");
    expect(new Headers(options?.headers).get("prefer")).toBe("count=exact");
  });

  it("skips network requests when the server credential is missing", async () => {
    vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "");
    await expectUnavailable(await GET());
    expect(transport).not.toHaveBeenCalled();
  });

  it("does not treat errors or a generic HTTP 200 as proof of a database connection", async () => {
    transport
      .mockRejectedValueOnce(new Error("internal network details"))
      .mockResolvedValueOnce(new Response(null, { status: 403 }))
      .mockResolvedValueOnce(new Response(null, { status: 503 }))
      .mockResolvedValueOnce(new Response(null, { status: 200 }));
    for (let i = 0; i < 4; i++) await expectUnavailable(await GET());
    expect((await GET()).status).toBe(200);
    expect(transport).toHaveBeenCalledTimes(5);
  });

  it("shares only the in-flight request and recovers after a timeout", async () => {
    const controller = new AbortController();
    const timeout = vi.spyOn(AbortSignal, "timeout").mockReturnValueOnce(controller.signal);
    transport.mockImplementationOnce(async (_, options) => {
      controller.abort();
      options?.signal?.throwIfAborted();
      return success();
    });
    const results = await Promise.all([GET(), GET(), GET()]);
    expect(timeout).toHaveBeenCalledWith(4000);
    for (const result of results) await expectUnavailable(result);
    expect(transport).toHaveBeenCalledTimes(1);
    expect((await GET()).status).toBe(200);
    expect(transport).toHaveBeenCalledTimes(2);
  });
});
