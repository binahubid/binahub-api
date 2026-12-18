import { describe, expect, it } from "vitest";
import { classifyInboundAttribution, compactInboundAttribution } from "./inbound-journey";

describe("inbound journey attribution", () => {
  it("does not invent a source for direct traffic", () => {
    expect(classifyInboundAttribution({})).toBe("direct");
  });

  it("distinguishes paid social from organic social", () => {
    expect(classifyInboundAttribution({ utmSource: "instagram", utmMedium: "paid_social" })).toBe("paid_social");
    expect(classifyInboundAttribution({ referrer: "https://www.linkedin.com/feed" })).toBe("social");
  });

  it("uses click IDs as paid evidence", () => {
    expect(classifyInboundAttribution({ utmSource: "google", gclid: "abc" })).toBe("paid_search");
  });

  it("normalizes AI links while preserving deliberate campaign tags and dropping referrer paths", () => {
    expect(compactInboundAttribution({ referrer: "https://chat.openai.com/c/private?secret=private" })).toEqual({
      referrer: "https://chat.openai.com", utmSource: "chatgpt.com", utmMedium: "ai_referral",
    });
    expect(compactInboundAttribution({ utmSource: "newsletter", utmMedium: "email", referrer: "https://chatgpt.com/" }).utmSource).toBe("newsletter");
    expect(compactInboundAttribution({ referrer: "https://app.binahub.id/insight" })).toEqual({});
    expect(classifyInboundAttribution({ fbclid: "click-id", utmSource: "facebook" })).toBe("social");
  });

  it("removes empty values before storing attribution", () => {
    expect(compactInboundAttribution({ utmSource: "  google  ", referrer: "" })).toEqual({ utmSource: "google" });
  });
});
