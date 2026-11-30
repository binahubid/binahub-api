import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { adminError, parseValidatedBody } from "@/lib/admin-api";
import { requireAdmin } from "@/lib/admin-auth";
import { createServerSupabase } from "@/lib/supabase";

const schema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("create"), name: z.string().trim().min(3).max(150), apollo: z.uuid(), sellbird: z.uuid() }).strict(),
  z.object({ action: z.literal("outcome"), comparisonId: z.uuid(), deliveryId: z.uuid(), positiveReply: z.boolean(), meetingBooked: z.boolean() }).strict(),
  z.object({ action: z.literal("effort"), comparisonId: z.uuid(), campaignId: z.uuid(),
    researchMinutes: z.number().int().min(0).max(1_000_000).nullable(),
    costIdr: z.number().int().min(0).max(1_000_000_000_000).nullable() }).strict(),
]);

const noStore = { headers: { "Cache-Control": "no-store" } };

export async function GET(req: NextRequest) {
  const admin = await requireAdmin(req);
  if ("error" in admin) return adminError(admin.error || "Akses admin tidak valid.", admin.status, "ADMIN_REQUIRED");
  const id = req.nextUrl.searchParams.get("id");
  if (id && !z.uuid().safeParse(id).success) return adminError("Pilih perbandingan yang valid.", 400, "INVALID_COMPARISON");

  const db = createServerSupabase();
  const [comparisons, members] = await Promise.all([
    db.from("outbound_source_comparisons").select("id,name").order("created_at", { ascending: false }),
    db.from("outbound_source_comparison_campaigns").select("campaign_id"),
  ]);
  if (comparisons.error?.code === "PGRST205" || comparisons.error?.code === "42P01") {
    return adminError("Perbandingan sumber belum tersedia. Jalankan migration SQL 0099.", 503, "COMPARISON_SCHEMA_REQUIRED");
  }
  if (comparisons.error || members.error) return adminError("Daftar perbandingan belum bisa dimuat.", 503, "COMPARISON_LOAD_FAILED");

  const selectedId = id || comparisons.data[0]?.id;
  if (selectedId && !comparisons.data.some((item) => item.id === selectedId)) {
    return adminError("Perbandingan tidak ditemukan.", 404, "COMPARISON_NOT_FOUND");
  }
  const summary = selectedId
    ? await db.rpc("outbound_source_comparison_summary", { p_comparison: selectedId })
    : { data: null, error: null };
  if (summary.error) return adminError("Ringkasan perbandingan belum bisa dimuat.", 503, "COMPARISON_SUMMARY_FAILED");

  return NextResponse.json({
    success: true, comparisons: comparisons.data, selectedId: selectedId ?? null,
    usedCampaignIds: members.data.map((member) => member.campaign_id), summary: summary.data,
  }, noStore);
}

export async function POST(req: NextRequest) {
  const admin = await requireAdmin(req);
  if ("error" in admin) return adminError(admin.error || "Akses admin tidak valid.", admin.status, "ADMIN_REQUIRED");
  const parsed = await parseValidatedBody(req, schema);
  if (parsed.error || !parsed.data) return adminError(parsed.error, 400, "INVALID_COMPARISON_ACTION");
  const input = parsed.data;
  const db = createServerSupabase();

  if (input.action === "create") {
    const result = await db.rpc("create_outbound_source_comparison", {
      p_name: input.name, p_apollo: input.apollo, p_sellbird: input.sellbird, p_actor: admin.email,
    });
    if (result.error) {
      const messages: Record<string, string> = {
        OUTBOUND_COMPARISON_DISTINCT_CAMPAIGNS: "Pilih dua kampanye yang berbeda.",
        OUTBOUND_COMPARISON_CAMPAIGNS_NOT_READY: "Pilih dua kampanye email berstatus Disetujui atau Aktif.",
        OUTBOUND_COMPARISON_CAMPAIGN_IN_USE: "Salah satu kampanye sudah masuk perbandingan lain.",
        OUTBOUND_COMPARISON_ALREADY_QUEUED: "Pilih kampanye sebelum email pertama masuk antrean. Email uji tetap boleh dikirim lebih dulu.",
      };
      const message = messages[result.error.message];
      return adminError(message || "Perbandingan belum bisa dibuat.", message ? 409 : 503, "COMPARISON_CREATE_FAILED");
    }
    return NextResponse.json({ success: true, id: result.data }, { status: 201 });
  }

  const result = input.action === "outcome"
    ? await db.from("outbound_email_deliveries").update({
      positive_reply: input.positiveReply, meeting_booked: input.meetingBooked,
      outcome_recorded_at: new Date().toISOString(), outcome_recorded_by: admin.email,
    }).eq("id", input.deliveryId).eq("comparison_id", input.comparisonId).eq("kind", "initial").eq("status", "sent").select("id").maybeSingle()
    : await db.from("outbound_source_comparison_campaigns").update({
      research_minutes: input.researchMinutes, cost_idr: input.costIdr,
    }).eq("campaign_id", input.campaignId).eq("comparison_id", input.comparisonId).select("campaign_id").maybeSingle();

  if (result.error) return adminError("Perubahan belum tersimpan.", 503, "COMPARISON_SAVE_FAILED");
  if (!result.data) return adminError("Data tidak tersedia di perbandingan ini.", 404, "COMPARISON_RECORD_NOT_FOUND");
  return NextResponse.json({ success: true }, noStore);
}
