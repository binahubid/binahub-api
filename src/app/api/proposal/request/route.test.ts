import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const mocks = vi.hoisted(() => ({ db: vi.fn(), request: vi.fn(), generate: vi.fn(), rate: vi.fn() }));
vi.mock("@/lib/supabase", () => ({ createServerSupabase: mocks.db }));
vi.mock("@/lib/rate-limit", () => ({ enforceRateLimit: mocks.rate }));
vi.mock("@/lib/standard-proposal-request", () => ({ requestStandardProposal: mocks.request }));
vi.mock("@/lib/automatic-preliminary", () => ({ createAndSendAutomaticPreliminary: mocks.generate }));
import { GET, POST } from "./route";

const url = "https://api.example.com/api/proposal/request?assessmentId=12345678-1234-4234-8234-123456789012&token=old-token";
beforeEach(() => {
  vi.clearAllMocks();
  mocks.rate.mockResolvedValue(null);
});

describe("retired public team diagnosis proposal request", () => {
  it("opens the consultation page without a request form or diagnostic data access", async () => {
    const reply = await GET(new NextRequest(url));
    const html = await reply.text();
    expect(reply.status).toBe(200);
    expect(reply.headers.get("Cache-Control")).toContain("no-store");
    expect(reply.headers.get("Referrer-Policy")).toBe("no-referrer");
    expect(html).toContain("https://cal.com/binahub/konsultasi-hasil");
    expect(html).not.toMatch(/<form|old-token|Kirim permintaan proposal/);
    expect(mocks.db).not.toHaveBeenCalled();
    expect(mocks.request).not.toHaveBeenCalled();
    expect(mocks.generate).not.toHaveBeenCalled();
  });

  it("drops the old token and cannot submit or resume a proposal", async () => {
    const reply = await POST(new NextRequest(url, { method: "POST" }));
    expect(reply.status).toBe(303);
    expect(reply.headers.get("Location")).toBe("https://api.example.com/api/proposal/request");
    expect(mocks.db).not.toHaveBeenCalled();
    expect(mocks.request).not.toHaveBeenCalled();
    expect(mocks.generate).not.toHaveBeenCalled();
  });
});
