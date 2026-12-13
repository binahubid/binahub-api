import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import {
  consultantFailure,
  consultantHeaders,
  requireConsultant,
  ConsultantError,
} from "@/lib/consultant/http";
import { readConsultation } from "@/lib/consultant/service";
import { consultantProposalCode, consultantProposalFilename, consultantProposalPDF } from "@/lib/consultant/pdf";
import { assertDiscountApproved } from "@/lib/consultant/discount";
import type { ProposalSnapshot } from "@/lib/consultant/proposal";
export const runtime = "nodejs";
export async function GET(
  req: NextRequest,
  ctx: { params: Promise<{ id: string; proposalId: string }> },
) {
  try {
    const a = await requireConsultant(req),
      p = await ctx.params;
    const d = await readConsultation(a.id, z.uuid().parse(p.id)),
      proposal = d.proposals.find((r) => r.id === z.uuid().parse(p.proposalId));
    if (!proposal) throw new ConsultantError("CONSULTANT_NOT_FOUND", 404);
    await assertDiscountApproved(proposal.id, proposal.snapshot);
    const snapshot = proposal.snapshot as ProposalSnapshot;
    return new NextResponse(
      new Uint8Array(await consultantProposalPDF(snapshot)),
      {
        headers: {
          ...consultantHeaders,
          "Content-Type": "application/pdf",
          "Content-Disposition": `attachment; filename="${consultantProposalFilename}"`,
          "X-BinaHub-Proposal-Reference": consultantProposalCode(snapshot.issuedAt, proposal.id),
          "Access-Control-Expose-Headers": "Content-Disposition",
        },
      },
    );
  } catch (e) {
    return consultantFailure(e);
  }
}
