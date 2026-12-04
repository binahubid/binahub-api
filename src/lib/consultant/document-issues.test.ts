import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createHash } from "node:crypto";
import { NextRequest } from "next/server";
import type { ConsultantDocument, DocumentContext } from "./documents";
import { performDocumentDelivery, uploadReturnedDocument, type DocumentIssue } from "./document-issues";

const io = vi.hoisted(() => ({ rpc: vi.fn(), upload: vi.fn(), download: vi.fn(), send: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase", () => ({
  createServerSupabase: () => ({ rpc: io.rpc, storage: { from: () => ({ upload: io.upload, download: io.download }) } }),
}));
vi.mock("@/lib/email-service", () => ({ sendConsultantDocumentEmail: io.send }));
vi.mock("./membership", () => ({ assertActiveConsultantMembership: vi.fn(), ConsultantMembershipError: class extends Error {} }));
vi.mock("./messages", () => ({
  readConsultantSender: async () => ({
    user_id: "00000000-0000-4000-8000-000000000003", display_name: "Konsultan Contoh", email: "konsultan@example.invalid",
  }),
}));

const actor = "00000000-0000-4000-8000-000000000003";
const id = "00000000-0000-4000-8000-000000000009";
const lead = "00000000-0000-4000-8000-000000000002";
const account = "client@example.invalid";
const pdf = Buffer.from("%PDF-1.7\nSYNTHETIC PDF\n%%EOF");
const path = `${id}/1/${createHash("sha256").update(pdf).digest("hex")}.pdf`;
const draft = {
  id, kind: "skp", number: "BH/SKP/CONTOH", revision: 1, term_index: 0,
  payload: { fields: { clientName: "Nadia Contoh" } },
} as ConsultantDocument;
const context = {
  record: { id: lead, email: account, assigneeId: actor },
  workspace: { version: 3 }, skp: draft, drafts: [draft],
} as DocumentContext;
const issue: DocumentIssue = {
  document_id: id, lead_id: lead, revision: 1, signature_requested_at: "2026-12-04T00:00:00Z",
  prepared_file: path, signed_file: path, signed_at: "2026-12-04T01:00:00Z", returned_file: null, returned_at: null,
  send_id: null, send_status: null, send_started_at: null, recipient: null, sent_file: null, sent_at: null,
};
const sendAction = { action: "send", locale: "id", kind: "skp", termIndex: 0, revision: 1, documentId: id, recipient: account } as const;

describe("consultant document delivery", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    io.download.mockResolvedValue({ data: new Blob([new Uint8Array(pdf)]), error: null });
    io.upload.mockResolvedValue({ error: null });
    io.rpc.mockImplementation(async (name: string, args: Record<string, unknown>) => ({
      error: null,
      data: name === "consultant_finish_document_send" ? true : {
        ...issue, send_id: (args.p_data as { sendId?: string }).sendId, recipient: account,
        send_status: "sending", send_started_at: new Date().toISOString(),
      },
    }));
  });
  afterEach(() => vi.unstubAllEnvs());

  it("sends the approved bytes to the saved client and records the provider acknowledgement", async () => {
    io.send.mockResolvedValue({ data: { id: "synthetic-provider-ack" } });
    await expect(performDocumentDelivery(actor, context, draft, [issue], sendAction))
      .resolves.toMatchObject({ sendStatus: "accepted", recipient: account });
    expect(io.download).toHaveBeenCalledWith(path);
    expect(io.send).toHaveBeenCalledWith(expect.objectContaining({
      to: account, replyTo: "konsultan@example.invalid", senderName: "Konsultan Contoh",
      pdf, filename: "BH-SKP-CONTOH.pdf", subject: expect.stringContaining("BH/SKP/CONTOH"),
    }));
    expect(io.rpc).toHaveBeenLastCalledWith("consultant_finish_document_send", expect.objectContaining({
      p_status: "accepted", p_provider: "synthetic-provider-ack",
    }));
  });

  it("does not send to a changed recipient or retry an uncertain dispatch", async () => {
    await expect(performDocumentDelivery(actor, context, draft, [issue], { ...sendAction, recipient: "unexpected@example.invalid" }))
      .rejects.toThrow("CONSULTANT_DOCUMENT_RECIPIENT_CHANGED");
    const uncertain = { ...issue, send_status: "uncertain" as const };
    await expect(performDocumentDelivery(actor, context, draft, [uncertain], sendAction)).resolves.toMatchObject({ sendStatus: "uncertain" });
    expect(io.send).not.toHaveBeenCalled();
    expect(io.upload).not.toHaveBeenCalled();
  });

  it("rejects a non-PDF upload before writing to private storage", async () => {
    const req = new NextRequest("https://example.invalid/documents", {
      method: "PUT", headers: { "Content-Type": "application/pdf" }, body: "not a PDF",
    });
    await expect(uploadReturnedDocument(req, actor, context, draft, { ...issue, send_status: "accepted" }))
      .rejects.toThrow("CONSULTANT_INVALID_PDF");
    expect(io.upload).not.toHaveBeenCalled();
  });
});
