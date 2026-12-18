import { describe, expect, it } from "vitest";
import { outboundMetricsPeriod, summarizeOutboundEmail, type OutboundMetricDelivery } from "./outbound-email-metrics";

describe("outbound email analytics", () => {
  it("uses midnight in Jakarta to define the requested period", () => {
    expect(outboundMetricsPeriod(new Date("2026-12-17T18:00:00Z"), 2)).toEqual({
      since: "2026-12-16T17:00:00.000Z",
      asOf: "2026-12-17T18:00:00.000Z",
      dates: ["2026-12-17", "2026-12-18"],
    });
  });

  it("counts a click from either source once, groups sent messages on their send date, and keeps queue status separate", () => {
    const base = {
      id: "a", campaign_id: "apollo", provider_email_id: "resend-a", link_id: "link-a", status: "sent",
      created_at: "2026-12-17T16:40:00Z", updated_at: "2026-12-17T17:10:00Z",
    } satisfies OutboundMetricDelivery;
    const report = summarizeOutboundEmail(["2026-12-17", "2026-12-18"], [
      base,
      { ...base, id: "b", campaign_id: "sellbird", provider_email_id: "resend-b", link_id: "link-b" },
      { ...base, id: "c", status: "queued" },
      { ...base, id: "d", status: "blocked", created_at: "2026-12-16T16:00:00Z" },
    ], new Map([
      ["resend-a", new Set(["email.delivered", "email.opened", "email.clicked"])],
      ["resend-b", new Set(["email.bounced"])],
    ]), new Set(["link-a", "link-b"]));

    expect(report.totals).toMatchObject({ accepted: 2, delivered: 1, opened: 1, clicked: 2, resendClicked: 1, websiteClicked: 2, bounced: 1, pending: 1, blocked: 0 });
    expect(report.daily).toEqual([
      { day: "2026-12-17", accepted: 0, delivered: 0, opened: 0, clicked: 0 },
      { day: "2026-12-18", accepted: 2, delivered: 1, opened: 1, clicked: 2 },
    ]);
    expect(report.campaigns).toEqual([
      expect.objectContaining({ campaignId: "apollo", clicked: 1, pending: 1 }),
      expect.objectContaining({ campaignId: "sellbird", clicked: 1, bounced: 1 }),
    ]);
  });
});
