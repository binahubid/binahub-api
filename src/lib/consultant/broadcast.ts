import "server-only";
import { Resend } from "resend";
import { z } from "zod";
import { consultantRPC } from "./http";
import { assertActiveConsultantMembership, ConsultantMembershipError } from "./membership";
import { createServerSupabase } from "@/lib/supabase";
import { emailBrandLogo } from "@/lib/email-template-renderer";
import { createUnsubscribeToken } from "@/lib/unsubscribe-token";

export const destinations = {
  recommendation: "https://binahub.id/id/rekomendasi-program",
  team_diagnosis: "https://app.binahub.id/insight",
  individual_diagnosis: "https://app.binahub.id/insight/individual",
  inquiry: "https://binahub.id/id/contact",
} as const;
export type Destination = keyof typeof destinations;

export const steps = z.array(z.object({
  step: z.number().int().min(0).max(3),
  subject: z.string().trim().min(1).max(150).regex(/^[^\x00-\x1f\x7f]+$/),
  body: z.string().trim().min(1).max(3500),
  dueAt: z.iso.datetime({ offset: true }),
})).min(1).max(4).refine(items => items[0].step === 0 && items.every((item, i) =>
  i === 0 || item.step > items[i - 1].step && Date.parse(item.dueAt) > Date.parse(items[i - 1].dueAt)));

export type CampaignStep = z.infer<typeof steps>[number];

export function broadcastConfigured() {
  return Boolean(process.env.RESEND_API_KEY && (process.env.UNSUBSCRIBE_SECRET?.length ?? 0) >= 32);
}

const escape = (value: string) => value.replace(/[&<>"']/g, char => ({
  "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
})[char] ?? char);
const senderName = (name: string) => name.replace(/[\r\n<>"\\]/g, " ").trim().slice(0, 110) || "Konsultan";

export function broadcastLink(campaignId: string) {
  return "https://api.binahub.id/api/referrals/campaign/" + campaignId;
}

export async function sendBroadcastMessage(options: {
  email: string; sender: string; replyTo: string; message: CampaignStep;
  link: string; idempotencyKey: string; test?: boolean;
}) {
  const unsubscribe = "https://api.binahub.id/api/unsubscribe?token=" + encodeURIComponent(createUnsubscribeToken(options.email));
  const body = options.message.body.split(/\n[ \t]*\n/).map(paragraph =>
    "<p>" + escape(paragraph).replace(/\n/g, "<br>") + "</p>",
  ).join("");
  const prefix = options.test ? "[Uji] " : "";
  return new Resend(process.env.RESEND_API_KEY).emails.send({
    from: senderName(options.sender) + " | BinaHub <connects@binahub.id>",
    replyTo: options.replyTo,
    to: options.email,
    subject: prefix + options.message.subject,
    text: options.message.body + "\n\nBuka di BinaHub: " + options.link + "\nBerhenti berlangganan: " + unsubscribe,
    html: '<main style="font-family:Arial,sans-serif;color:#14294b;max-width:620px;margin:auto;line-height:1.65">'
      + emailBrandLogo + body
      + '<p><a style="display:inline-block;background:#0b2c6b;color:white;padding:10px 18px;border-radius:6px;text-decoration:none" href="'
      + escape(options.link) + '">Buka di BinaHub</a></p><p><a href="' + escape(unsubscribe)
      + '">Berhenti berlangganan</a></p></main>',
    headers: { "List-Unsubscribe": "<" + unsubscribe + ">", "List-Unsubscribe-Post": "List-Unsubscribe=One-Click" },
  }, { idempotencyKey: options.idempotencyKey });
}

type Envelope = { email: string; campaignId: string; sender: string; replyTo: string;
  scheduled: boolean; blocker: string | null; message: CampaignStep };

export async function processConsultantCampaigns() {
  if (!broadcastConfigured()) throw new Error("CONSULTANT_EMAIL_SETUP");
  const claimed = await consultantRPC<{ id: string; owner_id: string }[]>("claim_consultant_campaign_deliveries");
  const db = createServerSupabase();
  const membership = new Map<string, Promise<void>>();
  let sent = 0;
  for (const delivery of claimed) {
    async function settle(status: string, reason: string | null = null, providerId?: string) {
      const { error } = await db.from("consultant_campaign_deliveries").update({
        status, reason, ...(providerId ? { provider_email_id: providerId, sent_at: new Date().toISOString() } : {}),
      }).eq("id", delivery.id).eq("status", "processing");
      if (error) throw error;
    }

    const check = membership.get(delivery.owner_id) ?? assertActiveConsultantMembership(delivery.owner_id);
    membership.set(delivery.owner_id, check);
    try {
      await check;
    } catch (error) {
      const revoked = error instanceof ConsultantMembershipError && error.code === "CONSULTANT_FORBIDDEN";
      await settle(revoked ? "canceled" : "queued", revoked ? "Akses konsultan berakhir" : null);
      continue;
    }

    let message: Envelope | null;
    try {
      message = await consultantRPC<Envelope | null>("consultant_campaign_envelope", { p_delivery: delivery.id });
    } catch {
      await settle("queued");
      continue;
    }
    if (!message?.scheduled || message.blocker) {
      await settle(message && !message.scheduled ? "queued" : "canceled", message?.blocker ?? (message ? null : "Kode referral tidak aktif"));
      continue;
    }

    let result;
    try {
      result = await sendBroadcastMessage({ ...message, link: broadcastLink(message.campaignId),
        idempotencyKey: "consultant-campaign/" + delivery.id });
    } catch {
      await settle("uncertain", "Status pengiriman perlu diperiksa");
      continue;
    }
    if (result.data?.id) {
      await settle("sent", null, result.data.id);
      sent++;
    } else {
      const code = result.error?.statusCode;
      if (code === 429) {
        const { error } = await db.from("consultant_campaign_deliveries").update({
          status: "queued", reason: null,
        }).eq("id", delivery.id).eq("status", "processing");
        if (error) throw error;
      } else {
        const uncertain = !code || code >= 500 || code === 409;
        await settle(uncertain ? "uncertain" : "failed", uncertain ? "Status pengiriman perlu diperiksa" : "Resend menolak pengiriman");
      }
    }
  }
  return { claimed: claimed.length, sent };
}
