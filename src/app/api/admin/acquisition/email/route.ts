import { after, NextRequest, NextResponse } from "next/server";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { adminError, parseValidatedBody } from "@/lib/admin-api";
import { requireAdmin } from "@/lib/admin-auth";
import { createServerSupabase } from "@/lib/supabase";
import { loadOutboundContext, OutboundBlockedError, outboundTemplateHash, processOutboundQueue, recipientBlocker, renderInitialOutreach, type OutboundProspect } from "@/lib/outbound-email";
import { recordRuntimeError } from "@/lib/runtime-observability";
import { outboundSettingsSchema } from "@/lib/outbound-settings";
import { campaignMessageHtml, campaignMessageKey, campaignMessageSchema, campaignMessageText } from "@/lib/outbound-campaign-message";
import { broadcastEmailSender } from "@/lib/email-identities";
import { teamDiagnosisFormUrl } from "@/lib/outbound-diagnosis-progress";

export const runtime = "nodejs";
export const maxDuration = 120;
const schema = z.object({
  action: z.enum(["test", "send", "process"]), campaignId: z.string().uuid(),
  locale: z.enum(["id", "en"]).default("id"), requestKey: z.string().uuid(),
  prospectIds: z.array(z.string().uuid()).max(50).default([]),
  settingsVersion: z.number().int().min(0),
  templateHash: z.string().regex(/^[a-f0-9]{64}$/).optional(),
  activateForSelection: z.boolean().default(false),
  confirmation: z.enum(["SEND_TEST_TO_MY_EMAIL", "SEND_SELECTED_RECIPIENTS", "PROCESS_APPROVED_QUEUE"]),
}).strict();
const querySchema = z.object({ campaignId: z.string().uuid(), locale: z.enum(["id", "en"]).default("id") });
const sampleRecipientName = (locale: "id" | "en") => locale === "en" ? "Alex Example" : "Rina Contoh";

function startQueue(jobId?: string) {
  after(async () => {
    try {
      // Drain this confirmed job (max 50 addresses), never another campaign's queue.
      const started = Date.now();
      for (let chunk = 0; chunk < 5 && Date.now() - started < 80_000; chunk += 1) {
        const result = await processOutboundQueue(jobId);
        if (!result?.processed || result.deferred) break;
      }
    }
    catch (error) { await recordRuntimeError({ code: "OUTBOUND_EMAIL_WORKER_FAILED", message: error instanceof Error ? error.message : String(error), route: "/api/admin/acquisition/email" }); }
  });
}

async function campaignTargets(db: ReturnType<typeof createServerSupabase>, campaignId: string) {
  const [prospects, batches, deliveries] = await Promise.all([
    db.from("acquisition_prospects").select("*").eq("campaign_id", campaignId).order("created_at", { ascending: false }).limit(500),
    db.from("prospect_import_batches").select("id,status,approved_by,approved_at,created_at").eq("campaign_id", campaignId),
    db.from("outbound_email_deliveries").select("id,job_id,prospect_id,email,kind,status,error_message,provider_email_id,created_at").eq("campaign_id", campaignId).order("created_at", { ascending: false }).limit(500),
  ]);
  if (deliveries.error && ["42P01", "PGRST205"].includes(deliveries.error.code)) throw new Error("Pengiriman email belum tersedia. Jalankan SQL 60 sebelum menggunakan fitur ini.");
  if (prospects.error || batches.error || deliveries.error) throw new Error(prospects.error?.message || batches.error?.message || deliveries.error?.message || "Data target belum tersedia.");
  const emails = (prospects.data || []).map((row) => row.email);
  const suppressions = emails.length ? await db.from("email_suppressions").select("email").in("email", emails) : { data: [], error: null };
  if (suppressions.error) throw new Error("Daftar jangan dihubungi belum dapat diperiksa.");
  return { prospects: (prospects.data || []) as OutboundProspect[], batches: batches.data || [], deliveries: deliveries.data || [], suppressed: new Set<string>((suppressions.data || []).map((row) => row.email)) };
}

export async function GET(req: NextRequest) {
  const admin = await requireAdmin(req);
  if ("error" in admin) return adminError(admin.error || "Akses admin tidak valid.", admin.status, "ADMIN_REQUIRED");
  const query = querySchema.safeParse({ campaignId: req.nextUrl.searchParams.get("campaignId"), locale: req.nextUrl.searchParams.get("locale") || "id" });
  if (!query.success) return adminError("Pilih kampanye terlebih dahulu.", 400, "INVALID_OUTBOUND_CAMPAIGN");
  try {
    const db = createServerSupabase();
    const [context, targets] = await Promise.all([loadOutboundContext(db, query.data.campaignId, query.data.locale), campaignTargets(db, query.data.campaignId)]);
    const { template } = context;
    const preview = template ? renderInitialOutreach(template, { name: sampleRecipientName(query.data.locale), company: "Perusahaan Anda" }, teamDiagnosisFormUrl(query.data.locale === "en" ? "/en/insight" : "/insight").href) : null;
    const testResult = template ? await db.from("outbound_email_jobs").select("id,outbound_email_deliveries(status,email)").eq("campaign_id", query.data.campaignId).eq("kind", "test").eq("requested_by", admin.email).eq("template_hash", outboundTemplateHash(template)).eq("locale", query.data.locale).gte("created_at", new Date(Date.now() - 24 * 60 * 60_000).toISOString()).limit(100) : { data: [], error: null };
    if (testResult.error) throw new Error(testResult.error.message);
    const testSent = (testResult.data || []).some((job) => job.outbound_email_deliveries.some((row: { status: string; email: string }) => row.status === "sent" && row.email === admin.email));
    const batchMap = new Map(targets.batches.map((batch) => [batch.id, batch]));
    const initialDeliveries = targets.deliveries.filter((row) => row.kind === "initial");
    const deliveryByEmail = new Set(initialDeliveries.map((row) => row.email));
    const deliveryByProspect = new Map(initialDeliveries.map((row) => [row.prospect_id, row.status]));
    const prospects = targets.prospects.map((prospect) => {
      const prior = deliveryByEmail.has(prospect.email);
      const blockedReason = prior ? "Email pertama sudah masuk antrean atau pernah diproses" : context.source ? recipientBlocker(prospect, context.source, query.data.campaignId, batchMap.get(prospect.batch_id), context.settings.version === 0 ? null : context.audience, targets.suppressed) : "Sumber data belum tersedia";
      return { ...prospect, blockedReason, deliveryStatus: deliveryByProspect.get(prospect.id) || null };
    });
    const manualMessage = context.manualTemplate ? {
      subject: context.manualTemplate.subject,
      body: campaignMessageText(context.manualTemplate.html),
      version: context.manualTemplate.version,
    } : null;
    return NextResponse.json({ success: true, ready: context.ready, blockers: context.blockers, setupBlockers: context.setupBlockers, settings: context.settings, myEmail: admin.email, mode: context.settings.enabled ? context.settings.recipientMode : "paused", preview, templateVersion: template?.version || null, templateHash: template ? outboundTemplateHash(template) : null, manualMessage, sender: broadcastEmailSender, testSent, prospects, deliveries: targets.deliveries }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) { return adminError(error instanceof Error ? error.message : "Kampanye email belum dapat dimuat.", 503, "OUTBOUND_EMAIL_LOAD_FAILED"); }
}

export async function POST(req: NextRequest) {
  const admin = await requireAdmin(req);
  if ("error" in admin) return adminError(admin.error || "Akses admin tidak valid.", admin.status, "ADMIN_REQUIRED");
  const parsed = await parseValidatedBody(req, schema);
  if (parsed.error || !parsed.data) return adminError(parsed.error, 400, "INVALID_OUTBOUND_EMAIL");
  const input = parsed.data;
  const expected = { test: "SEND_TEST_TO_MY_EMAIL", send: "SEND_SELECTED_RECIPIENTS", process: "PROCESS_APPROVED_QUEUE" };
  if (input.confirmation !== expected[input.action]) return adminError("Konfirmasi pengiriman tidak sesuai.", 400, "OUTBOUND_CONFIRMATION_REQUIRED");
  try {
    const db = createServerSupabase();
    const context = await loadOutboundContext(db, input.campaignId, input.locale);
    const canActivate = input.activateForSelection && input.action !== "process" && !context.settings.enabled && !context.setupBlockers.length;
    if ((!context.ready && !canActivate) || !context.template) throw new OutboundBlockedError(context.blockers.join(" "));
    if (input.settingsVersion !== context.settings.version) throw new OutboundBlockedError("Pengaturan pengiriman berubah. Tekan Perbarui, lalu tinjau kembali sebelum mengirim.");
    if (input.action === "process") {
      // Only jobs for this campaign; never process unrelated recipients from an admin action.
      after(async () => { try { await processOutboundQueue(undefined, input.campaignId); } catch (error) { await recordRuntimeError({ code: "OUTBOUND_EMAIL_WORKER_FAILED", message: String(error), route: "/api/admin/acquisition/email" }); } });
      return NextResponse.json({ success: true, message: "Antrean diproses. Tidak ada penerima baru yang ditambahkan." }, { status: 202 });
    }
    const template = context.template;
    if (template && (context.manualTemplate || input.templateHash) && input.templateHash !== outboundTemplateHash(template)) {
      throw new OutboundBlockedError("Isi email berubah. Perbarui dan tinjau pratinjau sebelum mengirim.");
    }
    renderInitialOutreach(template, { name: sampleRecipientName(input.locale), company: "Perusahaan Anda" }, teamDiagnosisFormUrl(input.locale === "en" ? "/en/insight" : "/insight").href);
    let recipients: Array<{ prospectId: string | null; name: string; email: string; company: string | null }>;
    if (input.action === "test") {
      // The explicit test is always limited to the authenticated admin, not an arbitrary address.
      const { data, error } = await db.from("acquisition_prospects").select("name,company")
        .eq("campaign_id", input.campaignId).eq("email", admin.email)
        .order("created_at", { ascending: false }).limit(1);
      if (error) throw new Error("Data penerima uji belum dapat dibaca.");
      const contact = data?.[0];
      recipients = [{
        prospectId: null,
        name: contact?.name?.trim() || sampleRecipientName(input.locale),
        email: admin.email,
        company: contact ? contact.company : "BinaHub",
      }];
    } else {
      if (!input.prospectIds.length || new Set(input.prospectIds).size !== input.prospectIds.length) throw new OutboundBlockedError("Pilih 1–50 target yang berbeda.");
      // Preview and explicit recipient confirmation are mandatory; a test to the admin is optional.
      const targets = await campaignTargets(db, input.campaignId);
      const batchMap = new Map(targets.batches.map((batch) => [batch.id, batch]));
      recipients = input.prospectIds.map((id) => {
        const prospect = targets.prospects.find((row) => row.id === id);
        if (!prospect) throw new OutboundBlockedError("Target tidak ditemukan dalam kampanye ini.");
        const blocker = recipientBlocker(prospect, context.source, input.campaignId, batchMap.get(prospect.batch_id), context.settings.version === 0 ? null : context.audience, targets.suppressed);
        if (blocker) throw new OutboundBlockedError(`${prospect.email}: ${blocker}.`);
        return { prospectId: prospect.id, name: prospect.name, email: prospect.email, company: prospect.company };
      });
    }
    const queued = await db.rpc(canActivate ? "activate_and_queue_outbound_email" : "queue_outbound_email", { p_campaign_id: input.campaignId, p_request_key: input.requestKey, p_kind: input.action === "test" ? "test" : "initial", p_locale: input.locale, p_template_version: template.version, p_template_hash: outboundTemplateHash(template), p_subject: template.subject, p_html: template.html, p_actor: admin.email, p_recipients: recipients, p_settings_version: context.settings.version });
    if (queued.error) throw new Error(queued.error.message);
    const result = queued.data as { jobId: string; queued: number; duplicate: boolean; alreadyQueued?: number };
    if (result.queued > 0) startQueue(result.jobId);
    const skipped = result.alreadyQueued ?? 0;
    const message = skipped
      ? `${result.queued} email masuk antrean. ${skipped} dilewati karena sudah tercatat di kampanye ini atau pasangannya.`
      : result.queued
        ? `${result.queued} email masuk antrean. Pantau status di Aktivitas.`
        : "Permintaan sudah pernah diproses; tidak ada pengiriman ganda.";
    return NextResponse.json({ success: true, ...result, message }, { status: 202 });
  } catch (error) { return adminError(error instanceof Error ? error.message : "Pengiriman belum dapat diproses.", error instanceof OutboundBlockedError ? 409 : 503, "OUTBOUND_EMAIL_BLOCKED"); }
}

const removeTargetsSchema = z.object({
  campaignId: z.uuid(),
  prospectIds: z.array(z.uuid()).min(1).max(500),
  confirmation: z.literal("REMOVE_INVALID_TARGETS"),
}).strict();

export async function DELETE(req: NextRequest) {
  const admin = await requireAdmin(req);
  if ("error" in admin) return adminError(admin.error || "Akses admin tidak valid.", admin.status, "ADMIN_REQUIRED");
  const parsed = await parseValidatedBody(req, removeTargetsSchema);
  if (parsed.error || !parsed.data) return adminError(parsed.error, 400, "INVALID_OUTBOUND_REMOVAL");
  const { campaignId, prospectIds } = parsed.data;
  const { data, error } = await createServerSupabase().rpc("remove_invalid_outbound_targets", {
    p_campaign_id: campaignId, p_prospect_ids: [...new Set(prospectIds)], p_actor: admin.email,
  });
  if (error) {
    if (error.message.includes("OUTBOUND_TARGET_SCOPE_INVALID")) {
      return adminError("Pilih kampanye email yang valid.", 400, "INVALID_OUTBOUND_REMOVAL");
    }
    return adminError("Target belum dapat dihapus. Perbarui daftar lalu coba lagi.", 503, "OUTBOUND_REMOVAL_FAILED");
  }
  return NextResponse.json({ success: true, removed: data });
}

export async function PUT(req: NextRequest) {
  const admin = await requireAdmin(req);
  if ("error" in admin) return adminError(admin.error || "Akses admin tidak valid.", admin.status, "ADMIN_REQUIRED");
  const parsed = await parseValidatedBody(req, campaignMessageSchema);
  if (parsed.error || !parsed.data) return adminError(parsed.error, 400, "INVALID_CAMPAIGN_MESSAGE");
  const { campaignId, locale, expectedVersion, message } = parsed.data;
  const conflict = () => adminError("Isi email sudah berubah. Muat ulang kampanye sebelum menyimpan.", 409, "CAMPAIGN_MESSAGE_CONFLICT");
  try {
    const db = createServerSupabase();
    const campaign = await db.from("acquisition_campaigns").select("id,acquisition_sources!inner(channel)")
      .eq("id", campaignId).eq("channel", "email").eq("acquisition_sources.channel", "outbound").maybeSingle();
    if (campaign.error) throw campaign.error;
    if (!campaign.data) return adminError("Pilih kampanye email outbound.", 404, "INVALID_OUTBOUND_CAMPAIGN");
    const key = campaignMessageKey(campaignId);
    const now = new Date().toISOString();
    const row = message ? {
      subject_template: message.subject,
      html_template: campaignMessageHtml(message.body),
      version: randomUUID(),
      status: "approved",
      owner: admin.email,
      approved_by: admin.email,
      approved_at: now,
      approval_note: "Isi email kampanye disimpan oleh admin.",
      updated_at: now,
    } : { status: "archived", updated_at: now };
    if (expectedVersion) {
      const result = await db.from("outreach_templates").update(row).eq("template_key", key).eq("locale", locale)
        .eq("status", "approved").eq("version", expectedVersion).select("id").maybeSingle();
      if (result.error) throw result.error;
      if (!result.data) return conflict();
    } else if (message) {
      const result = await db.from("outreach_templates").insert({
        ...row, template_key: key, locale, is_mock: false, created_by: admin.email,
      });
      if (result.error?.code === "23505") return conflict();
      if (result.error) throw result.error;
    }
    return NextResponse.json({ success: true, message: message ? "Isi email tersimpan. Buka pratinjau sebelum mengirim." : "Kampanye kembali memakai templat bawaan." });
  } catch {
    return adminError("Isi email belum dapat disimpan. Muat ulang kampanye dan coba lagi.", 503, "CAMPAIGN_MESSAGE_SAVE_FAILED");
  }
}

export async function PATCH(req: NextRequest) {
  const admin = await requireAdmin(req);
  if ("error" in admin) return adminError(admin.error || "Akses admin tidak valid.", admin.status, "ADMIN_REQUIRED");
  const parsed = await parseValidatedBody(req, outboundSettingsSchema);
  if (parsed.error || !parsed.data) return adminError(parsed.error, 400, "INVALID_OUTBOUND_SETTINGS");
  const input = parsed.data;
  try {
    const db = createServerSupabase();
    const campaign = await db.from("acquisition_campaigns").select("id,channel").eq("id", input.campaignId).maybeSingle();
    if (campaign.error) throw new Error(campaign.error.message);
    if (!campaign.data || campaign.data.channel !== "email") return adminError("Pilih kampanye Email yang tersedia.", 400, "INVALID_OUTBOUND_CAMPAIGN");
    const result = await db.rpc("save_outbound_settings", { p_campaign_id: input.campaignId, p_enabled: input.enabled, p_recipient_mode: input.recipientMode, p_allowed_emails: [...new Set(input.allowedEmails)], p_business_hours_only: input.businessHoursOnly, p_expected_version: input.expectedVersion, p_actor: admin.email });
    if (result.error) {
      if (result.error.message.includes("OUTBOUND_SETTINGS_CONFLICT")) return adminError("Pengaturan sudah berubah atau tersimpan. Tutup dialog dan tekan Perbarui sebelum mengubah lagi.", 409, "OUTBOUND_SETTINGS_CONFLICT");
      throw new Error(result.error.message);
    }
    // Saving settings never launches a worker, creates a release, or changes any follow-up flags.
    return NextResponse.json({ success: true, message: input.enabled ? "Pengaturan tersimpan. Belum ada email yang dikirim; pilih target dan konfirmasi pengiriman." : "Pengiriman dijeda. Email yang sudah diproses penyedia tidak dapat ditarik kembali." }, { headers: { "Cache-Control": "no-store" } });
  } catch { return adminError("Pengaturan belum dapat disimpan. Perbarui untuk memeriksa statusnya; jangan mengulang pengiriman.", 503, "OUTBOUND_SETTINGS_SAVE_FAILED"); }
}
