import type { NextRequest } from "next/server";
import { z } from "zod";
import { consultantBody, ConsultantError, consultantFailure, consultantJson, consultantRPC, requireConsultant } from "@/lib/consultant/http";
import { createServerSupabase } from "@/lib/supabase";

const daysAllowed = [7, 30, 90] as const;
const scopes = z.enum(["admin","mine"]);
const adsRow = z.object({
  day: z.iso.date(), platform: z.enum(["google","meta","linkedin","tiktok","other"]),
  campaign: z.string().trim().toLowerCase().min(1).max(120).regex(/^[\p{L}\p{N}_ .-]+$/u),
  impressions: z.number().int().nonnegative().max(1e10),
  clicks: z.number().int().nonnegative().max(1e10),
  spend_idr: z.number().nonnegative().max(1e12),
}).refine(row => row.clicks <= row.impressions);

function jakartaDate(date: Date) {
  return new Intl.DateTimeFormat("en-CA", { year: "numeric", month: "2-digit", day: "2-digit", timeZone: "Asia/Jakarta" }).format(date);
}

export async function GET(request: NextRequest) {
  try {
    const actor = await requireConsultant(request);
    const query = request.nextUrl.searchParams;
    const scope = scopes.parse(query.get("scope") ?? "mine");
    if (scope === "admin" && !actor.isAdmin) throw new ConsultantError("CONSULTANT_ADMIN_REQUIRED", 403);
    const days = z.coerce.number().refine(value => daysAllowed.some(day => value === day)).parse(query.get("days") ?? 30);
    const source = z.string().max(120).nullable().parse(query.get("source")) || null;
    const now = Date.parse(jakartaDate(new Date()) + "T00:00:00+07:00");
    const dateBefore = (n: number) => jakartaDate(new Date(now - n * 86400000));
    const load = (from: number, to: number) => consultantRPC("sales_analytics_with_catalog", {
      p_owner: scope === "admin" ? null : actor.id, p_from: dateBefore(from), p_to: dateBefore(to), p_source: source,
    });
    const [current, previous] = await Promise.all([
      load(days - 1, 0),
      query.get("compare") === "1" ? load(days * 2 - 1, days) : Promise.resolve(null),
    ]);
    return consultantJson({ success: true, current, previous, from: dateBefore(days - 1), to: dateBefore(0) });
  } catch (error) {
    return consultantFailure(error);
  }
}

export async function POST(request: NextRequest) {
  try {
    const actor = await requireConsultant(request);
    if (!actor.isAdmin) throw new ConsultantError("CONSULTANT_ADMIN_REQUIRED", 403);
    const { records } = z.object({ records: z.array(adsRow).min(1).max(150) }).parse(await consultantBody(request));
    const entries = new Map(records.map(row => [row.day + "|" + row.platform + "|" + row.campaign, row]));
    if (entries.size !== records.length) throw new ConsultantError("CONSULTANT_DUPLICATE_ADS", 409);
    const { error } = await createServerSupabase().from("sales_ads_daily").upsert(
      records.map(row => ({ ...row, imported_by: actor.id, imported_at: new Date().toISOString() })),
      { onConflict: "day,platform,campaign" },
    );
    if (error) throw error;
    return consultantJson({ success: true, imported: records.length });
  } catch (error) {
    return consultantFailure(error);
  }
}
