import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/admin-auth";
import { adminError } from "@/lib/admin-api";
import { createServerSupabase } from "@/lib/supabase";

type Journey = {
  id: string;
  first_attribution: Record<string, unknown>;
  last_attribution: Record<string, unknown>;
  first_channel: string;
  last_channel: string;
  first_landing_path: string | null;
  last_path: string | null;
  first_seen_at: string;
  last_seen_at: string;
};

export async function GET(req: NextRequest) {
  const admin = await requireAdmin(req);
  if ("error" in admin) return adminError(admin.error || "Akses admin tidak valid.", admin.status, "ADMIN_REQUIRED");
  const db = createServerSupabase();
  const campaign = req.nextUrl.searchParams.get("campaign")?.trim();
  if (campaign && campaign.length > 300) return adminError("Kode kampanye terlalu panjang.", 400, "INVALID_CAMPAIGN");
  const pageParam = req.nextUrl.searchParams.get("page") ?? "1";
  const page = Number(pageParam);
  if (!/^\d{1,4}$/.test(pageParam) || page < 1) return adminError("Halaman tidak valid.", 400, "INVALID_PAGE");
  const offset = (page - 1) * 100;
  const journeyQuery = db.from("inbound_journeys")
    .select("id,first_attribution,last_attribution,first_channel,last_channel,first_landing_path,last_path,first_seen_at,last_seen_at")
    .order("last_seen_at", { ascending: false }).order("id", { ascending: false }).range(offset, offset + 100);
  const journeysResult = await (campaign ? journeyQuery.eq("first_attribution->>utmCampaign", campaign) : journeyQuery);
  if (journeysResult.error) {
    if (journeysResult.error.code === "42P01" || journeysResult.error.message.includes("does not exist")) {
      return NextResponse.json({ success: true, phase20Ready: false, summary: null, journeys: [], events: [], links: [], interests: [] }, { headers: { "Cache-Control": "no-store" } });
    }
    return adminError(journeysResult.error.message, 500, "INBOUND_ATTRIBUTION_LOAD_FAILED");
  }
  const resultRows = (journeysResult.data || []) as Journey[];
  const journeys = resultRows.slice(0, 100);
  const journeyIds = journeys.map((journey) => journey.id);
  const [eventsResult, linksResult, interestsResult, conversionsResult] = journeyIds.length ? await Promise.all([
    db.from("inbound_journey_events").select("id,journey_id,event_type,route_path,channel,module_codes,created_at").in("journey_id", journeyIds).order("created_at", { ascending: false }).limit(500),
    db.from("inbound_lead_journeys").select("lead_id,journey_id,link_type,linked_at").in("journey_id", journeyIds).order("linked_at", { ascending: false }).limit(300),
    db.from("inbound_catalog_interests").select("journey_id,module_code,lead_id,first_seen_at,last_seen_at,selected_at,inquiry_submitted_at").in("journey_id", journeyIds).order("last_seen_at", { ascending: false }).limit(300),
    db.rpc("read_inbound_form_conversions", { p_journey_ids: journeyIds }),
  ]) : [{ data: [], error: null }, { data: [], error: null }, { data: [], error: null }, { data: [], error: null }];

  const missing = [journeysResult.error, eventsResult.error, linksResult.error, interestsResult.error]
    .find((error) => error?.code === "42P01" || error?.message?.includes("does not exist"));
  if (missing) return NextResponse.json({ success: true, phase20Ready: false, summary: null, journeys: [], events: [], links: [], interests: [] }, { headers: { "Cache-Control": "no-store" } });
  const missingConversionRpc = ["PGRST202", "42883"].includes(conversionsResult.error?.code ?? "");
  const error = journeysResult.error || eventsResult.error || linksResult.error || interestsResult.error ||
    (missingConversionRpc ? null : conversionsResult.error);
  if (error) return adminError(error.message, 500, "INBOUND_ATTRIBUTION_LOAD_FAILED");

  const events = eventsResult.data || [];
  const links = linksResult.data || [];
  const interests = interestsResult.data || [];
  const channels = journeys.reduce<Record<string, number>>((result, journey) => {
    result[journey.first_channel] = (result[journey.first_channel] || 0) + 1;
    return result;
  }, {});
  const eventCounts = events.reduce<Record<string, number>>((result, event) => {
    result[event.event_type] = (result[event.event_type] || 0) + 1;
    return result;
  }, {});

  return NextResponse.json({
    success: true,
    phase20Ready: true,
    hasNextPage: resultRows.length > journeys.length,
    summary: {
      journeyCount: journeys.length,
      linkedLeadCount: new Set(links.map((link) => link.lead_id)).size,
      catalogInterestCount: interests.length,
      inquiryConversionCount: eventCounts.inquiry_submitted || 0,
      assessmentConversionCount: eventCounts.assessment_submitted || 0,
      channels,
      eventCounts,
    },
    journeys,
    events,
    links,
    interests,
    conversions: missingConversionRpc ? undefined : conversionsResult.data,
  }, { headers: { "Cache-Control": "no-store" } });
}
