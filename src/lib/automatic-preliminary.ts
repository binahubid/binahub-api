import { signatureCatalogLocaleCopy } from "@/lib/public-catalog";
import { selectStandardCatalogModules } from "@/lib/ai-service";
import { sendProposalEmail } from "@/lib/email-service";
import { type ProposalResult } from "@/lib/pdf-service";
import { evaluateAssessmentProposalEligibility, type ProposalEligibility } from "@/lib/proposal-eligibility";
import { createServerSupabase } from "@/lib/supabase";
import { isPublishedSignatureModule } from "@/lib/standard-catalog-policy";
import { SPIN_CATALOG, type SpinCatalogModule } from "@/lib/spin/catalog";
import { selectCatalogFallback } from "@/lib/standard-catalog-selection";
import { recordRuntimeError } from "@/lib/runtime-observability";
import { safeTelemetryText } from "@/lib/telemetry-privacy";
import { advanceSalesStage } from './sales-stage';

type AssessmentRow = {
  id: string;
  lead_id?: string | null;
  form_data: unknown;
  scores: unknown;
  category?: string | null;
  ai_analysis?: string | null;
  recommendations: unknown;
  overall_score?: number | null;
  proposal_status?: string | null;
  proposal_sent_at?: string | null;
  proposal_draft_data?: unknown;
  proposal_catalog_version?: string | null;
};

type CatalogModuleRow = {
  id: string;
  module_code: string;
  name: string;
  standard_scope?: string | null;
  deliverables?: string | null;
  duration_label?: string | null;
  pricing_unit: string;
  base_price: number | string;
  minimum_quantity?: number | string | null;
  catalog_version: string;
  metadata?: Record<string, unknown> | null;
};

export type AutomaticPreliminaryResult = {
  outcome: "sent" | "already_sent" | "manual_review" | "already_processing";
  eligibility: ProposalEligibility;
  emailId?: string | null;
};

function objectValue(value: unknown) {
  if (value && typeof value === "object" && !Array.isArray(value)) return value as Record<string, unknown>;
  if (typeof value === "string") {
    try {
      const parsed = JSON.parse(value);
      return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed as Record<string, unknown> : {};
    } catch {
      return {};
    }
  }
  return {};
}

function arrayValue(value: unknown) {
  if (Array.isArray(value)) return value as Array<Record<string, unknown>>;
  if (typeof value === "string") {
    try {
      const parsed = JSON.parse(value);
      return Array.isArray(parsed) ? parsed as Array<Record<string, unknown>> : [];
    } catch {
      return [];
    }
  }
  return [];
}

function lines(value: string | null | undefined) {
  return String(value || "").split(/\r?\n/).map((item) => item.trim()).filter(Boolean);
}

function localizedList(module: CatalogModuleRow, locale: "id" | "en", field: "contentOutline" | "outputs", fallback: string | null | undefined) {
  const copy = localizedModule(module, locale);
  return Array.isArray(copy[field])
    ? copy[field].filter((value): value is string => typeof value === "string" && Boolean(value.trim()))
    : lines(fallback);
}

function localizedModule(module: CatalogModuleRow, locale: "id" | "en") {
  return signatureCatalogLocaleCopy(module.module_code, objectValue(module.metadata), locale);
}

function benefitsFor(module: CatalogModuleRow & { product: SpinCatalogModule }, locale: "id" | "en") {
  const objectives = localizedModule(module, locale).learningObjectives;
  const benefits = Array.isArray(objectives)
    ? objectives.filter((value): value is string => typeof value === "string" && Boolean(value.trim()))
    : [];
  return (benefits.length ? benefits : module.product.objectives.map(item => item.text)).slice(0, 4);
}

function proposalDiscussionLink() {
  const configured = process.env.CALCOM_BOOKING_URL || process.env.NEXT_PUBLIC_CALCOM_BOOKING_URL;
  try {
    const url = new URL(configured || "");
    if (["https://cal.com", "https://app.cal.com"].includes(url.origin)
        && !url.username && !url.password && url.pathname !== "/") return url.toString();
  } catch { /* Use the public contact address when booking is unavailable. */ }
  return "mailto:admin@binahub.id?subject=Diskusi%20program%20BinaHub";
}

async function markManualReview(
  db: ReturnType<typeof createServerSupabase>,
  assessmentId: string,
  eligibility: ProposalEligibility,
) {
  const saved = await db.from("assessments").update({
    assessment_status: "Minta Proposal",
    proposal_status: "Menunggu Approval",
    proposal_gate_status: "pending_approval",
    proposal_gate_reasons: eligibility.missing.map((message) => ({
      code: "AUTO_PRELIMINARY_INELIGIBLE",
      message,
      severity: "blocking",
    })),
  }).eq("id", assessmentId).eq("proposal_status", "Sedang Disusun").select("id").maybeSingle();
  if (saved.error || !saved.data) throw new Error(saved.error?.message || "Status tinjauan proposal belum tersimpan.");
}

async function deliverStandardProposal(db: ReturnType<typeof createServerSupabase>, assessment: AssessmentRow, proposal: ProposalResult, draft: Record<string, unknown>, catalogVersion: string, eligibility: ProposalEligibility) {
  const form = objectValue(assessment.form_data);
  const locale: "id" | "en" = form.locale === "en" ? "en" : "id";
  const generatedAt = String(draft.generatedAt);
  let emailAccepted = false;
  try {
    // Persist the exact snapshot before attempting delivery. Retries use this
    // same document, link timestamp and idempotency key, not a new AI draft.
    const prepared = await db.from("assessments").update({
      proposal_data: proposal, proposal_draft_data: draft,
      proposal_catalog_version: catalogVersion, proposal_generated_at: generatedAt,
    }).eq("id", assessment.id).eq("proposal_status", "Sedang Disusun").select("id").maybeSingle();
    if (prepared.error || !prepared.data) throw new Error(prepared.error?.message || "Status proposal berubah sebelum pengiriman.");
    const email = await sendProposalEmail(String(form.email), String(form.name), String(form.company), proposal, assessment.id, locale, `assessment-${assessment.id}-automatic-standard-v2`, generatedAt);
    emailAccepted = true;
    const sentAt = new Date().toISOString();
    const emailId = email.data?.id || null;
    const saved = await db.from("assessments").update({
      assessment_status: "Proposal Terkirim", proposal_status: "Terkirim",
      proposal_sent_at: sentAt, proposal_email_id: emailId,
      proposal_gate_status: "clear", proposal_gate_reasons: [],
    }).eq("id", assessment.id).eq("proposal_status", "Sedang Disusun").select("id").maybeSingle();
    if (saved.error || !saved.data) throw new Error(saved.error?.message || "Status pengiriman belum tersimpan.");
    if (assessment.lead_id) {
      try { await advanceSalesStage(db, assessment.lead_id, 'proposal'); }
      catch { await recordRuntimeError({ code: "STANDARD_PROPOSAL_LEAD_UPDATE_FAILED", message: "SALES_STAGE_UPDATE_UNAVAILABLE", route: "/api/proposal/request" }); }
    }
    return { outcome: "sent", eligibility, emailId } satisfies AutomaticPreliminaryResult;
  } catch (error) {
    if (emailAccepted) {
      await db.from("assessments").update({
        proposal_status: "Perlu Rekonsiliasi", proposal_gate_status: "pending_approval",
        proposal_gate_reasons: [{ code: "STANDARD_PROPOSAL_EMAIL_STATE_UNCERTAIN", message: "Provider menerima email, tetapi status database belum terkonfirmasi. Rekonsiliasi sebelum mengirim ulang.", severity: "blocking" }],
      }).eq("id", assessment.id).eq("proposal_status", "Sedang Disusun");
    }
    throw error;
  }
}

export async function createAndSendAutomaticPreliminary(
  assessmentId: string,
  requestedAt = new Date().toISOString(),
): Promise<AutomaticPreliminaryResult> {
  const db = createServerSupabase();
  const { data, error } = await db.from("assessments")
    .select("id, lead_id, form_data, scores, category, ai_analysis, recommendations, overall_score, proposal_status, proposal_sent_at, proposal_draft_data, proposal_catalog_version")
    .eq("id", assessmentId)
    .single();
  if (error || !data) throw new Error(error?.message || "Assessment tidak ditemukan.");
  const assessment = data as AssessmentRow;
  const eligibility = evaluateAssessmentProposalEligibility({
    formData: assessment.form_data,
    scores: assessment.scores,
    category: assessment.category,
    aiAnalysis: assessment.ai_analysis,
    recommendations: assessment.recommendations,
    overallScore: assessment.overall_score,
  });

  if (assessment.proposal_sent_at || assessment.proposal_status === "Terkirim") {
    return { outcome: "already_sent", eligibility };
  }
  const previousDraft = objectValue(assessment.proposal_draft_data);
  if (previousDraft.proposal && previousDraft.automatic !== true) return { outcome: "manual_review", eligibility };
  if (!["Belum Diminta", "Diminta", "Gagal Otomatis"].includes(assessment.proposal_status || "")) return { outcome: "already_processing", eligibility };
  // Claim BEFORE the expensive work: repeat clicks cannot run two selectors,
  // send twice, or overwrite a completed request with a late failure.
  const claim = await db.from("assessments").update({
    assessment_status: "Minta Proposal", proposal_status: "Sedang Disusun",
    proposal_requested_at: requestedAt,
  }).eq("id", assessmentId).is("proposal_sent_at", null)
    .eq("proposal_status", assessment.proposal_status)
    .select("id").maybeSingle();
  if (claim.error) throw new Error(claim.error.message);
  if (!claim.data) return { outcome: "already_processing", eligibility };

  try {
    if (!eligibility.eligible) {
      await markManualReview(db, assessmentId, eligibility);
      return { outcome: "manual_review", eligibility };
    }
    if (previousDraft.automatic === true && previousDraft.proposal && previousDraft.generatedAt && assessment.proposal_catalog_version) {
      const generatedTime = Date.parse(String(previousDraft.generatedAt));
      if (!Number.isFinite(generatedTime) || Date.now() - generatedTime > 23 * 60 * 60 * 1000) {
        // Provider idempotency has a finite retention window. An old ambiguous
        // delivery must be checked by staff, never silently sent a second time.
        await db.from("assessments").update({ proposal_status: "Perlu Rekonsiliasi", proposal_gate_status: "pending_approval", proposal_gate_reasons: [{ code: "STANDARD_PROPOSAL_RETRY_WINDOW_EXPIRED", message: "Batas waktu retry aman terlewati. Periksa arsip email sebelum mengirim ulang.", severity: "blocking" }] }).eq("id", assessmentId).eq("proposal_status", "Sedang Disusun");
        return { outcome: "manual_review", eligibility };
      }
      return await deliverStandardProposal(db, assessment, previousDraft.proposal as ProposalResult, previousDraft, assessment.proposal_catalog_version, eligibility);
    }

    const form = objectValue(assessment.form_data);
    const locale: "id" | "en" = form.locale === "en" ? "en" : "id";
    const { data: moduleRows, error: moduleError } = await db.from("catalog_modules")
      .select("id, module_code, name, standard_scope, deliverables, duration_label, pricing_unit, base_price, minimum_quantity, catalog_version, metadata")
      .eq("active", true)
      .eq("readiness_status", "ready")
      .eq("is_mock", false)
      .eq("public_visible", true)
      .order("module_code", { ascending: true });
    if (moduleError) throw new Error(moduleError.message);

    const recommendations = arrayValue(assessment.recommendations);
    const statedNeed = [form.challenge, form.target].filter(value => typeof value === 'string').join(' ');
    const leadershipCoaching = /\bcoach(?:ing)?\b/i.test(statedNeed)
      && /\b(?:pemimpin|manajer|manager|leader|leaders|supervisor|atasan)\b/i.test(statedNeed);
    const officialModules = ((moduleRows || []) as unknown as CatalogModuleRow[])
      .filter(isPublishedSignatureModule)
      .flatMap(module => {
        const product = SPIN_CATALOG.modules.find(item => item.code === module.module_code);
        if (!product || (product.code === "SS-27" && form.spiritualOptIn !== "yes")) return [];
        if (product.code === 'SS-10' && !leadershipCoaching) return [];
        return [{ ...module, product }];
      });
    if (officialModules.length === 0) {
      const catalogEligibility = {
        eligible: false,
        missing: ["modul Signature Solutions siap direkomendasikan"],
        summary: "Belum ada modul resmi yang siap direkomendasikan.",
      } satisfies ProposalEligibility;
      await markManualReview(db, assessmentId, catalogEligibility);
      return { outcome: "manual_review", eligibility: catalogEligibility };
    }

    let selectedModules: typeof officialModules;
    let selectionReason: string;
    let selectionEvidence: Awaited<ReturnType<typeof selectStandardCatalogModules>>['evidence'] | undefined;
    let selectionMethod: "ai" | "assessment_catalog_match" = "ai";
    const selectionInput = {
      privateIdentities: [form.name, form.email, form.company, form.whatsapp].filter((value): value is string => typeof value === 'string'),
      locale,
      challenge: String(form.challenge || ""), target: String(form.target || ""),
      category: assessment.category || "", scores: objectValue(assessment.scores) as Record<string, number>,
      recommendations: recommendations as Array<{ title?: string; diagnosis?: string; description?: string; service?: string; priority?: string }>,
      candidates: officialModules.map((module) => {
        const copy = localizedModule(module, locale);
        return { code: module.module_code, name: String(copy.name || module.name), summary: String(copy.summary || ""), scope: localizedList(module, locale, "contentOutline", module.standard_scope).join("; "), objectives: module.product.objectives.map(item => item.text), duration: String(copy.duration || module.duration_label || ""), serviceBrand: module.product.serviceBrand,
          area: module.product.area, core: module.product.core, secondary: module.product.secondary };
      }),
    };
    try {
      const selection = await selectStandardCatalogModules(selectionInput);
      if (!selection.moduleCodes.length || new Set(selection.moduleCodes).size !== selection.moduleCodes.length
          || selection.moduleCodes.some(code => !officialModules.some(module => module.module_code === code))) {
        throw new Error("Pemilihan modul di luar katalog resmi.");
      }
      selectedModules = selection.moduleCodes.map((code) => officialModules.find((module) => module.module_code === code)!);
      selectionReason = selection.reasoning;
      selectionEvidence = selection.evidence;
    } catch (selectionError) {
      const detail = safeTelemetryText(selectionError instanceof Error ? selectionError.message : String(selectionError));
      await recordRuntimeError({ code: "STANDARD_PROPOSAL_SELECTION_FAILED", message: detail, route: "/api/proposal/request" });
      const fallback = selectCatalogFallback(selectionInput);
      if (!fallback) {
        const reviewEligibility = { eligible: false, missing: ["Belum ada kecocokan modul yang cukup kuat dengan kebutuhan assessment."], summary: "Tinjau kebutuhan dan pemilihan modul sebelum menawarkan program." } satisfies ProposalEligibility;
        await markManualReview(db, assessmentId, reviewEligibility);
        return { outcome: "manual_review", eligibility: reviewEligibility };
      }
      selectedModules = fallback.moduleCodes.map((code) => officialModules.find((module) => module.module_code === code)!);
      selectionReason = fallback.reasoning;
      selectionMethod = "assessment_catalog_match";
    }

    const catalogVersion = Array.from(new Set(selectedModules.map(module => module.catalog_version))).join("+");
    const selectedSolutions = selectedModules.map(module => {
      const copy = localizedModule(module, locale);
      const english = localizedModule(module, "en");
      return {
        code: module.module_code,
        name: String(copy.name || module.name),
        nameEn: String(english.name || module.name),
        focus: String(copy.summary || module.standard_scope || ""),
        focusEn: String(english.summary || copy.summary || module.standard_scope || ""),
        benefits: benefitsFor(module, locale),
      };
    });
    const proposal: ProposalResult = {
      documentKind: "preliminary",
      proposedProgram: locale === "en" ? "Recommended development programs" : "Program pengembangan yang diusulkan",
      scope: selectedModules.flatMap(module => localizedList(module, locale, "contentOutline", module.standard_scope)),
      deliverables: selectedModules.flatMap(module => localizedList(module, locale, "outputs", module.deliverables)),
      selectedSolutions,
      consultationUrl: proposalDiscussionLink(),
      isSimulation: false,
      rulesVersion: catalogVersion,
    };
    const draft = {
      proposal,
      automatic: true,
      kind: "recommendation",
      selectedModuleIds: selectedModules.map((module) => module.id),
      selectionReason,
      selectionEvidence,
      selectionMethod,
      catalogContentVersion: SPIN_CATALOG.catalogVersion,
      competencyDictionaryVersion: SPIN_CATALOG.dictionaryVersion,
      generatedAt: new Date().toISOString(),
      eligibility,
    };
    return await deliverStandardProposal(db, assessment, proposal, draft, catalogVersion, eligibility);
  } catch (error) {
    await db.from("assessments").update({
      proposal_status: "Gagal Otomatis",
      proposal_gate_status: "pending_approval",
      proposal_gate_reasons: [{
        code: "AUTO_STANDARD_PROPOSAL_FAILED",
        message: "Penyusunan atau pengiriman gagal. Jalankan ulang proposal standar setelah memeriksa log; jangan kirim draf baru secara terpisah.",
        severity: "blocking",
      }],
    }).eq("id", assessmentId).eq("proposal_status", "Sedang Disusun");
    await db.from("email_failures").insert({
      target_type: "assessment_preliminary",
      target_id: assessmentId,
      error: safeTelemetryText(error instanceof Error ? error.message : String(error)),
      retry_count: 0,
    });
    await recordRuntimeError({ code: "AUTO_STANDARD_PROPOSAL_FAILED", message: error instanceof Error ? error.message : String(error), route: "/api/proposal/request" });
    throw error;
  }
}
