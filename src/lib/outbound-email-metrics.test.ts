import { describe, expect, it } from "vitest";
import { outboundMetricsPeriod, summarizeOutboundEmail, type OutboundMetricDelivery } from "./outbound-email-metrics";

describe("outbound email analytics", () => {
  it("uses midnight in Jakarta to define the requested period", () => {
    expect(outboundMetricsPeriod(new Date("2026-12-17T18:00:00Z"), 2)).toEqual({
      since: "2026-12-16T17:00:00.000Z",
      until: "2026-12-18T17:00:00.000Z",
      asOf: "2026-12-17T18:00:00.000Z",
      dates: ["2026-12-17", "2026-12-18"],
    });
  });

  it("counts a click from either source once, groups sent messages on their send date, and keeps queue status separate", () => {
    const base = {
      campaignId: "apollo", campaignName: "Apollo Manual", sender: "binahub", step: 0,
      providerEmailId: "resend-a", linkId: "link-a", status: "sent", occurredAt: "2026-12-17T17:10:00Z",
    } satisfies OutboundMetricDelivery;
    const report = summarizeOutboundEmail(["2026-12-17", "2026-12-18"], [
      base,
      { ...base, campaignId: "sellbird", campaignName: "SellBird", providerEmailId: "resend-b", linkId: "link-b" },
      { ...base, status: "queued" },
      { ...base, status: "blocked", occurredAt: "2026-12-16T16:00:00Z" },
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

  it("groups a consultant campaign by step and counts its Resend events", () => {
    const base = {
      campaignId: "demo", campaignName: "Kampanye Konsultan", sender: "consultant", step: 0,
      providerEmailId: "resend-first", linkId: null, status: "sent", occurredAt: "2026-12-18T02:00:00Z",
    } satisfies OutboundMetricDelivery;
    const report = summarizeOutboundEmail(["2026-12-18"], [
      base,
      { ...base, step: 1, providerEmailId: "resend-followup" },
      { ...base, step: 1, status: "failed", providerEmailId: null },
    ], new Map([
      ["resend-first", new Set(["email.delivered", "email.opened", "email.clicked"])],
      ["resend-followup", new Set(["email.delivered"])],
    ]), new Set());

    expect(report.totals).toMatchObject({ accepted: 2, delivered: 2, opened: 1, clicked: 1, failed: 1 });
    expect(report.campaigns).toEqual([
      expect.objectContaining({ campaignId: "demo", sender: "consultant", step: 0, opened: 1, clicked: 1 }),
      expect.objectContaining({ campaignId: "demo", sender: "consultant", step: 1, opened: 0, clicked: 0, failed: 1 }),
    ]);
  });
});
