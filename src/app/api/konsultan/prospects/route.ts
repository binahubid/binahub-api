import type { NextRequest } from "next/server";
import { z } from "zod";
import { consultantBody, ConsultantError, consultantFailure, consultantJson, consultantRPC, requireConsultant } from "@/lib/consultant/http";
import { createServerSupabase } from "@/lib/supabase";

const email = z.string().trim().toLowerCase().pipe(z.email().max(254));
const prospect = z.object({
  name: z.string().trim().min(1).max(200), email: email.nullable(),
  company: z.string().trim().max(200), source: z.string().trim().min(1).max(180),
});
const command = z.discriminatedUnion("action", [
  z.object({ action: z.literal("add"), records: z.array(prospect).min(1).max(100) }),
  z.object({ action: z.literal("addEmail"), id: z.uuid(), email }),
  z.object({ action: z.literal("stage"), id: z.uuid(), stage: z.enum(["new", "nurturing"]) }),
  z.object({ action: z.literal("consent"), id: z.uuid(), at: z.iso.datetime({ offset: true }),
    evidence: z.string().trim().min(5).max(500) }),
  z.object({ action: z.literal("optOut"), id: z.uuid() }),
]);
const projection = "id,name,email,company,source,stage,consent_at,consent_source,opted_out_at,created_at";

export async function GET(request: NextRequest) {
  try {
    const actor = await requireConsultant(request);
    const page = z.coerce.number().int().min(0).max(10000).parse(request.nextUrl.searchParams.get("page") ?? 0);
    const db = createServerSupabase();
    const { data, count, error } = await db.from("consultant_prospects").select(projection, { count: "exact" })
      .eq("owner_id", actor.id).order("created_at", { ascending: false }).order("id").range(page * 30, page * 30 + 29);
    if (error) throw error;
    const emails = (data ?? []).flatMap(row => row.email ? [row.email] : []);
    const suppressed = new Set<string>();
    if (emails.length) {
      const { data: rows, error: suppressionError } = await db.from("email_suppressions").select("email").in("email", emails);
      if (suppressionError) throw suppressionError;
      for (const row of rows ?? []) suppressed.add(row.email);
    }
    const links = await consultantRPC<Record<string, { id: string; stage: string }>>("consultant_prospect_links", {
      p_owner: actor.id, p_ids: (data ?? []).map(row => row.id),
    });
    return consultantJson({ success: true, total: count ?? 0, prospects: (data ?? []).map(row => ({
      ...row, suppressed: Boolean(row.email && suppressed.has(row.email)), lead: links[row.id] ?? null,
    })) });
  } catch (error) {
    return consultantFailure(error);
  }
}

export async function POST(request: NextRequest) {
  try {
    const actor = await requireConsultant(request);
    const input = command.parse(await consultantBody(request));
    const db = createServerSupabase();
    if (input.action === "add") {
      const { data, error } = await db.from("consultant_prospects").upsert(
        input.records.map(row => ({ ...row, owner_id: actor.id })),
        { onConflict: "owner_id,email", ignoreDuplicates: true },
      ).select("id");
      if (error) throw error;
      return consultantJson({ success: true, added: data?.length ?? 0 });
    }
    const now = new Date().toISOString();
    const { data: previous, error: previousError } = await db.from("consultant_prospects")
      .select("email,opted_out_at").eq("owner_id", actor.id).eq("id", input.id).maybeSingle();
    if (previousError) throw previousError;
    if (!previous) throw new ConsultantError("CONSULTANT_NOT_FOUND", 404);
    if (input.action === "consent" && (!previous.email || Date.parse(input.at) > Date.now()
      || previous.opted_out_at && Date.parse(input.at) <= Date.parse(previous.opted_out_at))) {
      throw new ConsultantError("CONSULTANT_CONSENT_INVALID", 409);
    }
    const patch = input.action === "addEmail" ? { email: input.email } : input.action === "stage" ? { stage: input.stage } : input.action === "consent"
      ? { consent_at: input.at, consent_source: input.evidence, opted_out_at: null }
      : { opted_out_at: now };
    let update = db.from("consultant_prospects").update(patch).eq("owner_id", actor.id).eq("id", input.id);
    if (input.action === "addEmail") update = update.is("email", null);
    if (input.action === "consent") update = previous.opted_out_at ? update.eq("opted_out_at", previous.opted_out_at) : update.is("opted_out_at", null);
    const { data, error } = await update.select("id").maybeSingle();
    if (error?.code === "23505") throw new ConsultantError("CONSULTANT_DUPLICATE_EMAIL", 409);
    if (error) throw error;
    if (!data) throw new ConsultantError("CONSULTANT_CONFLICT", 409);
    return consultantJson({ success: true });
  } catch (error) {
    return consultantFailure(error);
  }
}
