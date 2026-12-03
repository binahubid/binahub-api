import { expect, it } from "vitest";
import { draftDeliveryOutcomes } from "./delivery";

it("prefers updated checklist goals and uses measures from the intake", () => {
  const result = draftDeliveryOutcomes(
    { outcomeHelp: "own", desiredOutcome: "Tujuan awal", successMeasures: ["M5", "M2"], measureDetail: "Waktu penyelesaian keluhan" },
    { desiredOutcome: "Percepat penyelesaian keluhan" },
  );
  expect(result).toEqual({
    goal: "Percepat penyelesaian keluhan",
    goalAgreed: false,
    indicators: [
      { text: expect.stringContaining("Waktu penyelesaian keluhan"), agreed: false },
      { text: expect.stringContaining("pengamatan atasan"), agreed: false },
    ],
  });
});

it("uses selected benefits as a tentative goal when SPIN leaves the target open", () => {
  expect(draftDeliveryOutcomes({
    outcomeHelp: "help", implications: ["I5"], benefits: ["I5"], successMeasures: ["M6"],
  }, {})).toEqual({
    goal: "Kolaborasi dan kepercayaan membaik; karyawan lebih terlibat.",
    goalAgreed: false,
    indicators: [{ text: "", agreed: false }],
  });
});
