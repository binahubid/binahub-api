import type { NextRequest } from "next/server";
import { z } from "zod";
import { consultantBody, consultantFailure, consultantJson, consultantRPC, requireConsultant } from "@/lib/consultant/http";
import { createServerSupabase } from "@/lib/supabase";
import { assertActiveConsultantMembership } from "@/lib/consultant/membership";
import { referralCode } from "@/lib/referrals";

const sharing = z.object({ code: referralCode, enabled: z.boolean() });

function member(actorId: string) {
  return createServerSupabase().from("consultant_members")
    .select("ams_associate_id,email")
    .eq("user_id", actorId).eq("active", true).eq("ams_status", "active")
    .not("agreement_accepted_at", "is", null).maybeSingle();
}

const count = z.number().int().nonnegative();
const dashboard = z.object({
  total: count,
  totals: z.object({ visits: count, incoming: count, verified: count, inProgress: count, successful: count, review: count }),
  records: z.array(z.object({
    id: z.uuid(),
    company: z.string().nullable(),
    stage: z.enum(["incoming", "verified", "in_progress", "won", "completed", "closed"]),
    updatedAt: z.iso.datetime({ offset: true }),
    canShareContact: z.boolean(),
    contact: z.object({ name: z.string().nullable() }).nullable(),
    sources: z.array(z.object({
      channel: z.enum(["recommendation", "team_diagnosis", "individual_diagnosis", "inquiry", "booking"]),
    })),
  })).max(5),
});

export async function GET(request: NextRequest) {
  try {
    const actor = await requireConsultant(request);
    const page = z.coerce.number().int().min(0).max(499).parse(request.nextUrl.searchParams.get("page") ?? 0);
    const { data, error } = await member(actor.id);
    if (error) throw error;
    if (!data?.ams_associate_id) return consultantJson({ success: true, connected: false });

    const includeShare = request.nextUrl.searchParams.get("share") === "1";
    const [raw, sender] = await Promise.all([
      consultantRPC("referral_dashboard", {
        p_associate: data.ams_associate_id, p_admin: false, p_status: null, p_source: null,
        p_owner: null, p_offset: page * 5, p_limit: 5,
      }),
      includeShare ? consultantRPC<{ code: string }[]>("consultant_send_profile", { p_owner: actor.id }) : Promise.resolve([]),
    ]);
    const result = dashboard.parse(raw);
    const activeCode = referralCode.safeParse(sender[0]?.code);
    const visible = result.records.filter(record => record.canShareContact).map(record => record.id);
    const links = visible.length ? await consultantRPC<Record<string, string>>("consultant_referral_links", {
      p_actor: actor.id, p_cases: visible,
    }).catch(() => ({} as Record<string, string>)) : {};
    return consultantJson({
      success: true, connected: true, totals: result.totals, total: result.total, page,
      ...(includeShare ? { share: activeCode.success ? { code: activeCode.data, enabled: true } : null } : {}),
      records: result.records.map(({ contact, canShareContact, company, sources, ...record }) => ({
        ...record,
        ...(links[record.id] ? { leadId: links[record.id] } : {}),
        name: canShareContact ? contact?.name ?? company : null,
        channels: [...new Set(sources.map(source => source.channel))],
      })),
    });
  } catch (error) {
    return consultantFailure(error);
  }
}

export async function POST(request: NextRequest) {
  try {
    const actor = await requireConsultant(request);
    z.object({ action: z.literal("setup") }).strict().parse(await consultantBody(request));
    if (actor.isAdmin) await assertActiveConsultantMembership(actor.id);
    const { data, error } = await member(actor.id);
    if (error) throw error;
    if (!data?.ams_associate_id || !data.email) return consultantJson({ success: true, connected: false });

    const share = sharing.parse(await consultantRPC("referral_code_settings", {
      p_associate: data.ams_associate_id, p_email: data.email, p_action: "load", p_expected_code: null,
    }));
    return consultantJson({ success: true, connected: true, share });
  } catch (error) {
    return consultantFailure(error);
  }
}
