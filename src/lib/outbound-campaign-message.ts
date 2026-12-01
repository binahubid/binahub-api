import { z } from "zod";

const entities = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
const encoded = /&(?:amp|lt|gt|quot|#39);/g;
const decode = new Map(Object.entries(entities).map(([character, entity]) => [entity, character]));
const prefix = "marketing_campaign_";
export const campaignMessageKey = (id: string) => prefix + id.replaceAll("-", "");
export const isCampaignMessage = (key: string | undefined) => key?.startsWith(prefix) === true;

export function campaignMessageHtml(body: string) {
  return `<div style="line-height:1.7">${body.replace(/[&<>"']/g, (character) => entities[character as keyof typeof entities]).replace(/\n/g, "<br>")}</div>`;
}

export function campaignMessageText(html: string) {
  return html.replace(/^<div style="line-height:1.7">|<\/div>$/g, "").replaceAll("<br>", "\n")
    .replace(encoded, (entity) => decode.get(entity) ?? entity);
}

export const campaignMessageSchema = z.object({
  campaignId: z.uuid(),
  locale: z.enum(["id", "en"]),
  expectedVersion: z.uuid().nullable(),
  message: z.object({
    subject: z.string().trim().min(1).max(180).regex(/^[^\r\n]+$/)
      .refine((text) => !/\{\{.+?\}\}/.test(text.replaceAll("{{name}}", "").replaceAll("{{company}}", "")), "Gunakan {{name}} atau {{company}} pada subjek."),
    body: z.string().trim().min(1).max(4500).transform((text) => text.replace(/\r\n?/g, "\n"))
      .refine((text) => !/\{\{[^}]+\}\}/.test(text.replaceAll("{{name}}", "").replaceAll("{{company}}", "").replaceAll("{{assessment_url}}", "")), "Gunakan variabel yang tersedia pada isi email."),
  }).strict().nullable(),
}).strict();
