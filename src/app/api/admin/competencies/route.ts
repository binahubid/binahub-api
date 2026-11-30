import { NextRequest, NextResponse } from "next/server";
import { adminError } from "@/lib/admin-api";
import { requireAdmin } from "@/lib/admin-auth";
import { createServerSupabase } from "@/lib/supabase";
import { SIGNATURE_COMPETENCY_FRAMEWORK } from "@/lib/spin/catalog";

const LEGACY_FRAMEWORK_ID = "signature-2026-competency-v1";
const privateHeaders = { "Cache-Control": "private, no-store" };

// Read-only foundation. Nothing here activates competency scoring or recommendations.
export async function GET(req: NextRequest) {
  const admin = await requireAdmin(req);
  if ("error" in admin) return adminError(admin.error || "Akses admin tidak valid.", admin.status, "ADMIN_REQUIRED");

  try {
    const db = createServerSupabase();
    const columns = "id,source_file,source_sha256,measurement_status";
    let framework = await db.from("competency_frameworks").select(columns)
      .eq("id", SIGNATURE_COMPETENCY_FRAMEWORK).maybeSingle();
    if (!framework.error && !framework.data) {
      framework = await db.from("competency_frameworks").select(columns)
        .eq("id", LEGACY_FRAMEWORK_ID).maybeSingle();
    }
    if (framework.error) throw framework.error;
    if (!framework.data) return NextResponse.json({ success: false, code: "COMPETENCY_SETUP_REQUIRED",
      error: "Data kamus kompetensi belum tersedia. Tim teknis perlu memeriksa SQL 63." }, { status: 503, headers: privateHeaders });

    const current = framework.data.id === SIGNATURE_COMPETENCY_FRAMEWORK;
    const dictionaryColumns = "code,name,definition,behavioral_indicators,kpi_source_version,content_status";
    const [competencies, mappings] = await Promise.all([
      db.from("competency_dictionary")
        .select(current ? dictionaryColumns + ",cluster_name" : dictionaryColumns)
        .eq("framework_id", framework.data.id).order(current ? "code" : "name"),
      db.from("catalog_module_competencies")
        .select("module_id,competency_code,role,display_order,source_solution_title,catalog_modules(module_code,active)")
        .eq("framework_id", framework.data.id).order("display_order"),
    ]);
    if (competencies.error || mappings.error) throw competencies.error || mappings.error;

    let individualAvailable=false;
    try { const ready=await db.rpc('pe_pilot_ready');individualAvailable=!ready.error&&ready.data===true; } catch { /* Older schema keeps the read-only dictionary usable. */ }

    return NextResponse.json({ success: true, framework: framework.data,
      competencies: competencies.data || [], mappings: mappings.data || [],
      // Assessment activation is deliberately a separate release, even after KPI definitions arrive.
      assessmentIntegrationActive: false,
      individualIntegration: { available:individualAvailable, instrument:'BINAINSIGHTS-PE-V1',
        version:'1.0.0-draft.1', freeAreas:['Self-Development','Adaptability','Pressure Management'] },
    }, { headers: privateHeaders });
  } catch (error) {
    if (error && typeof error === "object" && "code" in error
      && ["42P01", "PGRST205", "42703"].includes(String(error.code))) {
      return NextResponse.json({ success: false, code: "COMPETENCY_SETUP_REQUIRED",
        error: "Skema kamus kompetensi belum lengkap. Tim teknis perlu memeriksa SQL 63 dan SQL 100." }, { status: 503, headers: privateHeaders });
    }
    console.error("[admin/competencies] Load failed", error);
    return NextResponse.json({ success: false, code: "COMPETENCY_LOAD_FAILED",
      error: "Kamus kompetensi belum dapat dimuat. Silakan coba lagi." }, { status: 500, headers: privateHeaders });
  }
}
