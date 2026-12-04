import "server-only";
import { createHash, randomUUID } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { createServerSupabase } from "@/lib/supabase";
import { sendConsultantDocumentEmail } from "@/lib/email-service";
import { proposalEmailSender } from "@/lib/email-identities";
import { spinOrigin } from "@/lib/spin/http";
import { assertActiveConsultantMembership } from "./membership";
import { readConsultantSender } from "./messages";
import { consultantHeaders, consultantRPC, ConsultantError } from "./http";
import { documentForPdf, documentOverview, type ConsultantDocument, type DocumentContext } from "./documents";
import { documentKind, documentTitles, skpSigner } from "./document-template";

const bucket = "consultant-project-documents";
const maxPdfBytes = 4_000_000;
const sendLeaseMs = 120_000;
type SendStatus = "sending" | "accepted" | "uncertain" | "failed";
export type DocumentIssue = {
  document_id: string; lead_id: string; revision: number;
  signature_requested_at: string | null; prepared_file: string | null;
  signed_file: string | null; signed_at: string | null;
  returned_file: string | null; returned_at: string | null;
  send_id: string | null; send_status: SendStatus | null; send_started_at: string | null;
  recipient: string | null; sent_file: string | null; sent_at: string | null;
};

const issueColumns = [
  "document_id", "lead_id", "revision", "signature_requested_at", "prepared_file",
  "signed_file", "signed_at", "returned_file", "returned_at", "send_id", "send_status",
  "send_started_at", "recipient", "sent_file", "sent_at",
].join(",");

export async function readDocumentIssues(drafts: ConsultantDocument[]) {
  if (!drafts.length) return { available: true, issues: [] as DocumentIssue[] };
  const { data, error } = await createServerSupabase().from("consultant_document_issues")
    .select(issueColumns).in("document_id", drafts.map(draft => draft.id));
  if (error && ["42P01", "PGRST205"].includes(error.code)) return { available: false, issues: [] as DocumentIssue[] };
  if (error) throw new ConsultantError("CONSULTANT_UNAVAILABLE", 503);
  return { available: true, issues: (data ?? []) as unknown as DocumentIssue[] };
}

export function summarizeDocumentIssue(issue: DocumentIssue | undefined, now = Date.now()) {
  if (!issue) return null;
  const sendStatus = issue.send_status === "sending" && now - Date.parse(issue.send_started_at ?? "") >= sendLeaseMs
    ? "uncertain" : issue.send_status;
  return {
    requestedAt: issue.signature_requested_at,
    signedAt: issue.signed_at,
    returnedAt: issue.returned_at,
    recipient: issue.recipient,
    sentAt: issue.sent_at,
    sendStatus,
  };
}

type Action = "request_signature" | "withdraw_signature" | "record_signature" | "send" | "record_return";
function documentAction(actor: string, context: DocumentContext, draft: ConsultantDocument, action: Action, data: object = {}) {
  return consultantRPC<DocumentIssue | null>("consultant_document_action", {
    p_actor: actor, p_lead: context.record.id, p_version: context.workspace.version,
    p_doc: draft.id, p_revision: draft.revision, p_action: action, p_data: data,
  });
}

export const documentSelection = z.object({
  kind: documentKind, termIndex: z.number().int().min(0).max(12), documentId: z.uuid(), revision: z.number().int().positive(),
});
type Selection = z.infer<typeof documentSelection>;
export const documentDeliveryAction = z.discriminatedUnion("action", [
  documentSelection.extend({ action: z.literal("request_signature") }).strict(),
  documentSelection.extend({ action: z.literal("withdraw_signature") }).strict(),
  documentSelection.extend({ action: z.literal("send"), recipient: z.email(), locale: z.enum(["id", "en"]).default("id") }).strict(),
]);

export function selectedDocument(context: DocumentContext, selected: Selection) {
  const draft = documentForPdf(context, selected.kind, selected.termIndex);
  if (selected.documentId !== draft.id || selected.revision !== draft.revision)
    throw new ConsultantError("CONSULTANT_CONFLICT", 409);
  return draft;
}

function issueFor(issues: DocumentIssue[], doc: ConsultantDocument | undefined) {
  return issues.find(issue => issue.document_id === doc?.id);
}

export function projectDocumentOverview(context: DocumentContext, issues: DocumentIssue[]) {
  const overview = documentOverview(context);
  function status<T extends { id: string }>(draft: T | null) {
    return draft && { ...draft, issue: summarizeDocumentIssue(issues.find(issue => issue.document_id === draft.id)) };
  }
  return {
    ...overview, skp: status(overview.skp),
    terms: overview.terms.map(term => ({ ...term, invoice: status(term.invoice), bap: status(term.bap) })),
  };
}

const storage = () => createServerSupabase().storage.from(bucket);
async function storePdf(doc: ConsultantDocument, bytes: Buffer) {
  if (bytes.length > maxPdfBytes) throw new ConsultantError("CONSULTANT_DOCUMENT_PDF_TOO_LARGE", 413);
  const digest = createHash("sha256").update(bytes).digest("hex");
  const path = `${doc.id}/${doc.revision}/${digest}.pdf`;
  const { error } = await storage().upload(path, bytes, { contentType: "application/pdf", upsert: false });
  if (error && !("statusCode" in error && error.statusCode === "409") && !/already exists/i.test(error.message))
    throw new ConsultantError("CONSULTANT_DOCUMENT_STORAGE", 503);
  return path;
}

async function loadPdf(path: string) {
  const { data, error } = await storage().download(path);
  if (error || !data) throw new ConsultantError("CONSULTANT_DOCUMENT_STORAGE", 503);
  const bytes = Buffer.from(await data.arrayBuffer());
  const expected = path.slice(path.lastIndexOf("/") + 1, -4);
  if (createHash("sha256").update(bytes).digest("hex") !== expected)
    throw new ConsultantError("CONSULTANT_DOCUMENT_STORAGE", 503);
  return bytes;
}

async function renderPdf(doc: ConsultantDocument, issued: boolean, approvedAt?: string) {
  const { renderConsultantDocument } = await import("./document-pdf");
  return renderConsultantDocument(doc, { issued, approvedAt });
}

function filename(doc: ConsultantDocument, version = "") {
  return `${version}${doc.number.replace(/[^a-z0-9._-]/gi, "-")}.pdf`;
}

export async function downloadProjectDocument(doc: ConsultantDocument, issue: DocumentIssue | undefined) {
  const stored = issue?.returned_file ?? issue?.signed_file ?? issue?.sent_file ?? issue?.prepared_file;
  const pdf = stored ? await loadPdf(stored) : await renderPdf(doc, false);
  return new NextResponse(new Uint8Array(pdf), { headers: {
    ...consultantHeaders,
    "X-Content-Type-Options": "nosniff",
    "Content-Type": "application/pdf",
    "Content-Disposition": `attachment; filename="${filename(doc, stored ? "" : "Draf-")}"`,
    "Access-Control-Expose-Headers": "Content-Disposition",
  } });
}

export async function canSignProjectSkp(actor: string) {
  return consultantRPC<boolean>("consultant_can_sign_skp", { p_actor: actor });
}

export async function listSkpSigningQueue(actor: string, page: number) {
  const [queue, canSign] = await Promise.all([
    createServerSupabase().from("consultant_document_issues").select(
      "document_id,lead_id,revision,signature_requested_at,signed_at,returned_at,lead:leads!inner(name,company),draft:consultant_document_drafts!inner(number,payload)",
      { count: "exact" },
    ).not("signature_requested_at", "is", null).order("signed_at", { ascending: true, nullsFirst: true })
      .order("signature_requested_at", { ascending: false }).order("document_id").range(page * 20, page * 20 + 19),
    canSignProjectSkp(actor),
  ]);
  if (queue.error) throw new ConsultantError("CONSULTANT_SETUP_REQUIRED", 503);
  const rows = (queue.data ?? []) as unknown as (Pick<DocumentIssue,
    "document_id" | "lead_id" | "revision" | "signature_requested_at" | "signed_at" | "returned_at"> & {
      lead: { name: string; company: string };
      draft: { number: string; payload: ConsultantDocument["payload"] };
    })[];
  return {
    canSign, total: queue.count ?? 0, signer: skpSigner.name,
    records: rows.map(({ lead, draft, ...row }) => ({
      ...row, client: lead.company || lead.name, number: draft.number, total: draft.payload.amountIdr,
    })),
  };
}

export async function signProjectSkp(actor: string, context: DocumentContext, doc: ConsultantDocument, issue?: DocumentIssue) {
  if (!await canSignProjectSkp(actor)) throw new ConsultantError("CONSULTANT_DOCUMENT_SIGNER_FORBIDDEN", 403);
  if (doc.kind !== "skp" || !issue?.prepared_file) throw new ConsultantError("CONSULTANT_DOCUMENT_SIGNATURE_REQUIRED", 409);
  if (issue.signed_at) return summarizeDocumentIssue(issue);
  const signedAt = new Date().toISOString();
  const file = await storePdf(doc, await renderPdf(doc, true, signedAt));
  return summarizeDocumentIssue(await documentAction(actor, context, doc, "record_signature", {
    file, source: issue.prepared_file, signedAt,
  }) ?? undefined);
}

export function projectDocumentBlocker(context: DocumentContext, doc: ConsultantDocument, issues: DocumentIssue[]) {
  if (doc.kind === "skp") return issueFor(issues, doc)?.signed_at ? null : "CONSULTANT_DOCUMENT_SIGNATURE_REQUIRED";
  if (!issueFor(issues, context.skp)?.returned_at) return "CONSULTANT_DOCUMENT_RETURNED_SKP_REQUIRED";
  const bap = context.drafts.find(draft => draft.kind === "bap" && draft.term_index === doc.term_index);
  if (doc.kind === "invoice" && doc.payload.term?.basis === "after_delivery" && !issueFor(issues, bap)?.returned_at)
    return "CONSULTANT_DOCUMENT_RETURNED_BAP_REQUIRED";
  return null;
}

const email = z.email();
async function emailIdentity(context: DocumentContext) {
  const recipient = email.safeParse(context.record.email.trim().toLowerCase());
  if (!recipient.success) throw new ConsultantError("CONSULTANT_DOCUMENT_RECIPIENT_CHANGED", 409);
  const member = await readConsultantSender(context, "document");
  const reply = email.safeParse(member.email);
  if (!reply.success) throw new ConsultantError("CONSULTANT_INVALID_MEMBER", 409);
  return {
    to: recipient.data, replyTo: reply.data, senderId: member.user_id,
    from: proposalEmailSender(`${member.display_name} | BinaHub`), name: member.display_name,
  };
}

function documentEmail(doc: ConsultantDocument, locale: "id" | "en", senderName: string) {
  const name = doc.payload.fields.clientName;
  const label = locale === "id" ? documentTitles[doc.kind] : {
    skp: "Work Confirmation Letter (SKP)", bap: "Work Acceptance Record (BAP)", invoice: "Invoice",
  }[doc.kind];
  const next = locale === "id" ? {
    skp: "Mohon tinjau dan tanda tangani SKP terlampir. Setelah ditandatangani, silakan kirimkan kembali PDF melalui balasan email ini.",
    bap: "Mohon tinjau Berita Acara terlampir. Setelah kedua pihak menandatanganinya, silakan kirimkan kembali PDF melalui balasan email ini.",
    invoice: "Mohon lakukan pembayaran sesuai nominal, rekening, dan tanggal jatuh tempo pada Invoice terlampir. Silakan balas email ini jika ada pertanyaan.",
  }[doc.kind] : {
    skp: "Please review and sign the attached work confirmation, then reply to this email with the signed PDF.",
    bap: "Please review the attached acceptance record. Once both parties have signed, reply to this email with the signed PDF.",
    invoice: "Please use the amount, bank details, and due date shown in the attached invoice. Reply to this email if you have any questions.",
  }[doc.kind];
  const text = locale === "id"
    ? `Yth. Bapak/Ibu ${name},\n\nTerlampir ${label} nomor ${doc.number} untuk kegiatan bersama BinaHub.\n\n${next}\n\nTerima kasih.\n\nSalam hangat,\n${senderName}\nKonsultan BinaHub`
    : `Dear ${name},\n\nPlease find attached ${label} ${doc.number} for your engagement with BinaHub.\n\n${next}\n\nThank you.\n\nKind regards,\n${senderName}\nBinaHub Consultant`;
  return { subject: `${label} ${doc.number} | BinaHub`, text };
}

export async function documentEmailPreview(context: DocumentContext, doc: ConsultantDocument, locale: "id" | "en") {
  const { to, from, replyTo, name } = await emailIdentity(context);
  return { to, from, replyTo, ...documentEmail(doc, locale, name), filename: filename(doc) };
}

export async function performDocumentDelivery(actor: string, context: DocumentContext, doc: ConsultantDocument,
  issues: DocumentIssue[], input: z.infer<typeof documentDeliveryAction>) {
  const issue = issueFor(issues, doc);
  if (input.action === "request_signature") {
    if (doc.kind !== "skp") throw new ConsultantError("CONSULTANT_INVALID", 400);
    if (issue) return summarizeDocumentIssue(issue);
    const { bankName, bankAccountHolder, bankAccountNumber } = doc.payload.fields;
    if (!bankName || !bankAccountHolder || !bankAccountNumber) throw new ConsultantError("CONSULTANT_DOCUMENT_BANK_REQUIRED", 422);
    const file = await storePdf(doc, await renderPdf(doc, true));
    return summarizeDocumentIssue(await documentAction(actor, context, doc, input.action, { file }) ?? undefined);
  }
  if (input.action === "withdraw_signature") {
    await documentAction(actor, context, doc, input.action);
    return null;
  }
  const previous = summarizeDocumentIssue(issue);
  if (previous?.sendStatus && previous.sendStatus !== "failed") return previous;
  const blocker = projectDocumentBlocker(context, doc, issues);
  if (blocker) throw new ConsultantError(blocker, 409);
  const identity = await emailIdentity(context);
  if (input.recipient.toLowerCase() !== identity.to)
    throw new ConsultantError("CONSULTANT_DOCUMENT_RECIPIENT_CHANGED", 409);
  await assertActiveConsultantMembership(identity.senderId);
  const pdf = issue?.signed_file ? await loadPdf(issue.signed_file) : await renderPdf(doc, true);
  const file = issue?.signed_file ?? await storePdf(doc, pdf);
  const sendId = randomUUID();
  const pending = await documentAction(actor, context, doc, "send", {
    file, sendId, recipient: identity.to, senderId: identity.senderId,
  });
  if (pending?.send_id !== sendId) return summarizeDocumentIssue(pending ?? undefined);
  let sendStatus: SendStatus = "uncertain";
  let provider: string | null = null;
  try {
    const result = await sendConsultantDocumentEmail({
      ...identity, ...documentEmail(doc, input.locale, identity.name), senderName: identity.name,
      filename: filename(doc), pdf, dispatchId: sendId,
    });
    provider = result.data?.id ?? null;
    if (provider) sendStatus = "accepted";
    else if (result.error && ["validation_error", "invalid_api_key", "restricted_api_key", "rate_limit_exceeded"].includes(result.error.name))
      sendStatus = "failed";
  } catch {
    // The provider may already have accepted the message. Retain the dispatch ID.
  }
  const saved = await consultantRPC<boolean>("consultant_finish_document_send", {
    p_actor: actor, p_doc: doc.id, p_send: sendId, p_status: sendStatus, p_provider: provider,
  });
  return summarizeDocumentIssue({
    ...pending, send_status: saved ? sendStatus : "uncertain", sent_at: sendStatus === "accepted" && saved ? new Date().toISOString() : null,
  });
}

export async function uploadReturnedDocument(req: NextRequest, actor: string, context: DocumentContext, doc: ConsultantDocument,
  issue: DocumentIssue | undefined) {
  spinOrigin(req);
  const status = summarizeDocumentIssue(issue)?.sendStatus;
  if (doc.kind === "invoice" || (status !== "accepted" && status !== "uncertain"))
    throw new ConsultantError("CONSULTANT_DOCUMENT_SEND_REQUIRED", 409);
  if (req.headers.get("content-type")?.split(";")[0].trim() !== "application/pdf" || !req.body)
    throw new ConsultantError("CONSULTANT_INVALID_PDF", 400);
  const reader = req.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      size += value.length;
      if (size > maxPdfBytes) {
        await reader.cancel();
        throw new ConsultantError("CONSULTANT_DOCUMENT_PDF_TOO_LARGE", 413);
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  const bytes = Buffer.concat(chunks, size);
  if (bytes.subarray(0, 5).toString() !== "%PDF-" || !bytes.subarray(-1024).toString("latin1").includes("%%EOF"))
    throw new ConsultantError("CONSULTANT_INVALID_PDF", 400);
  const file = await storePdf(doc, bytes);
  return summarizeDocumentIssue(await documentAction(actor, context, doc, "record_return", { file }) ?? undefined);
}
