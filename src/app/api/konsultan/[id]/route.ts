import { NextRequest } from "next/server";
import { z } from "zod";
import {
  consultantBody,
  consultantFailure,
  consultantJson,
  consultantRPC,
  requireConsultant,
} from "@/lib/consultant/http";
import { readConsultation, saveConsultation } from "@/lib/consultant/service";
import { withConsultantOrigins } from "@/lib/consultant/origin";
import { readConsultantRecommendation, readRecommendationSource, recommendationCard } from "@/lib/consultant/recommendation";
import { draftDeliveryOutcomes } from "@/lib/consultant/delivery";
import { SPIN_DEFINITION, SpinAnswerSchema } from "@/lib/spin/intake";
import { requiresDiscountApproval, requiresProposalPriceRefresh } from "@/lib/consultant/pricing";
import { readDiscountRequests } from "@/lib/consultant/discount";
type Context = { params: Promise<{ id: string }> };

function configuredCalBookingUrl() {
  const configured = process.env.CALCOM_BOOKING_URL || process.env.NEXT_PUBLIC_CALCOM_BOOKING_URL;
  if (!configured) return;
  try {
    const url = new URL(configured);
    if (url.origin !== "https://cal.com" || url.username || url.password
      || url.pathname.split("/").filter(Boolean).length < 2) return;
    return url.toString();
  } catch {
    return;
  }
}

export async function GET(req: NextRequest, ctx: Context) {
  try {
    const actor = await requireConsultant(req),
      id = z.uuid().parse((await ctx.params).id);
    const page = z.coerce
      .number()
      .int()
      .min(0)
      .max(10000)
      .parse(req.nextUrl.searchParams.get("page") || 0);
    const detail = await readConsultation(actor.id, id, page);
    const [[record], recommendation, referralHistory] = await Promise.all([
      withConsultantOrigins([detail.record]),
      readConsultantRecommendation(detail).catch(() => undefined),
      consultantRPC("consultant_referral_history", { p_actor: actor.id, p_lead: id }).catch(() => []),
    ]);
    const bookingUrl = detail.workspace && record.canEdit && record.assigneeId && record.email
      && !record.handoff && !["won", "lost"].includes(record.stage) ? configuredCalBookingUrl() : undefined;
    const spinSource = recommendation?.source ?? (recommendation === undefined && detail.workspace && record.canEdit
      ? await readRecommendationSource(detail).catch(() => null) : null);
    const submittedAnswers = spinSource?.question_version === SPIN_DEFINITION.version
      ? SpinAnswerSchema.safeParse(spinSource.answers).data : undefined;
    const discountedProposals = record.canEdit ? detail.proposals.filter(p => requiresDiscountApproval(p.snapshot)) : [];
    const approvals = await readDiscountRequests(discountedProposals.map(p => p.id));
    const approvalByProposal = new Map(approvals.map(item => [item.proposal_id, item]));
    return consultantJson({
      ...detail,
      deliveryDraft: detail.workspace && record.canEdit ? draftDeliveryOutcomes(
        { ...submittedAnswers, ...detail.workspace.original_answers }, detail.workspace.answers,
      ) : undefined,
      record,
      bookingUrl,
      referralHistory,
      proposals: detail.proposals.map(p => ({
        ...p,
        priceRefresh: p.status === "draft" && requiresProposalPriceRefresh(p.snapshot),
        discountApprovalRequired: requiresDiscountApproval(p.snapshot),
        discountApproval: approvalByProposal.get(p.id),
      })),
      initialRecommendation: recommendation ? recommendationCard(detail, recommendation) : null,
      recommendationUnavailable: recommendation === undefined,
    });
  } catch (e) {
    return consultantFailure(e);
  }
}
export async function PATCH(req: NextRequest, ctx: Context) {
  try {
    const actor = await requireConsultant(req),
      id = z.uuid().parse((await ctx.params).id);
    return consultantJson(
      await saveConsultation(actor.id, id, await consultantBody(req)),
    );
  } catch (e) {
    return consultantFailure(e);
  }
}
