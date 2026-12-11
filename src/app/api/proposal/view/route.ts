import { NextRequest, NextResponse } from "next/server";
import type { ProposalResult } from "@/lib/pdf-service";
import { createServerSupabase } from "@/lib/supabase";
import { verifyProposalViewToken } from "@/lib/secure-token";
import type { AssessmentData } from "@/lib/validations";
import { publicSolutionProposal } from "@/lib/proposal-copy";
import { SPIN_CATALOG } from '@/lib/spin/catalog';
import { signatureDailyPricing } from '@/lib/signature-pricing';
import { diagnosticBookingUrl } from '@/lib/diagnostic-booking';

export const runtime = "nodejs";
export const maxDuration = 60;

const privateHeaders = {
  "Cache-Control": "private, no-store, max-age=0",
  "Referrer-Policy": "no-referrer",
  "X-Robots-Tag": "noindex, nofollow, noarchive",
  "X-Content-Type-Options": "nosniff",
};

export async function GET(request: NextRequest) {
  const assessmentId = request.nextUrl.searchParams.get("assessmentId") || "";
  const token = request.nextUrl.searchParams.get("token") || "";
  if (!/^[0-9a-f-]{36}$/i.test(assessmentId) || !token || !verifyProposalViewToken(assessmentId, token)) {
    return NextResponse.json({ error: "Tautan proposal tidak valid atau sudah kedaluwarsa." }, { status: 404, headers: privateHeaders });
  }

  const db = createServerSupabase();
  const { data, error } = await db.from("assessments")
    .select("form_data, proposal_data, proposal_status, proposal_sent_at")
    .eq("id", assessmentId)
    .single();
  if (error || !data || data.proposal_status !== "Terkirim" || !data.proposal_sent_at || !data.proposal_data) {
    return NextResponse.json({ error: "Proposal belum tersedia. Silakan hubungi tim BinaHub." }, { status: 404, headers: privateHeaders });
  }

  const formData = data.form_data as AssessmentData;
  const locale = formData.locale === "en" ? "en" : "id";
  const proposal = { ...publicSolutionProposal(data.proposal_data as ProposalResult, locale), consultationUrl: diagnosticBookingUrl() };
  if (request.nextUrl.searchParams.get("format") === "pdf") {
    return NextResponse.json({ error: "Proposal indikatif tersedia di web." }, { status: 404, headers: privateHeaders });
  }
  const indicativeRates = (proposal.selectedSolutions ?? []).flatMap(program => {
    const item = SPIN_CATALOG.modules.find(item => item.code === program.code);
    if (!item) return [];
    return [{ code: program.code, name: locale === 'en' ? program.nameEn || program.name : program.name,
      pricing: signatureDailyPricing(item), duration: item.duration }];
  });

  return NextResponse.json({
    company: formData.company || "",
    contactName: formData.name || "",
    challenge: formData.challenge || "",
    issuedAt: data.proposal_sent_at,
    locale,
    proposal,
    indicativeRates,
  }, { headers: privateHeaders });
}
