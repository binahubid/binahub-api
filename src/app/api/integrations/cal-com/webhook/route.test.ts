import { createHmac } from "node:crypto";
import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const db = vi.hoisted(() => ({ from: vi.fn(), rpc: vi.fn() }));
vi.mock("@/lib/supabase", () => ({ createServerSupabase: () => db }));

import { POST } from "./route";

const secret = "synthetic-calendar-signature-secret";
const start = "2026-12-15T03:00:00.000Z";
const lead = { id: "linked-lead", opportunity_stage: "consultation" };
const slug = "konsultasi-hasil";

function createRequest(body: object) {
  const raw = JSON.stringify(body);
  return new NextRequest("http://localhost/api/integrations/cal-com/webhook", {
    method: "POST", body: raw,
    headers: { "x-cal-signature-256": createHmac("sha256", secret).update(raw).digest("hex") },
  });
}

function mockCalendar(previous: object | null) {
  const response = { data: null, error: null };
  const bookingUpsert = vi.fn().mockResolvedValue(response);
  const activityInsert = vi.fn().mockResolvedValue(response);
  const leadInsert = vi.fn();
  const lookupLead = vi.fn((field: string, value: string) => ({
    maybeSingle: async () => ({ data: { ...lead, field, value }, error: null }),
  }));
  const selectBooking = { eq: vi.fn(), maybeSingle: vi.fn().mockResolvedValue({ data: previous, error: null }) };
  selectBooking.eq.mockReturnValue(selectBooking);
  db.from.mockImplementation((table: string) => {
    if (table === "calendar_webhook_events") return {
      upsert: () => ({ select: () => ({ maybeSingle: async () => ({ data: { id: "audit-row" }, error: null }) }) }),
      update: () => ({ eq: async () => response }),
    };
    if (table === "calendar_bookings") return { select: () => selectBooking, upsert: bookingUpsert };
    if (table === "leads") return {
      select: () => ({ eq: lookupLead }), update: () => ({ eq: async () => response }), insert: leadInsert,
    };
    if (table === "opportunity_activities") return { insert: activityInsert };
    if (table === "assessments" || table === "inquiries") return { update: () => ({ eq: async () => response }) };
    throw new Error("Unexpected table " + table);
  });
  db.rpc.mockResolvedValue({ data: { stage: "consultation" }, error: null });
  return { bookingUpsert, activityInsert, lookupLead, leadInsert };
}

beforeEach(() => { vi.stubEnv("CALCOM_WEBHOOK_SECRET", secret); });
afterEach(() => { vi.unstubAllEnvs(); vi.resetAllMocks(); });

describe("Consultation results booking integration", () => {
  it("links a new booking to the existing client by the normalized booking email", async () => {
    const fixture = mockCalendar(null);
    const response = await POST(createRequest({
      triggerEvent: "BOOKING_CREATED",
      payload: { uid: "cal-example", type: slug, startTime: start, attendees: [{ name: "Klien", email: "Client@example.invalid" }] },
    }));

    expect(response.status).toBe(200);
    expect(fixture.lookupLead).toHaveBeenCalledWith("email", "client@example.invalid");
    expect(fixture.leadInsert).not.toHaveBeenCalled();
    expect(fixture.bookingUpsert).toHaveBeenCalledWith(
      expect.objectContaining({ lead_id: lead.id, event_type_slug: slug, start_time: start, status: "confirmed" }),
      { onConflict: "provider,provider_uid" },
    );
  });

  it.each(["MEETING_ENDED", "BOOKING_CANCELLED"])("keeps the linked client and agenda details for sparse %s events", async triggerEvent => {
    const fixture = mockCalendar({
      lead_id: lead.id, event_type_slug: slug, start_time: start, provider_series_uid: "cal-series",
      attendee_email: "client@example.invalid", provider_payload: { metadata: { source: "result" } },
    });
    const response = await POST(createRequest({ triggerEvent, bookingUid: "cal-example" }));

    expect(response.status).toBe(200);
    expect(fixture.lookupLead).toHaveBeenCalledWith("id", lead.id);
    expect(fixture.bookingUpsert).toHaveBeenCalledWith(expect.objectContaining({
      lead_id: lead.id, event_type_slug: slug, start_time: start, provider_series_uid: "cal-series",
    }), { onConflict: "provider,provider_uid" });
    expect(fixture.activityInsert).toHaveBeenCalledWith(expect.objectContaining({ lead_id: lead.id }));
  });
});
