import type { NextRequest } from "next/server";
import { hasReportWorkerAuthorization } from "@/lib/scheduler-authorization";
import { processConsultantCampaigns } from "@/lib/consultant/broadcast";
import { consultantJson } from "@/lib/consultant/http";

export const runtime = "nodejs";
export const maxDuration = 120;

export async function POST(request: NextRequest) {
  if (!hasReportWorkerAuthorization(request.headers.get("authorization"))) {
    return consultantJson({ success: false }, 401);
  }
  try {
    return consultantJson({ success: true, ...await processConsultantCampaigns() });
  } catch {
    return consultantJson({ success: false, error: "Antrean broadcast belum dapat diproses." }, 503);
  }
}
