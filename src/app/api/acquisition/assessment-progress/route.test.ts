import { NextRequest } from "next/server";
import { beforeEach, expect, it, vi } from "vitest";
import { POST } from "./route";

const db = vi.hoisted(() => ({ lookup: vi.fn(), upsert: vi.fn() }));
vi.mock("@/lib/rate-limit", () => ({ enforceRateLimit: async () => null }));
vi.mock("@/lib/supabase", () => ({ createServerSupabase: () => ({
  from: (name: string) => name === "outbound_campaign_clicks" ? db.lookup() : { upsert: db.upsert },
}) }));

const journeyId = "8f983cf3-6bd2-4899-99d8-fe3b5e8c04d8";
const progress = { journeyId, stage: "questions", answered: 18 };
const link = { source_id: "source", campaign_id: "campaign", prospect_id: "prospect", is_test: false, destination_path: "/insight" };
const record = (payload: object) => POST(new NextRequest("https://api.example.invalid/api/acquisition/assessment-progress", {
  method: "POST", body: JSON.stringify(payload),
}));

function linkedClick(data: unknown) {
  db.lookup.mockImplementation(() => {
    const query = { select: () => query, eq: () => query, gte: () => query, limit: () => query,
      maybeSingle: async () => ({ data, error: null }) };
    return query;
  });
}

beforeEach(() => {
  db.lookup.mockReset();
  db.upsert.mockReset().mockResolvedValue({ error: null });
  linkedClick({ outbound_campaign_links: link });
});

it("stores only the count and stage under the clicked campaign, with an idempotent key", async () => {
  expect((await record(progress)).status).toBe(204);
  expect((await record(progress)).status).toBe(204);
  const [row, constraint] = db.upsert.mock.calls[0];
  expect(row).toMatchObject({ campaign_id: "campaign", prospect_id: "prospect", metadata: progress });
  expect(constraint).toEqual({ onConflict: "id", ignoreDuplicates: true });
  expect(db.upsert.mock.calls[1][0].id).toBe(row.id);
});

it("ignores unrelated and internal journeys and rejects payloads containing answers", async () => {
  linkedClick(null);
  expect((await record(progress)).status).toBe(204);
  linkedClick({ outbound_campaign_links: { ...link, is_test: true } });
  expect((await record(progress)).status).toBe(204);
  expect((await record({ ...progress, answers: { 1: 4 } })).status).toBe(400);
  expect(db.upsert).not.toHaveBeenCalled();
});
