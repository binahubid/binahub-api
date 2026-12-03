import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { adminError, logAdminEvent, parseJsonBody, parseValidatedBody } from "@/lib/admin-api";
import { requireAdmin } from "@/lib/admin-auth";
import {
  clientAccountUpdateSchema,
  clientHandoffSchema,
  deliveryProjectUpdateSchema,
} from "@/lib/admin-mutation-schemas";
import { createServerSupabase } from "@/lib/supabase";

function phase3RpcError(message: string) {
  const knownErrors: Record<string, [string, number]> = {
    HANDOFF_PROPOSAL_CHANGED: ["Buka ulang serah terima untuk mengonfirmasi proposal yang tercatat.", 409],
    HANDOFF_PROPOSAL_MISSING: ["Proposal dari serah terima belum dapat dibaca. Periksa proposal terkirim di Portal Konsultan.", 409],
    HANDOFF_ALREADY_CONFIRMED: ["Nilai proyek ini sudah dikonfirmasi. Muat ulang untuk melihat nilai yang tersimpan.", 409],
    HANDOFF_PROGRAMS_INVALID: ["Pilih kode program yang tercantum di proposal serah terima.", 400],
    HANDOFF_VALUE_INVALID: ["Periksa kembali nilai program dan biaya tambahan dalam rupiah.", 400],
    LEAD_NOT_FOUND: ["Lead tidak ditemukan.", 404],
    LEAD_NOT_WON: ["Hanya opportunity berstatus won yang dapat dikonversi menjadi client.", 409],
    COMPANY_REQUIRED: ["Nama perusahaan wajib tersedia sebelum handoff.", 400],
    COMMERCIAL_OWNER_REQUIRED: ["Commercial owner wajib ditetapkan.", 400],
    DELIVERY_OWNER_REQUIRED: ["Delivery owner wajib ditetapkan.", 400],
    PROJECT_TITLE_REQUIRED: ["Nama project awal wajib diisi.", 400],
    CLIENT_ACCOUNT_NOT_FOUND: ["Client account tidak ditemukan.", 404],
    DELIVERY_REVIEW_INCOMPLETE: ["Isi tujuan dan indikator sebelum menyimpan konfirmasi pertemuan awal.", 400],
    DELIVERY_PROJECT_NOT_FOUND: ["Delivery project tidak ditemukan.", 404],
    CHANGE_REASON_REQUIRED: ["Alasan perubahan status wajib diisi.", 400],
    ACCOUNT_OWNERS_REQUIRED: ["Commercial owner dan delivery owner wajib ditetapkan.", 400],
    RISK_SUMMARY_REQUIRED: ["Ringkasan risiko wajib diisi.", 400],
    INVALID_PROJECT_DATE_RANGE: ["Tanggal selesai tidak boleh sebelum tanggal mulai.", 400],
  };
  const match = Object.entries(knownErrors).find(([key]) => message.includes(key));
  return match ? { message: match[1][0], status: match[1][1], code: match[0] } : null;
}

const proposalSnapshot = z.object({
  programs: z.array(z.object({
    code: z.string().regex(/^SS-\d{2}$/), name: z.string().trim().min(1),
    total: z.number().nonnegative().nullable(),
  })).min(1).max(32).refine(items => new Set(items.map(item => item.code)).size === items.length),
  additionalComponents: z.array(z.object({ amountIdr: z.number().nonnegative().nullable().optional() })).optional(),
});

export async function GET(req: NextRequest) {
  const admin = await requireAdmin(req);
  if ("error" in admin) return adminError(admin.error || "Akses admin tidak valid.", admin.status, "ADMIN_REQUIRED");
  const id = z.uuid().safeParse(req.nextUrl.searchParams.get("leadId"));
  if (!id.success) return adminError("ID peluang tidak valid.", 400, "INVALID_LEAD");

  const db = createServerSupabase();
  const [lead, workspace] = await Promise.all([
    db.from("leads").select("id,opportunity_stage").eq("id", id.data).maybeSingle(),
    db.from("consultant_workspaces").select("handoff").eq("lead_id", id.data).maybeSingle(),
  ]);
  if (lead.error || workspace.error) return adminError("Serah terima belum dapat dimuat.", 500, "HANDOFF_LOAD_FAILED");
  if (!lead.data) return adminError("Peluang tidak ditemukan.", 404, "LEAD_NOT_FOUND");
  if (lead.data.opportunity_stage !== "won") return adminError("Peluang belum disepakati.", 409, "LEAD_NOT_WON");
  if (!workspace.data?.handoff) return NextResponse.json({ success: true, proposal: null });

  const proposalId = z.uuid().safeParse(workspace.data.handoff.proposalId);
  if (!proposalId.success) return adminError("Proposal serah terima belum tersedia.", 409, "HANDOFF_PROPOSAL_MISSING");
  const { data, error } = await db.from("consultant_proposals").select("id,revision,snapshot")
    .eq("id", proposalId.data).eq("lead_id", id.data).eq("status", "sent").maybeSingle();
  if (error) return adminError("Proposal serah terima belum dapat dimuat.", 500, "HANDOFF_LOAD_FAILED");
  const snapshot = proposalSnapshot.safeParse(data?.snapshot);
  if (!data || !snapshot.success) {
    return adminError("Proposal dari serah terima belum dapat dibaca. Periksa proposal terkirim di Portal Konsultan.", 409, "HANDOFF_PROPOSAL_MISSING");
  }
  const components = snapshot.data.additionalComponents ?? [];
  return NextResponse.json({ success: true, proposal: {
    id: data.id, revision: data.revision, items: snapshot.data.programs,
    delivery: workspace.data.handoff.delivery ?? null,
    outcomes: workspace.data.handoff.outcomes ?? null,
    additionalValueIdr: components.some(item => item.amountIdr == null) ? null
      : components.reduce((sum, item) => sum + (item.amountIdr ?? 0), 0),
  } });
}

export async function POST(req: NextRequest) {
  const admin = await requireAdmin(req);
  if ("error" in admin) return adminError(admin.error || "Akses admin tidak valid.", admin.status, "ADMIN_REQUIRED");

  const parsed = await parseValidatedBody(req, clientHandoffSchema);
  if (parsed.error || !parsed.data) return adminError(parsed.error, 400, "INVALID_CLIENT_HANDOFF");

  const input = parsed.data;
  const db = createServerSupabase();
  const { data, error } = await db.rpc("finalize_client_handoff_with_delivery", {
    p_lead_id: input.leadId,
    p_actor: admin.email,
    p_actor_id: admin.userId,
    p_commercial_owner: input.commercialOwner || admin.email,
    p_delivery_owner: input.deliveryOwner || admin.email,
    p_project_title: input.projectTitle,
    p_kickoff_date: input.kickoffDate || null,
    p_confirmation: input.confirmation || null,
  });

  if (error) {
    const known = phase3RpcError(error.message);
    if (known) return adminError(known.message, known.status, known.code);
    console.error("[client handoff]", error.code, error.message);
    return adminError("Serah terima belum dapat disimpan. Coba lagi.", 500, "CLIENT_HANDOFF_FAILED");
  }

  const result = data as { account?: { id?: string }; project?: { id?: string }; duplicate?: boolean } | null;
  if (!result?.duplicate) await logAdminEvent(db, {
    eventType: "client_handoff_created",
    targetType: "client_account",
    targetId: result?.account?.id || null,
    actor: admin.email,
    payload: { leadId: input.leadId, projectId: result?.project?.id || null },
    message: `Won lead dikonversi menjadi client oleh ${admin.email}.`,
  });

  return NextResponse.json({ success: true, result });
}

export async function PATCH(req: NextRequest) {
  const admin = await requireAdmin(req);
  if ("error" in admin) return adminError(admin.error || "Akses admin tidak valid.", admin.status, "ADMIN_REQUIRED");

  const body = await parseJsonBody(req);
  if (body.error || !body.data) return adminError(body.error || "Payload tidak valid.", 400, "INVALID_PHASE3_UPDATE");
  const action = body.data.action;
  const payload = body.data.payload;
  if ((action !== "account" && action !== "project") || !payload || typeof payload !== "object" || Array.isArray(payload)) {
    return adminError("Action atau payload Fase 3 tidak valid.", 400, "INVALID_PHASE3_UPDATE");
  }

  const db = createServerSupabase();
  if (action === "account") {
    const parsed = clientAccountUpdateSchema.safeParse(payload);
    if (!parsed.success) return adminError(parsed.error.issues[0]?.message || "Payload account tidak valid.", 400, "INVALID_CLIENT_ACCOUNT_UPDATE");
    const input = parsed.data;
    const { data, error } = await db.rpc("update_client_account", {
      p_client_account_id: input.clientAccountId,
      p_actor: admin.email,
      p_status: input.status,
      p_commercial_owner: input.commercialOwner,
      p_delivery_owner: input.deliveryOwner,
      p_next_review_at: input.nextReviewAt || null,
      p_renewal_date: input.renewalDate || null,
      p_retain_status: input.retainStatus,
      p_notes: input.notes || null,
      p_change_reason: input.changeReason || null,
    });
    if (error) {
      const known = phase3RpcError(error.message);
      if (known) return adminError(known.message, known.status, known.code);
      return adminError(error.message, 500, "CLIENT_ACCOUNT_UPDATE_FAILED");
    }
    return NextResponse.json({ success: true, account: data });
  }

  const parsed = deliveryProjectUpdateSchema.safeParse(payload);
  if (!parsed.success) return adminError(parsed.error.issues[0]?.message || "Payload delivery tidak valid.", 400, "INVALID_DELIVERY_UPDATE");
  const input = parsed.data;
  const { data, error } = await db.rpc("update_delivery_project_with_review", {
    p_project_id: input.projectId,
    p_actor: admin.email,
    p_delivery_stage: input.deliveryStage,
    p_delivery_owner: input.deliveryOwner || null,
    p_start_date: input.startDate || null,
    p_end_date: input.endDate || null,
    p_delivery_goal: input.deliveryGoal || null,
    p_success_metrics: input.successMetrics,
    p_confirm_kickoff: input.confirmKickoff ?? false,
    p_risk_level: input.riskLevel,
    p_risk_summary: input.riskSummary || null,
    p_note: input.note || null,
  });
  if (error) {
    const known = phase3RpcError(error.message);
    if (known) return adminError(known.message, known.status, known.code);
    return adminError(error.message, 500, "DELIVERY_PROJECT_UPDATE_FAILED");
  }
  return NextResponse.json({ success: true, project: data });
}
