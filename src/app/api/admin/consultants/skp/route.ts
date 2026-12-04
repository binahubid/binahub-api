import { NextRequest } from "next/server";
import { z } from "zod";
import { requireAdmin } from "@/lib/admin-auth";
import { loadDocumentContext } from "@/lib/consultant/documents";
import { documentSelection, downloadProjectDocument, listSkpSigningQueue, readDocumentIssues, selectedDocument, signProjectSkp } from "@/lib/consultant/document-issues";
import { consultantBody, ConsultantError, consultantFailure, consultantJson } from "@/lib/consultant/http";

export const runtime = "nodejs";
export const maxDuration = 60;
const signatureRequest = documentSelection.extend({
  kind: z.literal("skp"), termIndex: z.literal(0), leadId: z.uuid(), confirmed: z.literal(true),
}).strict();

export async function GET(req: NextRequest) {
  const admin = await requireAdmin(req);
  if ("error" in admin) return consultantJson({ error: admin.error }, admin.status);
  try {
    const query = req.nextUrl.searchParams;
    if (query.get("format") !== "pdf") {
      const page = z.coerce.number().int().min(0).max(10000).parse(query.get("page") ?? "0");
      return consultantJson(await listSkpSigningQueue(admin.userId, page));
    }
    const context = await loadDocumentContext(admin.userId, z.uuid().parse(query.get("leadId")));
    const doc = selectedDocument(context, {
      kind: "skp", termIndex: 0, documentId: z.uuid().parse(query.get("documentId")),
      revision: z.coerce.number().int().positive().parse(query.get("revision")),
    });
    const { issues } = await readDocumentIssues(context.drafts);
    const issue = issues.find(issue => issue.document_id === doc.id);
    if (!issue?.prepared_file) throw new ConsultantError("CONSULTANT_NOT_FOUND", 404);
    return downloadProjectDocument(doc, issue);
  } catch (error) {
    return consultantFailure(error);
  }
}

export async function POST(req: NextRequest) {
  const admin = await requireAdmin(req);
  if ("error" in admin) return consultantJson({ error: admin.error }, admin.status);
  try {
    const input = signatureRequest.parse(await consultantBody(req));
    const context = await loadDocumentContext(admin.userId, input.leadId);
    const doc = selectedDocument(context, input);
    const { issues } = await readDocumentIssues(context.drafts);
    return consultantJson(await signProjectSkp(admin.userId, context, doc,
      issues.find(issue => issue.document_id === doc.id)));
  } catch (error) {
    return consultantFailure(error);
  }
}
