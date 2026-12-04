import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { documentEditor, documentForPdf, documentOverview, loadDocumentContext, saveDocumentDraft } from "@/lib/consultant/documents";
import { documentKind } from "@/lib/consultant/document-template";
import { consultantBody, consultantFailure, consultantHeaders, consultantJson, requireConsultant } from "@/lib/consultant/http";

type Context = { params: Promise<{ id: string }> };
export const runtime = "nodejs";

export async function GET(req: NextRequest, ctx: Context) {
  try {
    const actor = await requireConsultant(req);
    const id = z.uuid().parse((await ctx.params).id);
    if (req.nextUrl.searchParams.get("view") === "overview") {
      return consultantJson(documentOverview(await loadDocumentContext(actor.id, id)));
    }
    const kind = documentKind.parse(req.nextUrl.searchParams.get("kind"));
    const rawTerm = req.nextUrl.searchParams.get("term");
    const term = rawTerm === null ? undefined : z.coerce.number().int().min(1).max(12).parse(rawTerm);
    const context = await loadDocumentContext(actor.id, id);
    if (req.nextUrl.searchParams.get("format") !== "pdf") return consultantJson(documentEditor(context, kind, term));
    const doc = documentForPdf(context, kind, term);
    const { renderConsultantDocument } = await import("@/lib/consultant/document-pdf");
    const pdf = await renderConsultantDocument(doc);
    const filename = `Draf-${doc.number.replace(/[^a-z0-9._-]/gi, "-")}.pdf`;
    return new NextResponse(new Uint8Array(pdf), {
      headers: {
        ...consultantHeaders, "Content-Type": "application/pdf",
        "Content-Disposition": `attachment; filename="${filename}"`,
        "Access-Control-Expose-Headers": "Content-Disposition",
      },
    });
  } catch (error) {
    return consultantFailure(error);
  }
}

export async function POST(req: NextRequest, ctx: Context) {
  try {
    const actor = await requireConsultant(req);
    const id = z.uuid().parse((await ctx.params).id);
    return consultantJson(await saveDocumentDraft(actor.id, id, await consultantBody(req)));
  } catch (error) {
    return consultantFailure(error);
  }
}
