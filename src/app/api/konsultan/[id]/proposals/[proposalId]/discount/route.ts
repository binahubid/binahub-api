import { NextRequest } from "next/server";
import { z } from "zod";
import { consultantBody, consultantFailure, consultantJson, consultantRPC, requireConsultant } from "@/lib/consultant/http";

const requestSchema = z.object({
  version: z.number().int().nonnegative(),
  reason: z.string().trim().min(1).max(2000),
}).strict();

export async function POST(req: NextRequest, ctx: { params: Promise<{ id: string; proposalId: string }> }) {
  try {
    const actor = await requireConsultant(req);
    const params = await ctx.params;
    const proposalId = z.uuid().parse(params.proposalId);
    const leadId = z.uuid().parse(params.id);
    const { reason, version } = requestSchema.parse(await consultantBody(req));
    return consultantJson(await consultantRPC("consultant_request_discount", {
      p_actor: actor.id, p_lead: leadId, p_proposal: proposalId, p_version: version, p_reason: reason,
    }));
  } catch (error) {
    return consultantFailure(error);
  }
}
