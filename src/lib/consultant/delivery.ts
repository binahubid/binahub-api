import { z } from "zod";
import { SPIN_DEFINITION } from "@/lib/spin/intake";
import { spinArray, spinOptions, spinSanitize, type SpinAnswers } from "@/lib/spin/form";

export const deliveryPreparationSchema = z.object({
  startDate: z.iso.date().nullable(),
  endDate: z.iso.date().nullable(),
  format: z.enum(["online", "offline", "hybrid"]),
  location: z.string().trim().max(300),
  pic: z.string().trim().max(200),
  scope: z.string().trim().max(2000),
  proposalId: z.uuid().nullable(),
  confirmed: z.boolean(),
  steps: z.array(z.object({
    id: z.uuid(),
    title: z.string().trim().min(1).max(120),
    mode: z.enum(["custom", "online", "offline"]),
    date: z.iso.datetime({ offset: true }).nullable(),
    place: z.string().trim().max(350),
    note: z.string().trim().max(1000).default(""),
    done: z.boolean(),
  }).strict()).max(20).refine(steps => new Set(steps.map(step => step.id)).size === steps.length),
}).strict().refine(p => !p.startDate || !p.endDate || p.startDate <= p.endDate)
  .refine(p => !p.confirmed || Boolean(p.startDate && p.endDate && p.location && p.pic && p.scope && p.proposalId));
export type DeliveryPreparation = z.infer<typeof deliveryPreparationSchema>;

export const deliveryOutcomesSchema = z.object({
  goal: z.string().trim().min(2).max(1000),
  goalAgreed: z.boolean(),
  indicators: z.array(z.object({
    text: z.string().trim().min(2).max(500),
    agreed: z.boolean(),
  }).strict()).min(1).max(10).refine(items => new Set(items.map(item => item.text)).size === items.length),
}).strict();

const measures: Record<string, string> = {
  M1: "Penerapan keterampilan dalam pekerjaan, ditinjau dari contoh penerapan yang dicatat peserta.",
  M2: "Perubahan perilaku kerja, ditinjau dari pengamatan atasan atau rekan kerja.",
  M3: "Umpan balik peserta dan pihak terkait tentang perubahan yang mereka lihat.",
  M4: "Perubahan hasil evaluasi belajar atau asesmen sebelum dan sesudah program.",
  M5: "Perubahan indikator kerja yang sudah dipantau oleh klien.",
};

export function draftDeliveryOutcomes(original: SpinAnswers, checklist: SpinAnswers) {
  const answers = spinSanitize(SPIN_DEFINITION, { ...original, ...checklist });
  const benefits = SPIN_DEFINITION.fields.find(field => field.key === "benefits");
  const selected = spinArray(answers, "benefits").filter(code => code !== "unknown");
  const benefitGoals = benefits ? spinOptions(benefits, answers).flatMap(option => {
    if (!selected.includes(option.value)) return [];
    if (option.value === "other") return typeof answers.benefitOther === "string" ? [answers.benefitOther.trim()] : [];
    return [option.label];
  }) : [];
  const goal = (typeof answers.desiredOutcome === "string" && answers.desiredOutcome.trim())
    || benefitGoals.filter(Boolean).join(" ");
  const indicators = spinArray(answers, "successMeasures").flatMap(code => {
    const detail = code === "M5" && typeof answers.measureDetail === "string" ? answers.measureDetail.trim() : "";
    const text = detail ? "Perubahan pada indikator kerja yang dipantau klien (" + detail + ")." : measures[code];
    return text ? [{ text, agreed: false }] : [];
  });
  return { goal, goalAgreed: false, indicators: indicators.length ? indicators : [{ text: "", agreed: false }] };
}
