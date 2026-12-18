import { NextRequest, NextResponse } from "next/server";
import { createServerSupabase } from "@/lib/supabase";
import { enforceRateLimit } from "@/lib/rate-limit";
import { isTeamDiagnosisPath, teamProgressEvent, teamProgressEventId, teamProgressSchema } from "@/lib/outbound-diagnosis-progress";

type LinkedClick = {
  outbound_campaign_links: {
    source_id: string; campaign_id: string; prospect_id: string | null; is_test: boolean; destination_path: string;
  } | null;
};

export async function POST(req: NextRequest) {
  const parsed = teamProgressSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Progres diagnosis tidak valid." }, { status: 400 });
  const progress = parsed.data;
  const rateLimited = await enforceRateLimit(req, "outbound-diagnosis-progress", 450, 3600);
  if (rateLimited) return rateLimited;

  const db = createServerSupabase();
  const { data, error } = await db.from("outbound_campaign_clicks")
    .select("outbound_campaign_links(source_id,campaign_id,prospect_id,is_test,destination_path)")
    .eq("journey_id", progress.journeyId)
    .gte("clicked_at", new Date(Date.now() - 30 * 86_400_000).toISOString())
    .limit(1).maybeSingle<LinkedClick>();
  if (error) return NextResponse.json({ error: "Progres belum dapat disimpan." }, { status: 503 });
  const link = data?.outbound_campaign_links;
  if (!link || link.is_test || !link.prospect_id || !isTeamDiagnosisPath(link.destination_path)) {
    return new NextResponse(null, { status: 204, headers: { "Cache-Control": "no-store" } });
  }

  const saved = await db.from("acquisition_events").upsert({
    id: teamProgressEventId(progress), source_id: link.source_id, campaign_id: link.campaign_id, prospect_id: link.prospect_id,
    event_type: teamProgressEvent, actor: "public:outbound-diagnosis",
    metadata: progress,
  }, { onConflict: "id", ignoreDuplicates: true });
  if (saved.error) return NextResponse.json({ error: "Progres belum dapat disimpan." }, { status: 503 });
  return new NextResponse(null, { status: 204, headers: { "Cache-Control": "no-store" } });
}
