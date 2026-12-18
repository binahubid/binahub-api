import { describe, expect, it } from "vitest";
import { mergeTeamProgress, teamProgressEventId, teamProgressSchema } from "./outbound-diagnosis-progress";

const journeyId = "8f983cf3-6bd2-4899-99d8-fe3b5e8c04d8";

describe("outbound team diagnosis progress", () => {
  it("rejects contact fields and requires all indicators before the final stages", () => {
    expect(teamProgressSchema.safeParse({ journeyId, stage: "questions", answered: 7, email: "test@example.invalid" }).success).toBe(false);
    expect(teamProgressSchema.safeParse({ journeyId, stage: "contact", answered: 48 }).success).toBe(false);
    expect(teamProgressSchema.safeParse({ journeyId, stage: "contact", answered: 49 }).success).toBe(true);
    expect(teamProgressSchema.safeParse({ journeyId, stage: "submitted", answered: 49 }).success).toBe(false);
  });

  it("uses the same event key on retry and keeps the highest progress across repeated clicks", () => {
    const payload = { journeyId, stage: "questions", answered: 24 } as const;
    expect(teamProgressEventId(payload)).toEqual(teamProgressEventId({ ...payload }));
    expect(teamProgressEventId(payload)).not.toEqual(teamProgressEventId({ ...payload, answered: 25 }));
    const contact = { stage: "contact", answered: 49, at: "2026-12-18T01:01:00Z" } as const;
    expect(mergeTeamProgress(contact, { stage: "clicked", answered: null, at: "2026-12-18T01:05:00Z" })).toEqual({
      ...contact, at: "2026-12-18T01:05:00Z",
    });
    expect(mergeTeamProgress(contact, { stage: "submitted", answered: 49, at: "2026-12-18T01:06:00Z" }).stage).toBe("submitted");
  });
});
