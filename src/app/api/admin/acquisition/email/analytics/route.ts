import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { adminError } from "@/lib/admin-api";
import { requireAdmin } from "@/lib/admin-auth";
import { createServerSupabase } from "@/lib/supabase";
import { outboundMetricEvents, outboundMetricsPeriod, readOutboundPages as readPages, summarizeOutboundEmail, type OutboundMetricDelivery } from "@/lib/outbound-email-metrics";

export const maxDuration = 60;

const request = z.object({
  campaignId: z.string().uuid().optional(),
  days: z.enum(["7", "14", "30", "90"]).default("14"),
  sender: z.enum(["all", "binahub", "consultant"]).default("binahub"),
  step: z.coerce.number().int().min(0).max(3).optional(),
  listCampaigns: z.enum(["1"]).optional(),
});
const idsPerQuery = 75;

async function loadEngagement(db: ReturnType<typeof createServerSupabase>, deliveries: OutboundMetricDelivery[], asOf: string) {
  const events = new Map<string, Set<string>>();
  const links = new Set<string>();
  const accepted = deliveries.filter((delivery) => delivery.status === "sent");
  for (let start = 0; start < accepted.length; start += idsPerQuery) {
    const batch = accepted.slice(start, start + idsPerQuery);
    const providerIds = batch.flatMap(({ providerEmailId }) => providerEmailId ? [providerEmailId] : []);
    const linkIds = batch.flatMap(({ linkId }) => linkId ? [linkId] : []);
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

type DeliveryRow = { campaign_id: string; provider_email_id: string | null; status: string };
type OutboundRow = DeliveryRow & {
  link_id: string | null; created_at: string; updated_at: string; acquisition_campaigns: { name: string } | null;
};
type ConsultantRow = DeliveryRow & {
  step: number; due_at: string; sent_at: string | null; consultant_campaigns: { title: string } | null;
};

async function loadOutbound(db: ReturnType<typeof createServerSupabase>, campaignId: string | undefined, since: string, asOf: string): Promise<OutboundMetricDelivery[]> {
  const rows = await readPages<OutboundRow>((from, to) => {
    const query = db.from("outbound_email_deliveries")
      .select("campaign_id,provider_email_id,link_id,status,created_at,updated_at,acquisition_campaigns(name)")
      .eq("kind", "initial")
      .or(`and(status.eq.sent,updated_at.gte.${since},updated_at.lte.${asOf}),and(status.neq.sent,created_at.gte.${since},created_at.lte.${asOf})`);
    if (campaignId) query.eq("campaign_id", campaignId);
    return query.order("id").range(from, to).returns<OutboundRow[]>();
  });
  return rows.map((row) => ({
    campaignId: row.campaign_id, campaignName: row.acquisition_campaigns?.name ?? "Kampanye arsip",
    sender: "binahub", step: 0, providerEmailId: row.provider_email_id, linkId: row.link_id,
    status: row.status, occurredAt: row.status === "sent" ? row.updated_at : row.created_at,
  }));
}

async function loadConsultant(db: ReturnType<typeof createServerSupabase>, campaignId: string | undefined, step: number | undefined,
  { since, until, asOf }: ReturnType<typeof outboundMetricsPeriod>): Promise<OutboundMetricDelivery[]> {
  const rows = await readPages<ConsultantRow>((from, to) => {
    const query = db.from("consultant_campaign_deliveries")
      .select("campaign_id,provider_email_id,status,step,due_at,sent_at,consultant_campaigns(title)")
      .neq("status", "canceled")
      .or(`and(status.eq.sent,sent_at.gte.${since},sent_at.lte.${asOf}),and(status.neq.sent,due_at.gte.${since},due_at.lt.${until})`);
    if (campaignId) query.eq("campaign_id", campaignId);
    if (step !== undefined) query.eq("step", step);
    return query.order("id").range(from, to).returns<ConsultantRow[]>();
  });
  return rows.map((row) => ({
    campaignId: row.campaign_id, campaignName: row.consultant_campaigns?.title ?? "Kampanye arsip",
    sender: "consultant", step: row.step, providerEmailId: row.provider_email_id, linkId: null,
    status: row.status, occurredAt: row.sent_at ?? row.due_at,
  }));
}

export async function GET(req: NextRequest) {
  const admin = await requireAdmin(req);
  if ("error" in admin) return adminError(admin.error || "Akses admin tidak valid.", admin.status, "ADMIN_REQUIRED");
  const parsed = request.safeParse({
    campaignId: req.nextUrl.searchParams.get("campaignId") ?? undefined,
    days: req.nextUrl.searchParams.get("days") ?? undefined,
    sender: req.nextUrl.searchParams.get("sender") ?? undefined,
    step: req.nextUrl.searchParams.get("step") ?? undefined,
    listCampaigns: req.nextUrl.searchParams.get("listCampaigns") ?? undefined,
  });
  if (!parsed.success) return adminError("Periksa kampanye dan periode analitik.", 400, "INVALID_OUTBOUND_ANALYTICS_FILTERS");

  const { campaignId, days, sender, step, listCampaigns } = parsed.data;
  const period = outboundMetricsPeriod(new Date(), Number(days));
  const { since, asOf, dates } = period;
  try {
    const db = createServerSupabase();
    const [outbound, consultant, availableCampaigns] = await Promise.all([
      sender !== "consultant" && (step === undefined || step === 0) ? loadOutbound(db, campaignId, since, asOf) : [],
      sender !== "binahub" ? loadConsultant(db, campaignId, step, period) : [],
      listCampaigns ? readPages<{ id: string; name: string }>((from, to) =>
        db.from("acquisition_campaigns").select("id,name,acquisition_sources!inner(channel)")
          .eq("channel", "email").eq("acquisition_sources.channel", "outbound")
          .order("name").order("id").range(from, to)) : undefined,
    ]);
    const deliveries = [...outbound, ...consultant];
    const { events, links } = await loadEngagement(db, deliveries, asOf);
    return NextResponse.json(
      { ...summarizeOutboundEmail(dates, deliveries, events, links), asOf, availableCampaigns },
      { headers: { "Cache-Control": "private, no-store" } },
    );
  } catch {
    return adminError("Analitik Outbound belum dapat dimuat. Coba perbarui lagi.", 503, "OUTBOUND_ANALYTICS_LOAD_FAILED");
  }
}
