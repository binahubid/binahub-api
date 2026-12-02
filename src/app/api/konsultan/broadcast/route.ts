import type { NextRequest } from "next/server";
import { z } from "zod";
import { broadcastConfigured, destinations, sendBroadcastMessage, steps } from "@/lib/consultant/broadcast";
import { consultantBody, consultantFailure, ConsultantError, consultantJson, consultantRPC, requireConsultant } from "@/lib/consultant/http";
import { createServerSupabase } from "@/lib/supabase";
import { enforceRateLimit } from "@/lib/rate-limit";

const page = z.coerce.number().int().min(0).max(10000);
const input = z.discriminatedUnion("action", [
  z.object({ action: z.literal("draft"), id: z.uuid(), title: z.string().trim().min(1).max(150),
    destination: z.enum(["recommendation", "team_diagnosis", "individual_diagnosis", "inquiry"]), steps }),
  z.object({ action: z.literal("schedule"), id: z.uuid(), recipients: z.array(z.uuid()).min(1).max(500).nullable() }),
  z.object({ action: z.literal("pause"), id: z.uuid() }),
  z.object({ action: z.literal("resume"), id: z.uuid() }),
  z.object({ action: z.literal("reschedule"), id: z.uuid(), step: z.number().int().min(0).max(3), dueAt: z.iso.datetime({ offset: true }) }),
  z.object({ action: z.literal("stop"), id: z.uuid(), prospectId: z.uuid() }),
  z.object({ action: z.literal("test"), id: z.uuid(), step: z.number().int().min(0).max(3), key: z.uuid() }),
]);
type Sender = { name: string; email: string; code: string };
const isSchedulerReady = () => consultantRPC<boolean>("consultant_broadcast_scheduler_ready").catch(() => false);

export async function GET(request: NextRequest) {
  try {
    const actor = await requireConsultant(request);
    const params = request.nextUrl.searchParams;
    const all = params.get("scope") === "admin";
    if (all && !actor.isAdmin) throw new ConsultantError("CONSULTANT_ADMIN_REQUIRED", 403);
    const owner = all ? null : actor.id;
    const offset = page.parse(params.get("page") ?? 0);
    const id = params.get("id");
    if (id) {
      const results = await consultantRPC("consultant_campaign_results", {
        p_owner: owner, p_campaign: z.uuid().parse(id), p_page: offset,
      });
      return consultantJson({ success: true, results });
    }
    const [campaigns, sender, eligible, schedulerReady] = await Promise.all([
      consultantRPC("consultant_campaign_list", { p_owner: owner, p_page: offset }),
      all ? Promise.resolve([]) : consultantRPC<Sender[]>("consultant_send_profile", { p_owner: owner }),
      all ? Promise.resolve(0) : consultantRPC<number>("consultant_broadcast_audience", { p_owner: owner }),
      isSchedulerReady(),
    ]);
    return consultantJson({ success: true, configured: broadcastConfigured() && schedulerReady, campaigns, eligible, sender: sender[0] ?? null });
  } catch (error) {
    return consultantFailure(error);
  }
}

export async function POST(request: NextRequest) {
  try {
    const actor = await requireConsultant(request);
    const command = input.parse(await consultantBody(request));
    const db = createServerSupabase();
    if (command.action === "draft") {
      const patch = { title: command.title, destination: command.destination, steps: command.steps };
      const insert = await db.from("consultant_campaigns").upsert({
        id: command.id, owner_id: actor.id, ...patch,
      }, { onConflict: "id", ignoreDuplicates: true });
      if (insert.error) throw insert.error;
      const { data, error } = await db.from("consultant_campaigns").update(patch)
        .eq("id", command.id).eq("owner_id", actor.id).eq("status", "draft").select("id").maybeSingle();
      if (error) throw error;
      if (!data) throw new ConsultantError("CONSULTANT_CONFLICT", 409);
      return consultantJson({ success: true });
    }

    if (command.action === "schedule") {
      if (!broadcastConfigured() || !await isSchedulerReady()) throw new ConsultantError("CONSULTANT_EMAIL_SETUP", 503);
      const queued = await consultantRPC("consultant_schedule_campaign", {
        p_owner: actor.id, p_campaign: command.id, p_ids: command.recipients,
      });
      return consultantJson({ success: true, queued });
    }

    if (command.action === "reschedule") {
      const updated = await consultantRPC("reschedule_consultant_campaign_step", {
        p_owner: actor.id, p_campaign: command.id, p_step: command.step, p_due: command.dueAt,
      });
      return consultantJson({ success: true, updated });
    }

    let query = db.from("consultant_campaigns").select("id,owner_id,destination,status,steps").eq("id", command.id);
    if (!actor.isAdmin || command.action === "test" || command.action === "resume") query = query.eq("owner_id", actor.id);
    const { data: campaign, error: campaignError } = await query.maybeSingle();
    if (campaignError) throw campaignError;
    if (!campaign) throw new ConsultantError("CONSULTANT_NOT_FOUND", 404);

    if (command.action === "test") {
      if (!broadcastConfigured()) throw new ConsultantError("CONSULTANT_EMAIL_SETUP", 503);
      const limited = await enforceRateLimit(request, "consultant-broadcast-test", 8, 3600);
      if (limited) return limited;
      const [sender] = await consultantRPC<Sender[]>("consultant_send_profile", { p_owner: actor.id });
      if (!sender) throw new ConsultantError("CONSULTANT_REFERRAL_REQUIRED", 409);
      const message = steps.parse(campaign.steps).find(step => step.step === command.step);
      if (!message) throw new ConsultantError("CONSULTANT_INVALID", 400);
      const link = new URL(destinations[campaign.destination as keyof typeof destinations]);
      link.searchParams.set("ref", sender.code);
      const result = await sendBroadcastMessage({
        email: sender.email, sender: sender.name, replyTo: sender.email, message, link: link.toString(),
        idempotencyKey: "consultant-campaign-test/" + command.key, test: true,
      });
      if (!result.data?.id) throw new ConsultantError("CONSULTANT_EMAIL_SETUP", 503);
    } else if (command.action === "stop") {
      await consultantRPC("record_consultant_campaign_reply", {
        p_actor: actor.id, p_campaign: campaign.id, p_prospect: command.prospectId,
      });
    } else {
      const pause = command.action === "pause";
      const { error, data } = await db.from("consultant_campaigns").update({ status: pause ? "paused" : "scheduled" })
        .eq("id", campaign.id).eq("status", pause ? "scheduled" : "paused").select("id").maybeSingle();
      if (error) throw error;
      if (!data) throw new ConsultantError("CONSULTANT_CONFLICT", 409);
    }
    return consultantJson({ success: true });
  } catch (error) {
    return consultantFailure(error);
  }
}
