import "server-only";
import { createServerSupabase } from "@/lib/supabase";
import { assertDiscountApproved } from "./discount";
import { ConsultantError, consultantRPC } from "./http";
import { readConsultation } from "./service";
import type { DeliveryPreparation } from "./delivery";
import type { ProposalSnapshot } from "./proposal";
import {
  defaultDocumentWording, documentDate, documentDraftInput, documentTitles, documentWording, formatToday,
  invoiceNote, legacyBapIntroduction, skpSigner,
  type DocumentFields, type DocumentKind, type PaymentTerm,
} from "./document-template";

export type ConsultantDocument = {
  id: string;
  kind: DocumentKind;
  term_index: number;
  number: string;
  revision: number;
  skp_revision: number | null;
  updated_at: string;
  payload: {
    fields: DocumentFields;
    content: string;
    amountIdr: number;
    term?: PaymentTerm;
    skpNumber?: string;
  };
};

export async function loadDocumentContext(actor: string, leadId: string) {
  const detail = await readConsultation(actor, leadId);
  const { record, workspace } = detail;
  if (!record.canEdit) throw new ConsultantError("CONSULTANT_NOT_ASSIGNED", 403);
  const handoff = record.handoff as { delivery?: DeliveryPreparation } | null;
  const agreement = handoff?.delivery ?? workspace?.delivery_preparation;
  const proposal = agreement?.confirmed ? detail.proposals.find(p => p.id === agreement.proposalId && p.status === "sent") : null;
  const snapshot = proposal?.snapshot as ProposalSnapshot | undefined;
  if (!proposal || !snapshot?.total || !Number.isSafeInteger(snapshot.total) || snapshot.total < 1 ||
    !agreement?.startDate || !agreement.endDate || !workspace || record.stage === "lost")
    throw new ConsultantError("CONSULTANT_DOCUMENT_AGREEMENT_REQUIRED", 409);
  await assertDiscountApproved(proposal.id, snapshot);
  const { data, error } = await createServerSupabase().from("consultant_document_drafts")
    .select("id,kind,term_index,number,revision,skp_revision,updated_at,payload").eq("proposal_id", proposal.id);
  if (error) throw new ConsultantError("CONSULTANT_SETUP_REQUIRED", 503);
  const drafts = data as ConsultantDocument[];
  return { record, workspace, agreement, proposal, snapshot, total: snapshot.total, drafts, skp: drafts.find(d => d.kind === "skp") };
}

export type DocumentContext = Awaited<ReturnType<typeof loadDocumentContext>>;
type Context = DocumentContext;

function draftStatus(draft?: ConsultantDocument, skpRevision?: number) {
  return draft ? {
    id: draft.id,
    revision: draft.revision,
    updatedAt: draft.updated_at,
    stale: draft.kind !== "skp" && draft.skp_revision !== skpRevision,
  } : null;
}

export function documentOverview({ drafts, skp, total }: Pick<Context, "drafts" | "skp" | "total">) {
  return {
    total,
    skp: draftStatus(skp),
    terms: (skp?.payload.fields.terms ?? []).map((term, index) => {
      const termIndex = index + 1;
      const find = (kind: DocumentKind) => draftStatus(
        drafts.find(draft => draft.kind === kind && draft.term_index === termIndex), skp?.revision,
      );
      return {
        ...term, index: termIndex,
        invoice: find("invoice"),
        bap: term.basis === "after_delivery" ? find("bap") : null,
      };
    }),
  };
}

function bankDetails(fields?: DocumentFields) {
  return {
    bankName: fields?.bankName || "",
    bankAccountHolder: fields?.bankAccountHolder || "",
    bankAccountNumber: fields?.bankAccountNumber || "",
  };
}

function termForDocument(context: Context, kind: DocumentKind, termIndex: number) {
  if (kind === "skp") {
    if (termIndex !== 0) throw new ConsultantError("CONSULTANT_INVALID", 400);
    return;
  }
  const term = context.skp?.payload.fields.terms[termIndex - 1];
  if (!context.skp) throw new ConsultantError("CONSULTANT_DOCUMENT_SKP_REQUIRED", 409);
  if (!term || (kind === "bap" && term.basis !== "after_delivery"))
    throw new ConsultantError("CONSULTANT_DOCUMENT_TERM_UNAVAILABLE", 409);
  return term;
}

export function documentEditor(context: Context, kind: DocumentKind, termIndex?: number) {
  const { record, workspace, agreement, proposal, snapshot, drafts, skp, total } = context;
  const terms = skp?.payload.fields.terms ?? [];
  const availableTerms = terms.flatMap((term, index) =>
    kind !== "bap" || term.basis === "after_delivery" ? [{ ...term, index: index + 1 }] : []);
  const selectedTerm = kind === "skp" ? 0 : termIndex ?? availableTerms[0]?.index;
  const term = selectedTerm === undefined ? undefined : termForDocument(context, kind, selectedTerm);
  const saved = drafts.find(d => d.kind === kind && d.term_index === selectedTerm);
  const skpFields = skp?.payload.fields;
  const bank = bankDetails(kind === "bap" ? undefined : skpFields);
  const programs = snapshot.programs.map(p => p.name).join(", ");
  const start = documentDate(agreement.startDate!);
  const schedule = agreement.startDate === agreement.endDate ? start : `${start} – ${documentDate(agreement.endDate!)}`;
  const defaults: DocumentFields = {
    title: kind === "skp" ? `${documentTitles.skp} – ${programs}`.slice(0, 250) : documentTitles[kind],
    number: `BH/${kind.toUpperCase()}/${proposal.id.replaceAll("-", "").slice(0, 12).toUpperCase()}${term ? "/" + selectedTerm : ""}`,
    issuedOn: formatToday(),
    issuedPlace: skpFields?.issuedPlace || "",
    clientName: skpFields?.clientName || record.name || "",
    clientRole: skpFields?.clientRole || "",
    clientCompany: skpFields?.clientCompany || record.company || record.name || "",
    clientAddress: skpFields?.clientAddress || "",
    senderName: kind === "skp" ? skpSigner.name : record.assigneeName,
    senderRole: kind === "skp" ? skpSigner.role : "Konsultan BinaHub",
    senderDomicile: "",
    senderCaption: kind === "bap" ? "PIHAK PERTAMA" : "Hormat kami",
    clientCaption: kind === "bap" ? "PIHAK KEDUA" : "Disetujui oleh",
    purchaseOrder: skpFields?.purchaseOrder || "",
    paymentInstructions: kind === "bap" ? "" : skpFields?.paymentInstructions || "",
    ...bank,
    wording: defaultDocumentWording(kind, {
      client: skpFields?.clientName || record.name, programs, schedule, location: agreement.location,
      scope: agreement.scope || snapshot.scopeNote, participants: snapshot.participants,
    }),
    terms: kind === "skp" ? [{ name: "Pelunasan", amountIdr: total, dueOn: "", basis: "after_delivery" }] : [],
    items: kind === "invoice" && term ? [{ description: `${term.name} – ${programs}`.slice(0, 400), quantity: 1, unitPriceIdr: term.amountIdr }] : [],
  };
  return {
    kind, proposalId: proposal.id, proposalRevision: proposal.revision,
    workspaceVersion: workspace.version, skpRevision: kind === "skp" ? null : skp?.revision ?? null,
    company: record.company || record.name, total, selectedTerm: selectedTerm ?? null, term, availableTerms,
    hasSkp: !!skp,
    fields: {
      ...defaults, ...saved?.payload.fields,
      ...(kind === "skp" ? {} : bank),
      ...(kind === "bap" && saved?.payload.fields.wording.startsWith(legacyBapIntroduction) ? {
        wording: saved.payload.fields.wording.slice(legacyBapIntroduction.length).trimStart(),
      } : {}),
      ...(kind === "invoice" ? { wording: invoiceNote(saved?.payload.fields.wording ?? "") } : {}),
      ...(kind === "skp" ? { senderName: skpSigner.name, senderRole: skpSigner.role } : {}),
    },
    saved: draftStatus(saved, skp?.revision),
  };
}

export async function saveDocumentDraft(actor: string, leadId: string, raw: unknown) {
  const input = documentDraftInput.parse(raw);
  const { kind, termIndex } = input;
  const context = await loadDocumentContext(actor, leadId);
  if (input.proposalId !== context.proposal.id) throw new ConsultantError("CONSULTANT_CONFLICT", 409);
  const term = termForDocument(context, kind, termIndex);
  const fields = kind === "skp" ? { ...input.fields, senderName: skpSigner.name, senderRole: skpSigner.role } : {
    ...input.fields,
    ...bankDetails(kind === "invoice" ? context.skp?.payload.fields : undefined),
  };
  if (kind === "skp" && (fields.bankName || fields.bankAccountHolder || fields.bankAccountNumber)
    && !(fields.bankName && fields.bankAccountHolder && fields.bankAccountNumber))
    throw new ConsultantError("CONSULTANT_DOCUMENT_BANK_REQUIRED", 422);
  if (kind === "skp" && (!fields.terms.length || fields.terms.reduce((sum, item) => sum + item.amountIdr, 0) !== context.total))
    throw new ConsultantError("CONSULTANT_DOCUMENT_TERM_TOTAL", 422);
  if (kind === "invoice" && (!fields.items.length || fields.items.reduce((sum, item) => sum + item.quantity * item.unitPriceIdr, 0) !== term!.amountIdr))
    throw new ConsultantError("CONSULTANT_DOCUMENT_INVOICE_TOTAL", 422);
  if (kind === "invoice" && fields.issuedOn > term!.dueOn)
    throw new ConsultantError("CONSULTANT_DOCUMENT_INVOICE_DATE", 422);
  const tokens = kind === "skp" ? ["[[NILAI]]", "[[TERMIN]]"] : kind === "bap" ? ["[[NILAI]]"] : [];
  if (tokens.some(token => fields.wording.split(token).length !== 2))
    throw new ConsultantError("CONSULTANT_DOCUMENT_PLACEHOLDER", 422);
  const amountIdr = term?.amountIdr ?? context.total;
  const content = documentWording(kind, fields, context.total, term);
  const doc = await consultantRPC<ConsultantDocument>("consultant_save_document_draft", {
    p_actor: actor, p_lead: leadId, p_workspace_version: input.workspaceVersion, p_proposal: input.proposalId,
    p_kind: kind, p_term: termIndex, p_number: fields.number, p_revision: input.revision, p_skp_revision: input.skpRevision,
    p_payload: { fields, content, amountIdr, ...(term ? { term, skpNumber: context.skp?.number } : {}) },
  });
  return { id: doc.id, revision: doc.revision, updatedAt: doc.updated_at, stale: false };
}

export function documentForPdf(context: Context, kind: DocumentKind, termIndex?: number) {
  const index = kind === "skp" ? 0 : termIndex;
  if (index === undefined) throw new ConsultantError("CONSULTANT_DOCUMENT_TERM_UNAVAILABLE", 409);
  termForDocument(context, kind, index);
  const doc = context.drafts.find(d => d.kind === kind && d.term_index === index);
  if (!doc) throw new ConsultantError("CONSULTANT_NOT_FOUND", 404);
  if (kind !== "skp" && doc.skp_revision !== context.skp?.revision)
    throw new ConsultantError("CONSULTANT_DOCUMENT_SOURCE_CHANGED", 409);
  return doc;
}
