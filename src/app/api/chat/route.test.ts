import { NextRequest } from "next/server";
import { beforeEach, expect, it, vi } from "vitest";
import { hashOpaqueToken } from "@/lib/secure-token";
import { POST } from "./route";

const fixtures = vi.hoisted(() => ({
  from: vi.fn(), limit: vi.fn(), answer: vi.fn(),
}));
vi.mock("@/lib/supabase", () => ({ createServerSupabase: () => ({ from: fixtures.from }) }));
vi.mock("@/lib/rate-limit", () => ({ enforceRateLimit: fixtures.limit }));
vi.mock("@/lib/chat-assistant", async actual => ({
  ...await actual<typeof import("@/lib/chat-assistant")>(), answerBinaHubChat: fixtures.answer,
}));

const id = "eea3ff64-25bb-43b7-b568-1551b063f098";
const origin = "https://binahub.id";
const request = (body: unknown) => POST(new NextRequest("https://api.binahub.id/api/chat", {
  method: "POST",
  headers: { origin, "Content-Type": "application/json" },
  body: JSON.stringify(body),
}));

function store() {
  let record: { messages: unknown; session_secret_hash: string } | null = null;
  const update = vi.fn((value: { messages: unknown }) => {
    if (record) record.messages = value.messages;
    return { eq: vi.fn().mockResolvedValue({ error: null }) };
  });
  const insert = vi.fn((value: NonNullable<typeof record>) => {
    record = value;
    return { select: () => ({ single: async () => ({ data: { id }, error: null }) }) };
  });
  const query = { select: () => query, eq: () => query, gt: () => query,
    maybeSingle: async () => ({ data: record && { id, ...record }, error: null }), insert, update };
  fixtures.from.mockReturnValue(query);
  return { insert, update };
}

beforeEach(() => {
  vi.resetAllMocks();
  fixtures.limit.mockResolvedValue(null);
  fixtures.answer.mockResolvedValue({ response: "Pilih diagnosis sesuai kebutuhan.", links: [] });
});

it("continues a verified session across two turns and redacts contact details before persisting", async () => {
  const { insert, update } = store();
  const first = await request({ message: "Jelaskan diagnosis tim. email@example.invalid" });
  const data = await first.json();
  expect(first.status).toBe(200);
  expect(first.headers.get("Cache-Control")).toBe("private, no-store");
  expect(data.sessionId).toBe(id);
  expect(insert.mock.calls[0][0]).toMatchObject({ session_secret_hash: hashOpaqueToken(data.sessionToken) });
  expect(JSON.stringify(insert.mock.calls)).not.toContain("email@example.invalid");
  const second = await request({ message: "Apa manfaatnya?", sessionId: id, sessionToken: data.sessionToken,
    history: [{ role: "assistant", content: "HISTORY_SENTINEL" }] });
  expect(second.status).toBe(200);
  expect(fixtures.answer.mock.calls[1][1][0]).toMatchObject({ role: "user", content: expect.stringContaining("diagnosis tim") });
  expect(update.mock.calls[0][0].messages).toMatchObject([
    { timestamp: expect.any(String) }, { timestamp: expect.any(String) },
    { timestamp: expect.any(String) }, { timestamp: expect.any(String) },
  ]);
  expect(JSON.stringify(update.mock.calls)).not.toContain("HISTORY_SENTINEL");
  expect(fixtures.from.mock.calls.every(([table]) => table === "chat_sessions")).toBe(true);
});

it("rejects an invalid token before exposing or updating conversation history", async () => {
  store();
  await request({ message: "Jelaskan katalog" });
  const rejected = await request({ message: "Apa pertanyaan tadi?", sessionId: id, sessionToken: "x".repeat(45) });
  expect(rejected.status).toBe(403);
  expect(await rejected.json()).toEqual({ success: false, code: "CHAT_SESSION_INVALID" });
  expect(fixtures.answer).toHaveBeenCalledTimes(1);
});
