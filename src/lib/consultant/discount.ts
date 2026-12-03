import "server-only";
import { createServerSupabase } from "@/lib/supabase";
import { ConsultantError } from "./http";
import { requiresDiscountApproval } from "./pricing";

const discountColumns = "proposal_id,requested_at,reason,status,decided_at,decision_note";

export async function readDiscountRequests(proposalIds: string[]) {
  if (!proposalIds.length) return [];
  const { data, error } = await createServerSupabase().from("consultant_discount_requests")
    .select(discountColumns).in("proposal_id", proposalIds);
  if (error) throw new ConsultantError("CONSULTANT_SETUP_REQUIRED", 503);
  return data;
}

export async function assertDiscountApproved(proposalId: string, snapshot: unknown) {
  if (!requiresDiscountApproval(snapshot)) return;
  const [request] = await readDiscountRequests([proposalId]);
  if (request?.status !== "approved")
    throw new ConsultantError("CONSULTANT_DISCOUNT_APPROVAL_REQUIRED", 409);
}

export async function listDiscountRequests(status: string, page: number) {
  const { data, error, count } = await createServerSupabase().from("consultant_discount_requests")
    .select(`${discountColumns},proposal:consultant_proposals!inner(id,lead_id,revision,checklist_revision,snapshot)`, { count: "exact" })
    .eq("status", status).order("requested_at", { ascending: false }).order("proposal_id")
    .range(page * 20, page * 20 + 19);
  if (error) throw new ConsultantError("CONSULTANT_SETUP_REQUIRED", 503);
  return { records: data, total: count ?? 0 };
}
