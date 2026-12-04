import { NextRequest } from "next/server";
import { z } from "zod";
import { documentEditor, documentForPdf, loadDocumentContext, saveDocumentDraft } from "@/lib/consultant/documents";
import {
  documentDeliveryAction, documentEmailPreview, documentSelection, downloadProjectDocument, performDocumentDelivery,
  projectDocumentBlocker, projectDocumentOverview, readDocumentIssues, selectedDocument, summarizeDocumentIssue, uploadReturnedDocument,
} from "@/lib/consultant/document-issues";
import { documentKind } from "@/lib/consultant/document-template";
import { consultantBody, ConsultantError, consultantFailure, consultantJson, requireConsultant } from "@/lib/consultant/http";

type Context = { params: Promise<{ id: string }> };
export const runtime = "nodejs";
export const maxDuration = 60;

export async function GET(req: NextRequest, ctx: Context) {
  try {
    const actor = await requireConsultant(req);
    const id = z.uuid().parse((await ctx.params).id);
    const query = req.nextUrl.searchParams;
    const context = await loadDocumentContext(actor.id, id);
    const { available, issues } = await readDocumentIssues(context.drafts);
    if (query.get("view") === "overview") return consultantJson(projectDocumentOverview(context, issues));
    const kind = documentKind.parse(query.get("kind"));
    const rawTerm = query.get("term");
    const term = rawTerm === null ? undefined : z.coerce.number().int().min(1).max(12).parse(rawTerm);
    if (query.get("format") === "pdf") {
      const doc = documentForPdf(context, kind, term);
      return downloadProjectDocument(doc, issues.find(issue => issue.document_id === doc.id));
    }
    if (query.get("view") === "email") {
      const doc = documentForPdf(context, kind, term);
      const blocker = projectDocumentBlocker(context, doc, issues);
      if (blocker) throw new ConsultantError(blocker, 409);
      const locale = z.enum(["id", "en"]).parse(query.get("locale") ?? "id");
      return consultantJson(await documentEmailPreview(context, doc, locale));
    }
    const editor = documentEditor(context, kind, term);
    const doc = context.drafts.find(draft => draft.id === editor.saved?.id);
    const issue = summarizeDocumentIssue(issues.find(issue => issue.document_id === doc?.id));
    return consultantJson({
      ...editor, delivery: { available, issue, blockedBy: doc && !editor.saved?.stale ? projectDocumentBlocker(context, doc, issues) : null },
    });
  } catch (error) {
    return consultantFailure(error);
  }
}

export async function POST(req: NextRequest, ctx: Context) {
  try {
    const actor = await requireConsultant(req);
    const id = z.uuid().parse((await ctx.params).id);
    const raw = await consultantBody(req);
    if (!raw || typeof raw !== "object" || !("action" in raw)) return consultantJson(await saveDocumentDraft(actor.id, id, raw));
    const input = documentDeliveryAction.parse(raw);
    const context = await loadDocumentContext(actor.id, id);
    const doc = selectedDocument(context, input);
    const { available, issues } = await readDocumentIssues(context.drafts);
    if (!available) throw new ConsultantError("CONSULTANT_SETUP_REQUIRED", 503);
    return consultantJson(await performDocumentDelivery(actor.id, context, doc, issues, input));
  } catch (error) {
    return consultantFailure(error);
  }
}

export async function PUT(req: NextRequest, ctx: Context) {
  try {
    const actor = await requireConsultant(req);
    const id = z.uuid().parse((await ctx.params).id);
    const selected = documentSelection.extend({
      termIndex: z.coerce.number().int().min(0).max(12),
      revision: z.coerce.number().int().positive(),
      confirmed: z.literal("1"),
    }).parse(Object.fromEntries(req.nextUrl.searchParams));
    const context = await loadDocumentContext(actor.id, id);
    const doc = selectedDocument(context, selected);
    const { available, issues } = await readDocumentIssues(context.drafts);
    if (!available) throw new ConsultantError("CONSULTANT_SETUP_REQUIRED", 503);
    return consultantJson(await uploadReturnedDocument(req, actor.id, context, doc,
      issues.find(issue => issue.document_id === doc.id)));
  } catch (error) {
    return consultantFailure(error);
  }
}
