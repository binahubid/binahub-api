import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { adminError } from "@/lib/admin-api";
import { requireAdmin } from "@/lib/admin-auth";
import { createServerSupabase } from "@/lib/supabase";
import { outboundMetricEvents, outboundMetricsPeriod, summarizeOutboundEmail, type OutboundMetricDelivery } from "@/lib/outbound-email-metrics";

export const maxDuration = 60;

const request = z.object({
  campaignId: z.string().uuid().optional(),
  days: z.enum(["7", "14", "30", "90"]).default("14"),
});
const pageSize = 500;
const idsPerQuery = 75;

async function readPages<T>(query: (start: number, end: number) => PromiseLike<{ data: T[] | null; error: { message: string } | null }>) {
  const rows: T[] = [];
  for (let start = 0; ; start += pageSize) {
    const { data, error } = await query(start, start + pageSize - 1);
    if (error) throw new Error(error.message);
    rows.push(...(data ?? []));
    if (!data || data.length < pageSize) return rows;
  }
}

async function loadEngagement(db: ReturnType<typeof createServerSupabase>, deliveries: OutboundMetricDelivery[], asOf: string) {
  const events = new Map<string, Set<string>>();
  const links = new Set<string>();
  const accepted = deliveries.filter((delivery) => delivery.status === "sent");
  for (let start = 0; start < accepted.length; start += idsPerQuery) {
    const batch = accepted.slice(start, start + idsPerQuery);
    const providerIds = batch.flatMap(({ provider_email_id }) => provider_email_id ? [provider_email_id] : []);
    const linkIds = batch.flatMap(({ link_id }) => link_id ? [link_id] : []);
    const [providerRows, clickRows] = await Promise.all([
      providerIds.length ? readPages<{ email_id: string; event_type: string }>((from, to) =>
        db.from("email_delivery_events").select("email_id,event_type")
          .eq("provider", "resend").in("email_id", providerIds).in("event_type", outboundMetricEvents)
          .lte("received_at", asOf).order("id").range(from, to)) : [],
      linkIds.length ? readPages<{ link_id: string }>((from, to) =>
        db.from("outbound_campaign_clicks").select("link_id").in("link_id", linkIds)
          .lte("clicked_at", asOf).order("link_id").order("journey_id").range(from, to)) : [],
    ]);
    for (const row of providerRows) {
      const types = events.get(row.email_id) ?? new Set<string>();
      types.add(row.event_type);
      events.set(row.email_id, types);
    }
    for (const row of clickRows) links.add(row.link_id);
  }
  return { events, links };
}

export async function GET(req: NextRequest) {
  const admin = await requireAdmin(req);
  if ("error" in admin) return adminError(admin.error || "Akses admin tidak valid.", admin.status, "ADMIN_REQUIRED");
  const parsed = request.safeParse({
    campaignId: req.nextUrl.searchParams.get("campaignId") ?? undefined,
    days: req.nextUrl.searchParams.get("days") ?? undefined,
  });
  if (!parsed.success) return adminError("Periksa kampanye dan periode analitik.", 400, "INVALID_OUTBOUND_ANALYTICS_FILTERS");

  const db = createServerSupabase();
  const { campaignId, days } = parsed.data;
  const { since, asOf, dates } = outboundMetricsPeriod(new Date(), Number(days));
  try {
    const deliveries = await readPages<OutboundMetricDelivery>((from, to) => {
      const query = db.from("outbound_email_deliveries")
        .select("id,campaign_id,provider_email_id,link_id,status,created_at,updated_at")
        .eq("kind", "initial")
        .or(`and(status.eq.sent,updated_at.gte.${since},updated_at.lte.${asOf}),and(status.neq.sent,created_at.gte.${since},created_at.lte.${asOf})`);
      if (campaignId) query.eq("campaign_id", campaignId);
      return query.order("id").range(from, to);
    });
    const { events, links } = await loadEngagement(db, deliveries, asOf);
    return NextResponse.json(
      { ...summarizeOutboundEmail(dates, deliveries, events, links), asOf },
      { headers: { "Cache-Control": "private, no-store" } },
    );
  } catch {
    return adminError("Analitik Outbound belum dapat dimuat. Coba perbarui lagi.", 503, "OUTBOUND_ANALYTICS_LOAD_FAILED");
  }
}
