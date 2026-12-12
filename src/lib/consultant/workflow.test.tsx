import { mkdirSync, writeFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { spinOptions, spinVisible, type SpinAnswers } from "@/lib/spin/form";
import { SPIN_DEFINITION } from "@/lib/spin/intake";
import { SPIN_CATALOG } from "@/lib/spin/catalog";
import type { ConsultantDetail } from "./schemas";

const db = vi.hoisted(() => ({ rpc: vi.fn(), row: vi.fn(), send: vi.fn(), eq: vi.fn(), ai: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/ai-provider", () => ({ callRoutedAI: db.ai }));
vi.mock("@/lib/consultant/membership", () => ({
  assertActiveConsultantMembership: vi.fn().mockResolvedValue(undefined),
  ConsultantMembershipError: class extends Error {},
}));
vi.mock("@/lib/supabase", () => ({
  createServerSupabase: () => ({
    rpc: db.rpc,
    from: (table: string) => ({
      select: () => {
        const chain = {
          eq: (field: string, value: unknown) => { db.eq(table, field, value); return chain; },
          not: () => chain,
          order: () => chain,
          limit: () => chain,
          single: () => db.row(table),
          maybeSingle: () => Object.assign(Promise.resolve(db.row(table)), {
            overrideTypes: () => Promise.resolve(db.row(table)),
          }),
        };
        return chain;
      },
    }),
  }),
}));
vi.mock("@/lib/email-service", () => ({
  sendOutreachEmail: db.send,
  OutreachSuppressedError: class extends Error {},
}));

import { buildConsultantProposal } from "./proposal";
import { proposalMeasurementDefaults } from "./proposal-content";
import { consultantProposalCode, consultantProposalFilename, consultantProposalPDF } from "./pdf";
import { proposalDesign } from "../proposal-template";
import { readConsultantRecommendation, recommendationCard, suggestConsultantPrograms } from "./recommendation";
import { requiresDiscountApproval, requiresProposalPriceRefresh } from "./pricing";
import { defaultDocumentWording, documentDraftInput, documentWording } from "./document-template";
import { documentOverview, type ConsultantDocument } from "./documents";
import { renderConsultantDocument } from "./document-pdf";
import { getConsultantEmailIdentity, processConsultantMessage, queueConsultantMessage } from "./messages";
import { OutreachSuppressedError } from "@/lib/email-service";
import { readConsultation } from "./service";

const userId = "00000000-0000-4000-8000-000000000001";
const lead = "00000000-0000-4000-8000-000000000002";
const message = "00000000-0000-4000-8000-000000000003";
const proposal = "00000000-0000-4000-8000-000000000004";
const person = {
  name: "Rina Contoh",
  company: "PT Contoh Transformasi",
  email: "rina@example.invalid",
};
const member = {
  user_id: userId,
  active: true,
  email: "konsultan@example.invalid",
  display_name: "Alicia Konsultan",
};
const date = "2026-11-11T07:00:00.000Z";
const daily = SPIN_CATALOG.modules.find((m) => m.dailyRateIdr !== null)!;
const nondaily = SPIN_CATALOG.modules.find(
  (m) => m.dailyRateIdr === null && m.pricingModel !== "Paket Standar" && m.code !== "SS-27",
)!;

function sample(overrides: SpinAnswers = {}) {
  const answers: SpinAnswers = {};
  for (const f of SPIN_DEFINITION.fields) {
    if (!spinVisible(f, answers)) continue;
    if (overrides[f.key] !== undefined) {
      answers[f.key] = overrides[f.key];
      continue;
    }
    if (!f.required) continue;
    if (f.type === "text")
      answers[f.key] =
        "Tim perlu menyepakati cara kerja lintas fungsi dan mengurangi pekerjaan yang berulang.";
    else if (f.type === "number") answers[f.key] = 20;
    else {
      const option = spinOptions(f, answers)[0];
      answers[f.key] = f.type === "multi" ? [option.value] : option.value;
    }
  }
  const detail: ConsultantDetail = {
    record: {
      ...person,
      id: lead,
      phone: "",
      stage: "consultation",
      nextAction: null,
      nextActionDueAt: null,
      assigneeId: userId,
      assigneeName: member.display_name,
      version: 2,
      assignmentRevision: 1,
      canEdit: true,
      checklistStatus: "completed",
      handoff: null,
      updatedAt: date,
    },
    workspace: {
      lead_id: lead,
      assignee_id: userId,
      assignment_revision: 1,
      version: 2,
      checklist_revision: 1,
      source_id: null,
      original_answers: {},
      answers,
      notes: "Catatan internal",
      checklist_status: "completed",
      updated_at: date,
    },
    proposals: [],
  };
  const input = {
    version: 2,
    programCodes: [daily.code],
    days: 2,
    participants: 20,
    venue: "outdoor",
    location: "Jakarta",
    scopeNote: "Sesi praktik dan refleksi tim.",
  };
  return { detail, input };
}

beforeEach(() => {
  vi.resetAllMocks();
  for (const [key, value] of Object.entries({
    OUTBOUND_EMAIL_FORCE_DISABLED: "false",
    RESEND_API_KEY: "re_synthetic_test",
    EMAIL_FROM: "email@example.invalid",
    UNSUBSCRIBE_SECRET: "synthetic-secret-".repeat(3),
    NEXT_PUBLIC_BINAHUB_API_URL: "https://api.example.invalid",
  }))
    vi.stubEnv(key, value);
});
afterEach(() => vi.unstubAllEnvs());

describe("Consultant proposal and email workflow", () => {
  it("prefills duration and headcount from the latest checklist answers", async () => {
    const { detail } = sample();
    detail.workspace!.original_answers = { countStatus: "known", participantCount: 30, duration: "one" };
    detail.workspace!.answers = { approaches: ["A1"], participantCount: 32, duration: "two" };
    db.rpc.mockResolvedValue({ data: detail, error: null });
    const current = await readConsultation(userId, lead);
    expect(current.proposalDefaults).toMatchObject({ participants: 32, days: 2 });

    detail.workspace!.answers.countStatus = "unknown";
    detail.workspace!.answers.duration = "unknown";
    const unknown = await readConsultation(userId, lead);
    expect(unknown.proposalDefaults.participants).toBeUndefined();
    expect(unknown.proposalDefaults.days).toBeUndefined();
  });

  it("prefills measurement fields from client answers and preserves consultant edits in the stored snapshot", async () => {
    const baseline = "40% sesi coaching memiliki tindak lanjut tertulis.";
    const successTarget = "80% sesi coaching memiliki tindak lanjut tertulis dalam 60 hari.";
    const { detail, input } = sample({ example: baseline, outcomeHelp: "own", desiredOutcome: successTarget });
    const workspace = detail.workspace!;
    workspace.original_answers = workspace.answers;
    workspace.answers = {};
    db.rpc.mockResolvedValue({ data: detail, error: null });
    const current = await readConsultation(userId, lead);
    expect(current.proposalDefaults).toMatchObject({ baseline, successTarget });
    const initial = buildConsultantProposal(detail, input, member.display_name);
    expect(initial.snapshot).toMatchObject({ baseline, successTarget });

    const updated = buildConsultantProposal(detail, {
      ...input, baseline: "  Data awal dikumpulkan dari dua tim.  ", successTarget: "",
    }, member.display_name);
    expect(updated.snapshot).toMatchObject({ baseline: "Data awal dikumpulkan dari dua tim.", successTarget: "" });
    expect(updated.hash).not.toBe(initial.hash);
  });

  it("uses concrete selections when narrative answers are absent and leaves unknowns empty", () => {
    expect(proposalMeasurementDefaults({
      problemCluster: "C2", symptoms: ["S2"], implications: ["I2"], outcomeHelp: "help", benefits: ["I2"],
    })).toEqual({
      baseline: "Koordinasi antar bagian tersendat.",
      successTarget: "Pelaksanaan kerja lebih lancar dan efisien.",
    });
    expect(proposalMeasurementDefaults({
      problemCluster: "C0", symptoms: ["unknown"], outcomeHelp: "help", benefits: ["unknown"],
    })).toEqual({ baseline: "", successTarget: "" });
  });

  it("applies the per-participant surcharge and keeps indoor and outdoor prices equal", () => {
    const { detail, input } = sample();
    const outdoor = buildConsultantProposal(detail, input, member.display_name);
    expect(outdoor.snapshot.total).toBe(daily.dailyRateIdr! * 2);
    expect(outdoor.snapshot.total).toBe(
      buildConsultantProposal(
        detail,
        { ...input, venue: "indoor" },
        member.display_name,
      ).snapshot.total,
    );
    expect(
      buildConsultantProposal(
        detail,
        { ...input, participants: 31 },
        member.display_name,
      ).snapshot.total,
    ).toBe((daily.dailyRateIdr! + 1_000_000) * 2);
    expect(
      buildConsultantProposal(detail, input, member.display_name).hash,
    ).toBe(outdoor.hash);
    expect(JSON.stringify(outdoor.snapshot)).not.toContain("Catatan internal");
    expect(() =>
      buildConsultantProposal(
        { ...detail, record: { ...detail.record, canEdit: false } },
        input,
        member.display_name,
      ),
    ).toThrow("CONSULTANT_NOT_ASSIGNED");
  });

  it.each([
    [30, 1, 25_000_000],
    [31, 1, 25_700_000],
    [32, 1, 26_400_000],
    [32, 2, 52_800_000],
    [40, 1, 32_000_000],
    [40, 2, 64_000_000],
    [41, 1, 32_700_000],
    [50, 1, 39_000_000],
    [50, 2, 78_000_000],
    [80, 1, 60_000_000],
    [81, 1, 60_700_000],
    [150, 1, 109_000_000],
    [151, 1, 109_700_000],
    [170, 2, 246_000_000],
    [10, 0.5, 25_000_000],
  ])("prices Team Building for %i people and %f days as Rp%i", (participants, days, total) => {
    const { detail, input } = sample();
    const { snapshot } = buildConsultantProposal(detail, { ...input, participants, days, programCodes: ["SS-11"] }, member.display_name);
    expect(snapshot.total).toBe(total);
    expect(snapshot.programs[0].priceBasis).not.toMatch(/Essential|Signature|Enterprise/);
  });

  it("blocks incomplete drafts and includes a manual program price once after it is entered", () => {
    const { detail, input } = sample();
    const mixed = { ...input, days: 2, participants: 50, programCodes: ["SS-11", "SS-32"] };
    expect(() => buildConsultantProposal(detail, mixed, member.display_name)).toThrow("CONSULTANT_PROPOSAL_PRICE_REQUIRED");
    const { snapshot } = buildConsultantProposal(detail, {
      ...mixed, manualPrices: [{ code: "SS-32", amountIdr: 35_000_000 }],
    }, member.display_name);
    expect(snapshot).toMatchObject({ total: 113_000_000, documentKind: "formal" });
    expect(snapshot.programs[1]).toMatchObject({ code: "SS-32", total: 35_000_000, pricingSource: "manual" });
    expect(requiresProposalPriceRefresh(snapshot)).toBe(false);
    expect(() => buildConsultantProposal(detail, {
      ...mixed, manualPrices: [{ code: "SS-11", amountIdr: 35_000_000 }],
    }, member.display_name)).toThrow("CONSULTANT_MANUAL_PRICE_UNEXPECTED");
    expect(() => buildConsultantProposal(detail, {
      ...mixed, manualPrices: [{ code: "SS-32", amountIdr: 0 }],
    }, member.display_name)).toThrow();
  });

  it("flags a draft when its stored Team Building estimate differs from the approved rule", () => {
    const { detail, input } = sample();
    const { snapshot } = buildConsultantProposal(detail, {
      ...input, participants: 32, days: 1, programCodes: ["SS-11"],
    }, member.display_name);
    expect(snapshot.programs[0].priceBasis).toContain("2 peserta × Rp700.000");
    expect(snapshot.programs[0].capacity).toContain("hingga 30 peserta");
    expect(requiresProposalPriceRefresh(snapshot)).toBe(false);
    expect(requiresProposalPriceRefresh({
      ...snapshot, programs: [{ code: "SS-11", total: 50000000 }], total: 50000000,
    })).toBe(true);
    expect(requiresProposalPriceRefresh({
      ...snapshot, documentKind: undefined, programs: [{ code: "SS-11", total: null }], total: null,
    })).toBe(true);
  });

  it("keeps the catalog as the discount base and tests the exact 20% boundary", () => {
    const { detail, input } = sample();
    const draft = (amountIdr: number) => buildConsultantProposal(detail, {
      ...input, participants: 30, days: 1, programCodes: ["SS-11"],
      offerPrices: [{ code: "SS-11", amountIdr }],
      additionalComponents: [{ name: "Ruang", amountIdr: 1_000_000 }],
    }, member.display_name).snapshot;
    expect(draft(20_000_000)).toMatchObject({ total: 21_000_000, programs: [{ baseTotalIdr: 25_000_000, total: 20_000_000 }] });
    expect(requiresDiscountApproval(draft(20_000_000))).toBe(false);
    expect(requiresDiscountApproval(draft(19_999_999))).toBe(true);
    expect(requiresProposalPriceRefresh(draft(19_999_999))).toBe(false);
    expect(() => draft(25_000_001)).toThrow("CONSULTANT_OFFER_PRICE_INVALID");
  });

  it("reuses a sent recommendation from the same lead without redelivering it", async () => {
    const { detail } = sample();
    const id = "00000000-0000-4000-8000-000000000009";
    detail.workspace!.source_id = id;
    const bytes = Buffer.from("%PDF-1.7 initial").toString("base64");
    const originalAnswers = { ...detail.workspace!.answers };
    db.row.mockImplementation(async (table) => ({
      error: null,
      data: table === "spin_submissions" ? {
        id, submitted_at: date, status: "ready", question_version: SPIN_DEFINITION.version, answers: originalAnswers,
        report: {
          version: "spin-report-v3-v1", reference: id, issuedAt: date, company: person.company,
          catalogVersion: "7.0-SS32", dictionaryVersion: "5.1-pilot",
          summary: { situation: "", problem: "", impact: "", outcome: "" }, snapshot: [], investments: [],
          confirmations: [], nextStep: "", bookingUrl: null, taxNote: "", disclaimer: "",
          solutions: [{ code: "SS-11", name: "Team Building", components: [], outputs: [], evidence: [{ need: "Kolaborasi tim", objective: "Mengoordinasikan kontribusi tim" }] }],
        },
      } : { status: "sent", sent_at: date, pdf_base64: bytes },
    }));
    const initial = await readConsultantRecommendation(detail, true);
    expect(initial?.pdf).toBe(bytes);
    expect(recommendationCard(detail, initial!)).toMatchObject({
      sentAt: date, delivery: "sent", programs: [{ code: "SS-11", name: "Team Building" }],
    });
    expect(db.eq).toHaveBeenCalledWith("spin_submissions", "lead_id", lead);
    expect(db.eq).toHaveBeenCalledWith("spin_submissions", "contact->>email", person.email);
    expect(db.eq).toHaveBeenCalledWith("spin_submissions", "id", id);
    expect(db.eq).toHaveBeenCalledWith("spin_mail_jobs", "submission_id", id);
    detail.workspace!.answers.participantCount = 50;
    detail.workspace!.answers.duration = "two";
    db.row.mockClear();
    expect(await suggestConsultantPrograms(detail, 2)).toMatchObject({
      source: "initial", status: "suggested", programs: [{ code: "SS-11" }],
    });
    expect(db.row).not.toHaveBeenCalledWith("spin_mail_jobs");
    expect(db.ai).not.toHaveBeenCalled();
    await expect(suggestConsultantPrograms({ ...detail, record: { ...detail.record, canEdit: false } }, 2))
      .rejects.toThrow("CONSULTANT_NOT_ASSIGNED");
    expect(db.send).not.toHaveBeenCalled();
  });

  it("offers a catalog option to review when matching and the initial source are unavailable", async () => {
    const { detail } = sample({
      problemCluster: "C2", symptoms: ["S3"], venue: "indoor",
      desiredOutcome: "Anggota tim berani menyampaikan perbedaan dan membahasnya secara terbuka.",
    });
    db.row.mockResolvedValue({ data: null, error: { code: "unavailable" } });
    db.ai.mockRejectedValue(new Error("Provider unavailable"));
    await expect(suggestConsultantPrograms(detail, 2)).resolves.toMatchObject({
      source: "catalog", status: "review", programs: [{ code: "SS-12", reason: expect.stringContaining("kepercayaan") }],
    });
    expect(db.ai).toHaveBeenCalledOnce();
    expect(db.row).not.toHaveBeenCalledWith("spin_mail_jobs");
    expect(db.send).not.toHaveBeenCalled();
  });

  it("keeps a verified empty result when the AI finds no suitable program", async () => {
    const { detail } = sample();
    db.row.mockResolvedValue({ data: null, error: null });
    db.ai.mockResolvedValue({ content: '{"matches":[]}' });
    await expect(suggestConsultantPrograms(detail, 2)).resolves.toEqual({
      source: "checklist", status: "none", programs: [],
    });
    expect(db.ai).toHaveBeenCalledOnce();
  });

  it("does not guess a catalog option when the checklist has no specific symptom", async () => {
    const { detail } = sample();
    detail.workspace!.answers.symptoms = ["unknown"];
    db.row.mockResolvedValue({ data: null, error: null });
    db.ai.mockRejectedValue(new Error("Provider unavailable"));
    await expect(suggestConsultantPrograms(detail, 2)).resolves.toEqual({
      source: "checklist", status: "unavailable", programs: [],
    });
  });

  it("includes confirmed additional costs in the proposal total", () => {
    const { detail, input } = sample();
    const { snapshot } = buildConsultantProposal(detail, {
      ...input,
      programCodes: [daily.code],
      additionalComponents: [{ name: "Sewa ruang pelatihan", amountIdr: 3_500_000 }],
    }, member.display_name);
    expect(snapshot).toMatchObject({ total: 53_500_000, pricedSubtotal: 53_500_000 });
  });

  it.each([3, 4] as const)("blocks unpriced add-ons and renders mixed prices with delivery layout %s", async design => {
    const { detail, input } = sample();
    expect(() => buildConsultantProposal(detail, {
      ...input, additionalComponents: [{ name: "Akomodasi fasilitator", amountIdr: null }],
    }, member.display_name)).toThrow("CONSULTANT_PROPOSAL_PRICE_REQUIRED");
    const { snapshot } = buildConsultantProposal(
      detail,
      { ...input, programCodes: [daily.code, nondaily.code], manualPrices: [
        { code: nondaily.code, amountIdr: 42_000_000 },
      ], additionalComponents: [
        { name: "Sewa ruang pelatihan", amountIdr: 3500000 },
        { name: "Akomodasi fasilitator", amountIdr: 1_500_000 },
      ] },
      member.display_name,
    );
    expect(snapshot).toMatchObject({ total: 97_000_000, pricedSubtotal: 97_000_000 });
    expect(snapshot.additionalComponents).toEqual([
      { name: "Sewa ruang pelatihan", amountIdr: 3500000 },
      { name: "Akomodasi fasilitator", amountIdr: 1_500_000 },
    ]);
    const proposalId = Array.from({ length: 20 }, (_, i) => "c2a49fb8-5f55-45a8-b8c7-826f99f9ae" + String(i).padStart(2, "0"))
      .find(key => proposalDesign("delivery", key) === design)!;
    const code = consultantProposalCode(snapshot.issuedAt, proposalId);
    expect(code).toMatch(/^BH\/\d{6}\/[A-F0-9]{10}$/);
    expect(consultantProposalFilename(snapshot.issuedAt, proposalId)).toContain(code.replaceAll("/", "-"));
    expect(consultantProposalCode(snapshot.issuedAt, "81cb7fa4-34b0-4483-b7cd-e86907e59d4a")).not.toBe(code);
    const bytes = await consultantProposalPDF(snapshot, proposalId);
    expect(bytes.subarray(0, 5).toString()).toBe("%PDF-");
    expect(bytes.length).toBeGreaterThan(10000);
    const records = bytes.toString("latin1");
    const pageSizes = [...records.matchAll(/\/MediaBox \[0 0 ([\d.]+) ([\d.]+)\]/g)];
    expect(pageSizes.length).toBeGreaterThanOrEqual(5);
    for (const [, width, height] of pageSizes) {
      expect(Number(width)).toBeCloseTo(960, 2);
      expect(Number(height)).toBeCloseTo(540, 2);
    }
    for (const weight of ["Regular", "SemiBold", "Bold"]) {
      expect(records).toContain(`+PlusJakartaSans-${weight}`);
    }
    if (process.env.CONSULTANT_PDF_FIXTURE === "true") {
      mkdirSync("tmp/pdfs", { recursive: true });
      writeFileSync(`tmp/pdfs/consultant-proposal-synthetic-${design}.pdf`, bytes);
    }
  });

  it.each(["skp", "bap", "invoice"] as const)("renders an A4 %s draft with the edited wording and correct amount", async kind => {
    const finalTerm = { name: "Pelunasan", amountIdr: 12_500_000, dueOn: "2027-01-15", basis: "after_delivery" as const };
    const total = 25_000_000;
    const draft = documentDraftInput.parse({
      kind, proposalId: "c2a49fb8-5f55-45a8-b8c7-826f99f9aed2", workspaceVersion: 3,
      revision: 0, termIndex: kind === "skp" ? 0 : 2, skpRevision: kind === "skp" ? null : 1,
      fields: {
        title: { skp: "Surat Konfirmasi Pekerjaan – Team Building", bap: "Berita Acara Serah Terima Pekerjaan", invoice: "Invoice" }[kind],
        number: `BH/${kind.toUpperCase()}/CONTOH`, issuedPlace: "Jakarta", issuedOn: "2027-01-12",
        clientName: "Nadia Putri", clientCompany: "PT Contoh Karya", clientRole: "Manajer SDM", clientAddress: "Jakarta Selatan",
        senderName: "Raka Pratama", senderRole: "Konsultan BinaHub", senderDomicile: "Jakarta Pusat",
        senderCaption: kind === "bap" ? "PIHAK PERTAMA" : "Hormat kami",
        clientCaption: kind === "bap" ? "PIHAK KEDUA" : "Disetujui oleh", purchaseOrder: "PO-CONTOH-007", paymentInstructions: "",
        bankName: "Bank Contoh", bankAccountNumber: "001-2345 6789", bankAccountHolder: "PT BinaHub Solusi Transformasi",
        wording: defaultDocumentWording(kind, {
          client: "Nadia Putri", programs: "Team Building", schedule: "11 Januari 2027", location: "Jakarta",
          scope: "- Perencanaan kegiatan team building\n- Penyediaan fasilitator dan alat\n- Pelaksanaan dan refleksi", participants: 30,
        }) + "\n\nCatatan tambahan yang disesuaikan oleh konsultan.",
        terms: kind === "skp" ? [
          { name: "DP", amountIdr: 12_500_000, dueOn: "2027-01-06", basis: "advance" }, finalTerm,
        ] : [],
        items: kind === "invoice" ? [
          { description: "Pelunasan kegiatan Team Building", quantity: 1, unitPriceIdr: 11_000_000 },
          { description: "Materi peserta dan ringkasan kegiatan", quantity: 30, unitPriceIdr: 50_000 },
        ] : [],
      },
    });
    const term = kind === "skp" ? undefined : finalTerm;
    expect(draft.fields.bankAccountNumber).toBe("001-2345 6789");
    const content = documentWording(kind, draft.fields, total, term);
    expect(content).toContain("Catatan tambahan yang disesuaikan oleh konsultan.");
    expect(content).not.toMatch(/\[\[(NILAI|TERMIN)\]\]/);
    if (kind === "skp") {
      expect(content).toContain("Rp25.000.000 (dua puluh lima juta rupiah)");
      expect(content).toContain("Pembayaran dapat ditransfer ke rekening Bank Contoh no. 001-2345 6789 a.n. PT BinaHub Solusi Transformasi.");
    }
    if (kind === "bap") expect(content).toContain("Rp12.500.000 (dua belas juta lima ratus ribu rupiah)");
    const document: ConsultantDocument = {
      id: "c2a49fb8-5f55-45a8-b8c7-826f99f9aed2", kind, term_index: draft.termIndex,
      number: draft.fields.number, revision: 1, skp_revision: draft.skpRevision, updated_at: "2027-01-12T00:00:00Z",
      payload: { fields: draft.fields, content, amountIdr: term?.amountIdr ?? total, term, skpNumber: term ? "BH/SKP/CONTOH" : undefined },
    };
    if (kind === "skp") {
      const skp = { ...document, revision: 2 };
      const invoice = { ...document, kind: "invoice" as const, term_index: 1, skp_revision: 2 };
      const bap = { ...document, kind: "bap" as const, term_index: 2, skp_revision: 1 };
      expect(documentOverview({ total, skp, drafts: [skp, invoice, bap] })).toMatchObject({
        total, skp: { revision: 2, stale: false },
        terms: [
          { index: 1, basis: "advance", invoice: { stale: false }, bap: null },
          { index: 2, basis: "after_delivery", invoice: null, bap: { stale: true } },
        ],
      });
    }
    const bytes = await renderConsultantDocument(document);
    expect(bytes.subarray(0, 5).toString()).toBe("%PDF-");
    const records = bytes.toString("latin1");
    expect(records).toContain("/MediaBox [0 0 595.280029 841.890015]");
    expect(records).toMatch(/\+ArialMT/);
    expect(records).toMatch(/\+Arial-BoldMT/);
    if (kind === "skp" && process.env.CONSULTANT_PDF_FIXTURE === "true") {
      mkdirSync("tmp/pdfs", { recursive: true });
      writeFileSync("tmp/pdfs/consultant-skp-approved-synthetic.pdf",
        await renderConsultantDocument(document, { issued: true, approvedAt: "2027-01-12T06:00:00Z" }));
    }
    if (process.env.CONSULTANT_PDF_FIXTURE === "true") {
      mkdirSync("tmp/pdfs", { recursive: true });
      writeFileSync(`tmp/pdfs/consultant-${kind}-synthetic.pdf`, bytes);
    }
  });

  it("previews from, recipient, and reply-to for assigned work only", async () => {
    const { detail } = sample();
    db.row.mockResolvedValue({ data: member, error: null });
    await expect(getConsultantEmailIdentity({ ...detail, record: { ...detail.record, canEdit: false } }))
      .rejects.toThrow("CONSULTANT_NOT_ASSIGNED");
    expect(db.row).not.toHaveBeenCalled();
    await expect(getConsultantEmailIdentity(detail)).resolves.toEqual({
      from: `${member.display_name} | BinaHub <solutions@binahub.id>`,
      to: person.email,
      replyTo: member.email,
    });
    expect(db.send).not.toHaveBeenCalled();
  });

  it("binds email identity and destination to the current work and cannot send directly from the route", async () => {
    const { detail } = sample();
    db.row.mockResolvedValue({ data: member, error: null });
    db.rpc.mockResolvedValue({ data: { id: message }, error: null });
    const input = {
      id: message,
      version: 2,
      kind: "follow_up",
      proposalId: null,
      subject: "Tindak lanjut",
      body: "Isi pesan",
      scheduledAt: date,
    };
    await queueConsultantMessage(userId, lead, detail, input);
    expect(db.rpc).toHaveBeenCalledWith(
      "consultant_queue_message",
      expect.objectContaining({
        p_actor: userId,
        p_lead: lead,
        p_envelope: expect.objectContaining({
          to: person.email,
          replyTo: member.email,
          senderId: userId,
          senderName: member.display_name,
        }),
      }),
    );
    await expect(
      queueConsultantMessage(userId, lead, detail, {
        ...input,
        to: "other@example.invalid",
      }),
    ).rejects.toThrow();
    expect(db.send).not.toHaveBeenCalled();
  });

  function claimedMessage() {
    const { detail, input } = sample();
    const snapshot = buildConsultantProposal(
      detail,
      input,
      member.display_name,
    ).snapshot;
    db.rpc.mockImplementation(async (method, args) => ({
      error: null,
      data:
        method === "consultant_claim_message"
          ? {
              id: message,
              lead_id: lead,
              proposal_id: proposal,
              lease_token: args.p_lease,
              envelope: {
                name: person.name,
                company: person.company,
                to: person.email,
                senderId: userId,
                senderName: member.display_name,
                replyTo: member.email,
                subject: "Proposal uji",
                body: "Paragraf pertama\n<Paragraf kedua>",
              },
            }
          : true,
    }));
    db.row.mockImplementation(async (table) => ({
      error: null,
      data:
        table === "consultant_members"
          ? member
          : table === "leads"
            ? person
            : { revision: 1, snapshot },
    }));
  }

  it("sends the reviewed content and PDF once with the assigned consultant identity", async () => {
    claimedMessage();
    db.send.mockResolvedValue({ data: { id: "provider-accepted" } });
    expect(await processConsultantMessage()).toEqual({
      processed: true,
      status: "accepted",
    });
    expect(db.send).toHaveBeenCalledOnce();
    expect(db.send).toHaveBeenCalledWith(
      person.email,
      person.name,
      "Proposal uji",
      expect.stringContaining("&lt;Paragraf kedua&gt;"),
      person.company,
      expect.objectContaining({
        idempotencyKey: `consultant/${message}`,
        senderName: `${member.display_name} | BinaHub`,
        replyTo: member.email,
        attachments: [
          expect.objectContaining({
            filename: expect.stringMatching(/^Proposal-BinaHub-BH-\d{6}-[A-F0-9]{10}\.pdf$/),
            content: expect.any(Buffer),
          }),
        ],
      }),
    );
  });

  it("holds ambiguous provider outcomes and respects recipient suppression", async () => {
    claimedMessage();
    db.send
      .mockRejectedValueOnce(new Error("Provider did not acknowledge"))
      .mockRejectedValueOnce(new OutreachSuppressedError());
    expect(await processConsultantMessage()).toEqual({
      processed: true,
      status: "uncertain",
    });
    expect(await processConsultantMessage()).toEqual({
      processed: true,
      status: "cancelled",
    });
    vi.stubEnv("OUTBOUND_EMAIL_FORCE_DISABLED", "true");
    expect(await processConsultantMessage()).toEqual({
      processed: false,
      status: "paused",
    });
    expect(db.send).toHaveBeenCalledTimes(2);
  });
});
