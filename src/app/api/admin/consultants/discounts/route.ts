import { NextRequest } from "next/server";
import { z } from "zod";
import { requireAdmin } from "@/lib/admin-auth";
import { listDiscountRequests } from "@/lib/consultant/discount";
import { consultantBody, consultantFailure, consultantJson, consultantRPC } from "@/lib/consultant/http";

const decisionSchema = z.object({
  proposalId: z.uuid(),
  decision: z.enum(["approved", "rejected"]),
  note: z.string().trim().max(2000),
}).strict().refine(value => value.decision !== "rejected" || value.note.length > 0);

export async function GET(req: NextRequest) {
  const admin = await requireAdmin(req);
  if ("error" in admin) return consultantJson({ error: admin.error }, admin.status);
  try {
    const query = req.nextUrl.searchParams;
    const status = z.enum(["pending", "approved", "rejected"]).parse(query.get("status") ?? "pending");
    const page = z.coerce.number().int().min(0).max(10000).parse(query.get("page") ?? "0");
    const [queue, canDecide] = await Promise.all([
      listDiscountRequests(status, page),
      consultantRPC<boolean>("consultant_discount_approver", { p_actor: admin.userId }),
    ]);
    return consultantJson({ ...queue, canDecide });
  } catch (error) {
    return consultantFailure(error);
  }
}

export async function POST(req: NextRequest) {
  const admin = await requireAdmin(req);
  if ("error" in admin) return consultantJson({ error: admin.error }, admin.status);
  try {
    const { proposalId, decision, note } = decisionSchema.parse(await consultantBody(req));
    return consultantJson(await consultantRPC("consultant_decide_discount", {
      p_actor: admin.userId, p_proposal: proposalId, p_decision: decision, p_note: note,
    }));
  } catch (error) {
    return consultantFailure(error);
  }
}
