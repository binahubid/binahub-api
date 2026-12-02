import { NextRequest } from "next/server";
import { beforeEach, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  requireConsultant: vi.fn(), rpc: vi.fn(), row: vi.fn(), equals: vi.fn(),
}));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase", () => ({
  createServerSupabase: () => {
    const query = { select: () => query, eq: (...args: unknown[]) => { mocks.equals(...args); return query; },
      not: () => query, maybeSingle: mocks.row };
    return { from: () => query };
  },
}));
vi.mock("@/lib/consultant/http", async importOriginal => ({
  ...await importOriginal<typeof import("@/lib/consultant/http")>(),
  requireConsultant: mocks.requireConsultant,
  consultantRPC: mocks.rpc,
}));
import { GET, POST } from "./route";

const actor = "f145be99-3a87-46b3-9168-2036f1dfce25";
const ownAssociate = "51725877-a105-47da-8924-ef27e4c2cb7b";
const route = new NextRequest("https://app.example.invalid/api/konsultan/referrals?associate=other&page=2");
const record = {
  id: "5c39ba70-a20b-4f6b-8a4a-96a889144c1c", company: "Restricted",
  stage: "verified", updatedAt: "2026-12-02T09:00:00+00:00", canShareContact: false,
  contact: { name: "Restricted", email: "private@example.invalid" },
  sources: [{ channel: "individual_diagnosis", reference: "private-attempt" }, { channel: "individual_diagnosis" }],
};

beforeEach(() => {
  vi.resetAllMocks();
  mocks.requireConsultant.mockResolvedValue({ id: actor });
  mocks.row.mockResolvedValue({ data: { ams_associate_id: ownAssociate }, error: null });
});

it("takes the associate from the authenticated member and omits private referral fields", async () => {
  mocks.rpc.mockResolvedValue({
    total: 11, totals: { visits: 1, incoming: 0, verified: 1, inProgress: 0, successful: 0, review: 0 },
    records: [record],
  });
  const response = await GET(route);
  const body = await response.json();
  expect(response.status).toBe(200);
  expect(response.headers.get("cache-control")).toBe("private, no-store");
  expect(mocks.equals).toHaveBeenCalledWith("user_id", actor);
  expect(mocks.rpc).toHaveBeenCalledWith("referral_dashboard", expect.objectContaining({
    p_associate: ownAssociate, p_admin: false, p_owner: null, p_limit: 5, p_offset: 10,
  }));
  expect(body.records).toEqual([{
    id: record.id, stage: record.stage, updatedAt: record.updatedAt, name: null, channels: ["individual_diagnosis"],
  }]);
});

it("never loads referrals for a user without a linked active membership", async () => {
  mocks.row.mockResolvedValue({ data: null, error: null });
  expect(await (await GET(route)).json()).toEqual({ success: true, connected: false });
  expect(mocks.rpc).not.toHaveBeenCalled();
});

it("loads the active share code using only the authenticated consultant ID", async () => {
  mocks.rpc.mockResolvedValueOnce({
    total: 0, totals: { visits: 0, incoming: 0, verified: 0, inProgress: 0, successful: 0, review: 0 }, records: [],
  }).mockResolvedValueOnce([{ code: "BH-012345ABCD", email: "never-return@example.invalid" }]);
  const response = await GET(new NextRequest("https://app.example.invalid/api/konsultan/referrals?share=1&associate=other"));
  expect(await response.json()).toMatchObject({ share: { code: "BH-012345ABCD", enabled: true } });
  expect(mocks.rpc).toHaveBeenCalledWith("consultant_send_profile", { p_owner: actor });
});

it("provisions only the caller's code and preserves an existing pause", async () => {
  mocks.row.mockResolvedValue({ data: { ams_associate_id: ownAssociate, email: "own@example.invalid" }, error: null });
  mocks.rpc.mockResolvedValue({ code: "BH-012345ABCD", enabled: false });
  const response = await POST(new NextRequest("https://app.example.invalid/api/konsultan/referrals", {
    method: "POST", body: JSON.stringify({ action: "setup" }), headers: { "content-type": "application/json" },
  }));
  expect(await response.json()).toMatchObject({ share: { code: "BH-012345ABCD", enabled: false } });
  expect(mocks.rpc).toHaveBeenCalledWith("referral_code_settings", {
    p_associate: ownAssociate, p_email: "own@example.invalid", p_action: "load", p_expected_code: null,
  });
});
