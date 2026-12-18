import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { adminError } from "@/lib/admin-api";
import { requireAdmin } from "@/lib/admin-auth";
import { createServerSupabase } from "@/lib/supabase";
import { mergeTeamProgress, teamProgressEvent, teamProgressSchema, type TeamProgressActivity } from "@/lib/outbound-diagnosis-progress";
import { outboundMetricsPeriod, readOutboundPages } from "@/lib/outbound-email-metrics";

export const maxDuration = 60;

const input = z.object({
  campaignId: z.string().uuid().optional(),
  days: z.enum(["7", "14", "30", "90"]).default("30"),
  stage: z.enum(["all", "no_click", "clicked", "opened", "questions", "context", "organization", "contact", "submitted"]).default("all"),
  page: z.coerce.number().int().min(1).default(1),
});
type Db = ReturnType<typeof createServerSupabase>;
type Delivery = { id: string; link_id: string; campaign_id: string; acquisition_campaigns: { name: string } | null };
type Click = { link_id: string; journey_id: string; clicked_at: string };
type ProgressRow = { metadata: unknown; created_at: string };
type JourneyRow = { journey_id: string; event_type: string; created_at: string };
type SubmittedAssessment = { journey_id: string; created_at: string };
type Recipient = { id: string; name: string; email: string; company: string | null };
const queryBatch = 75;
const pageSize = 25;
const notClicked = { stage: "no_click", answered: null, at: null } satisfies TeamProgressActivity;

async function loadProgress(db: Db, deliveries: Delivery[], since: string) {
  const byLink = new Map<string, TeamProgressActivity>();
  for (let offset = 0; offset < deliveries.length; offset += queryBatch) {
    const batch = deliveries.slice(offset, offset + queryBatch);
    const campaignIds = [...new Set(batch.map(row => row.campaign_id))];
    const clicks = await readOutboundPages<Click>((from, to) =>
      db.from("outbound_campaign_clicks").select("link_id,journey_id,clicked_at")
        .in("link_id", batch.map(row => row.link_id)).order("link_id").order("journey_id").range(from, to));
    const byJourney = new Map(clicks.map(click => [click.journey_id, click.link_id]));
    for (const click of clicks) {
      byLink.set(click.link_id, mergeTeamProgress(byLink.get(click.link_id), { stage: "clicked", answered: null, at: click.clicked_at }));
    }
    const journeyIds = [...byJourney.keys()];
    for (let index = 0; index < journeyIds.length; index += queryBatch) {
      const ids = journeyIds.slice(index, index + queryBatch);
      const [events, outcomes] = await Promise.all([
        readOutboundPages<ProgressRow>((from, to) =>
          db.from("acquisition_events").select("metadata,created_at")
            .in("campaign_id", campaignIds).eq("event_type", teamProgressEvent)
            .in("metadata->>journeyId", ids).order("id").range(from, to)),
        readOutboundPages<JourneyRow>((from, to) =>
          db.from("inbound_journey_events").select("journey_id,event_type,created_at")
            .in("journey_id", ids).in("event_type", ["assessment_started", "assessment_submitted"])
            .in("route_path", ["/insight", "/en/insight"]).order("id").range(from, to)),
      ]);
      for (const event of events) {
        const parsed = teamProgressSchema.safeParse(event.metadata);
        if (!parsed.success) continue;
        const { journeyId, stage, answered } = parsed.data;
        const linkId = byJourney.get(journeyId);
        if (linkId) byLink.set(linkId, mergeTeamProgress(byLink.get(linkId), {
          stage: stage === "questions" && answered === 0 ? "opened" : stage, answered, at: event.created_at,
        }));
      }
      for (const outcome of outcomes) {
        const linkId = byJourney.get(outcome.journey_id);
        if (!linkId) continue;
        const submitted = outcome.event_type === "assessment_submitted";
        byLink.set(linkId, mergeTeamProgress(byLink.get(linkId), {
          stage: submitted ? "submitted" : "opened", answered: submitted ? 49 : null, at: outcome.created_at,
        }));
      }
      const confirmed = new Set(outcomes.filter(row => row.event_type === "assessment_submitted").map(row => row.journey_id));
      const unchecked = ids.filter(id => !confirmed.has(id));
      if (!unchecked.length) continue;
      // The form stores the journey ID in the same write as the assessment.
      // This covers submissions whose separate attribution task did not finish.
      const submissions = await readOutboundPages<SubmittedAssessment>((from, to) =>
        db.from("assessments").select("journey_id:form_data->>journeyId,created_at")
          .gte("created_at", since).in("form_data->>journeyId", unchecked).order("id").range(from, to)
          .returns<SubmittedAssessment[]>());
      for (const submission of submissions) {
        const linkId = byJourney.get(submission.journey_id);
        if (linkId) byLink.set(linkId, mergeTeamProgress(byLink.get(linkId), {
          stage: "submitted", answered: 49, at: submission.created_at,
        }));
      }
    }
  }
  return byLink;
}

export async function GET(req: NextRequest) {
  const admin = await requireAdmin(req);
  if ("error" in admin) return adminError(admin.error || "Akses admin tidak valid.", admin.status, "ADMIN_REQUIRED");
  const params = input.safeParse(Object.fromEntries(req.nextUrl.searchParams));
  if (!params.success) return adminError("Periksa filter progres diagnosis.", 400, "INVALID_OUTBOUND_PROGRESS_FILTERS");

  try {
    const db = createServerSupabase();
    const { campaignId, days, page, stage } = params.data;
    const { since, asOf } = outboundMetricsPeriod(new Date(), Number(days));
    const deliveries = await readOutboundPages<Delivery>((from, to) => {
      const query = db.from("outbound_email_deliveries")
        .select("id,link_id,campaign_id,acquisition_campaigns(name),outbound_campaign_links!inner(destination_path,is_test)")
        .eq("kind", "initial").eq("status", "sent").gte("updated_at", since).lte("updated_at", asOf)
        .eq("outbound_campaign_links.is_test", false).in("outbound_campaign_links.destination_path", ["/insight", "/en/insight"]);
      if (campaignId) query.eq("campaign_id", campaignId);
      return query.order("updated_at", { ascending: false }).order("id").range(from, to).returns<Delivery[]>();
    });
    const progress = await loadProgress(db, deliveries, since);
    const tracked = deliveries.map(delivery => ({ delivery, activity: progress.get(delivery.link_id) ?? notClicked }));
    const counts = {
      sent: tracked.length,
      clicked: progress.size,
      opened: tracked.filter(({ activity }) => activity.stage !== "clicked" && activity.stage !== "no_click").length,
      answered: tracked.filter(({ activity }) => (activity.answered ?? 0) > 0).length,
      submitted: tracked.filter(({ activity }) => activity.stage === "submitted").length,
    };
    const visible = tracked.filter(({ activity }) => stage === "all" || activity.stage === stage)
      .sort((a, b) => (b.activity.at ?? "").localeCompare(a.activity.at ?? ""));
    const selected = visible.slice((page - 1) * pageSize, page * pageSize);
    const recipients = selected.length ? await db.from("outbound_email_deliveries").select("id,name,email,company")
      .in("id", selected.map(({ delivery }) => delivery.id)).returns<Recipient[]>() : { data: [], error: null };
    if (recipients.error) throw recipients.error;
    const byId = new Map((recipients.data ?? []).map(row => [row.id, row]));
    const rows = selected.flatMap(({ delivery, activity }) => {
      const recipient = byId.get(delivery.id);
      return recipient ? [{ ...recipient, campaignName: delivery.acquisition_campaigns?.name ?? "Kampanye arsip", ...activity }] : [];
    });
    return NextResponse.json({ counts, rows, total: visible.length, page, pageSize }, { headers: { "Cache-Control": "private, no-store" } });
  } catch {
    return adminError("Progres diagnosis belum dapat dimuat. Coba perbarui lagi.", 503, "OUTBOUND_DIAGNOSIS_PROGRESS_UNAVAILABLE");
  }
}
