import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
const mocks = vi.hoisted(() => ({ auth: vi.fn(), db: vi.fn(), after: vi.fn(), context: vi.fn(), process: vi.fn() }));
vi.mock("next/server", async (original) => ({ ...await original<typeof import("next/server")>(), after: mocks.after }));
vi.mock("@/lib/admin-auth", () => ({ requireAdmin: mocks.auth }));
vi.mock("@/lib/supabase", () => ({ createServerSupabase: mocks.db }));
vi.mock("@/lib/email-service", () => ({ sendOutreachEmail: vi.fn(), OutreachSuppressedError: class extends Error {} }));
vi.mock("@/lib/runtime-observability", () => ({ recordRuntimeError: vi.fn() }));
vi.mock("@/lib/outbound-email", async (original) => ({ ...await original<typeof import("@/lib/outbound-email")>(), loadOutboundContext: mocks.context, processOutboundQueue: mocks.process }));
import { DELETE, GET, POST, PATCH, PUT } from "./route";
import { campaignMessageKey } from "@/lib/outbound-campaign-message";
import { outboundTemplateHash } from "@/lib/outbound-email";
const campaignId = "11111111-1111-4111-8111-111111111111", prospectId = "22222222-2222-4222-8222-222222222222";
const requestKey = "33333333-3333-4333-8333-333333333333";
const template = { version: "approved-v1", subject: "Halo {{company}}", html: '<p>{{name}}</p><a href="https://binahub.id/diagnosa">Diagnosa</a>' };
let hasTest: boolean, duplicate: boolean, optedOut: boolean, testContact: { name: string; company: string } | null;
const testContactFilters = vi.fn();
const rpc = vi.fn();
beforeEach(() => {
  vi.resetAllMocks(); hasTest = true; duplicate = false; optedOut = false; testContact = null;
  mocks.auth.mockResolvedValue({ email: "admin@example.com" });
  mocks.context.mockResolvedValue({ ready: true, blockers: [], setupBlockers: [], template, source: { id: "source", lawful_basis: "legitimate_interest", retention_days: 365 }, audience: new Set(["target@example.com"]), settings: { enabled: true, recipientMode: "restricted", allowedEmails: ["target@example.com"], businessHoursOnly: false, version: 1 } });
  rpc.mockImplementation(async () => ({ data: { jobId: "job", queued: duplicate ? 0 : 1, duplicate }, error: null }));
  mocks.db.mockReturnValue({ rpc, from: (table: string) => {
    const rows = () => ({
      outbound_email_jobs: hasTest ? [{ id: "test-job", outbound_email_deliveries: [{ status: "sent", email: "admin@example.com" }] }] : [],
      acquisition_prospects: [{ id: prospectId, batch_id: "batch", source_id: "source", campaign_id: campaignId, name: "Rina", email: "target@example.com", company: "Contoh", validation_status: "valid", consent_status: optedOut ? "opted_out" : "unknown" }],
      prospect_import_batches: [{ id: "batch", status: "approved", approved_by: "admin", approved_at: new Date().toISOString(), created_at: new Date().toISOString() }],
      outbound_email_deliveries: [], email_suppressions: [],
    })[table] || [];
    let testContactQuery = false;
    const query = { select: (columns: string) => {
      testContactQuery = table === "acquisition_prospects" && columns === "name,company";
      return query;
    }, eq: (column: string, value: string) => {
      if (testContactQuery) testContactFilters(column, value);
      return query;
    }, gte: () => query, order: () => query, limit: () => query, in: () => query, maybeSingle: async () => ({ data: { id: campaignId, channel: "email" }, error: null }),
      then: (resolve: (value: { data: unknown[]; error: null }) => unknown) => Promise.resolve({ data: testContactQuery ? (testContact ? [testContact] : []) : rows(), error: null }).then(resolve) };
    return query;
  } });
});
const request = (override: Record<string, unknown> = {}) => new NextRequest("https://api.example.com/api/admin/acquisition/email", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "send", campaignId, locale: "id", requestKey, prospectIds: [prospectId], settingsVersion: 1, confirmation: "SEND_SELECTED_RECIPIENTS", ...override }) });
const settingsRequest = (override: Record<string, unknown> = {}) => new NextRequest("https://api.example.com/api/admin/acquisition/email", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ campaignId, enabled: true, recipientMode: "restricted", allowedEmails: ["target@example.com"], businessHoursOnly: false, expectedVersion: 0, confirmation: "SAVE_OUTBOUND_SETTINGS", ...override }) });

describe("admin initial outreach endpoint", () => {
  it("saves a campaign-specific message as escaped text without queueing an email", async () => {
    const insert = vi.fn().mockResolvedValue({ error: null });
    const campaign = { select: () => campaign, eq: () => campaign, maybeSingle: async () => ({ data: { id: campaignId } }) };
    mocks.db.mockReturnValue({ rpc, from: (table: string) => table === "acquisition_campaigns" ? campaign : { insert } });
    const response = await PUT(new NextRequest("https://api.example.com/api/admin/acquisition/email", {
      method: "PUT", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ campaignId, locale: "id", expectedVersion: null, message: { subject: "Halo {{name}}", body: "A & B\n<script>contoh</script>" } }),
    }));
    expect(response.status).toBe(200);
    expect(insert).toHaveBeenCalledWith(expect.objectContaining({
      template_key: campaignMessageKey(campaignId), locale: "id", subject_template: "Halo {{name}}",
      html_template: '<div style="line-height:1.7">A &amp; B<br>&lt;script&gt;contoh&lt;/script&gt;</div>',
    }));
    expect(rpc).not.toHaveBeenCalled();
    expect(mocks.after).not.toHaveBeenCalled();
  });

  it("cleans only explicitly selected campaign targets through the scoped database operation", async () => {
    const removal = (confirmation: string) => new NextRequest("https://api.example.com/api/admin/acquisition/email", {
      method: "DELETE", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ campaignId, prospectIds: [prospectId, prospectId], confirmation }),
    });
    expect((await DELETE(removal("WRONG"))).status).toBe(400);
    expect(rpc).not.toHaveBeenCalled();
    rpc.mockResolvedValue({ data: 1, error: null });
    expect(await (await DELETE(removal("REMOVE_INVALID_TARGETS"))).json()).toEqual({ success: true, removed: 1 });
    expect(rpc).toHaveBeenCalledWith("remove_invalid_outbound_targets", {
      p_campaign_id: campaignId, p_prospect_ids: [prospectId], p_actor: "admin@example.com",
    });
    expect(mocks.after).not.toHaveBeenCalled();
  });

  it("blocks a send when the saved manual message differs from the reviewed preview", async () => {
    const context = await mocks.context();
    const manualTemplate = { ...template, templateKey: campaignMessageKey(campaignId), subject: "Isi baru" };
    mocks.context.mockResolvedValue({ ...context, manualTemplate, template: manualTemplate });
    const response = await POST(request({ templateHash: outboundTemplateHash(template) }));
    expect(response.status).toBe(409);
    expect(rpc).not.toHaveBeenCalled();
    expect(mocks.after).not.toHaveBeenCalled();
  });
  it("denies unauthenticated readers and writers before loading privileged data", async () => {
    mocks.auth.mockResolvedValue({ error: "Not allowed", status: 403 });
    expect((await POST(request())).status).toBe(403);
    expect((await GET(new NextRequest(`https://api.example.com/api/admin/acquisition/email?campaignId=${campaignId}`))).status).toBe(403);
    expect((await PATCH(settingsRequest())).status).toBe(403);
    expect(mocks.db).not.toHaveBeenCalled();
  });
  it("validates confirmation, unique target IDs and the 50-recipient bound on the server", async () => {
    expect((await POST(request({ confirmation: "SEND_TEST_TO_MY_EMAIL" }))).status).toBe(400);
    expect((await POST(request({ prospectIds: [prospectId, prospectId] }))).status).toBe(409);
    expect((await POST(request({ prospectIds: Array(51).fill(prospectId) }))).status).toBe(400);
    expect(rpc).not.toHaveBeenCalled();
  });
  it("queues quickly and sends only after the response using the durable job", async () => {
    const response = await POST(request()); expect(response.status).toBe(202);
    expect(rpc.mock.calls[0][1]).toMatchObject({ p_request_key: requestKey, p_kind: "initial", p_recipients: [{ prospectId, email: "target@example.com" }] });
    expect(mocks.process).not.toHaveBeenCalled();
    await mocks.after.mock.calls[0][0](); expect(mocks.process).toHaveBeenCalledWith("job");
  });
  it("allows confirmed recipients without forcing a separate test", async () => {
    hasTest = false; const response = await POST(request()); expect(response.status).toBe(202);
    expect(rpc).toHaveBeenCalledWith("queue_outbound_email", expect.objectContaining({ p_recipients: [{ prospectId, name: "Rina", email: "target@example.com", company: "Contoh" }] }));
  });
  it("queues tests only to the requesting admin and rejects client-supplied addresses", async () => {
    expect((await POST(request({ action: "test", confirmation: "SEND_TEST_TO_MY_EMAIL", prospectIds: [], email: "other@example.com" }))).status).toBe(400);
    expect((await POST(request({ action: "test", confirmation: "SEND_TEST_TO_MY_EMAIL", prospectIds: [] }))).status).toBe(202);
    expect(rpc.mock.calls[0][1].p_recipients).toEqual([{ prospectId: null, name: "Rina Contoh", email: "admin@example.com", company: "BinaHub" }]);
  });
  it("uses the admin's matching campaign contact for personalization without linking the test to the prospect", async () => {
    testContact = { name: "Salma Uji", company: "PT Contoh" };
    expect((await POST(request({ action: "test", confirmation: "SEND_TEST_TO_MY_EMAIL" }))).status).toBe(202);
    expect(testContactFilters.mock.calls).toEqual([["campaign_id", campaignId], ["email", "admin@example.com"]]);
    expect(rpc.mock.calls[0][1]).toMatchObject({
      p_kind: "test",
      p_recipients: [{ prospectId: null, name: "Salma Uji", email: "admin@example.com", company: "PT Contoh" }],
    });
  });
  it("blocks revoked recipient permission and changed operational readiness", async () => {
    optedOut = true; expect((await POST(request())).status).toBe(409);
    mocks.context.mockResolvedValue({ ready: false, blockers: ["Pengiriman dijeda"], settings: { enabled: false }, setupBlockers: [] });
    expect((await POST(request())).status).toBe(409); expect(rpc).not.toHaveBeenCalled();
  });
  it("does not launch another worker for a repeated request with nothing newly queued", async () => {
    duplicate = true; expect((await POST(request())).status).toBe(202); expect(mocks.after).not.toHaveBeenCalled();
  });
  it("processes existing jobs only within the selected campaign", async () => {
    expect((await POST(request({ action: "process", confirmation: "PROCESS_APPROVED_QUEUE", prospectIds: [] }))).status).toBe(202);
    expect(rpc).not.toHaveBeenCalled(); await mocks.after.mock.calls[0][0](); expect(mocks.process).toHaveBeenCalledWith(undefined, campaignId);
  });
  it("rejects a stale or missing settings version before queueing", async () => {
    expect((await POST(request({ settingsVersion: 2 }))).status).toBe(409);
    expect((await POST(request({ settingsVersion: undefined }))).status).toBe(400);
    expect(rpc).not.toHaveBeenCalled();
  });
  it("saves settings with the verified actor, and never launches an email worker", async () => {
    expect((await PATCH(settingsRequest())).status).toBe(200);
    expect(rpc).toHaveBeenCalledWith("save_outbound_settings", expect.objectContaining({ p_actor: "admin@example.com", p_enabled: true, p_expected_version: 0 }));
    expect(mocks.after).not.toHaveBeenCalled();
  });
  it("requires confirmation and valid restricted addresses; rejects a forged actor", async () => {
    expect((await PATCH(settingsRequest({ allowedEmails: [] }))).status).toBe(400);
    expect((await PATCH(settingsRequest({ confirmation: "anything" }))).status).toBe(400);
    expect((await PATCH(settingsRequest({ actor: "ceo@example.com" }))).status).toBe(400);
    expect(rpc).not.toHaveBeenCalled();
  });
  it("allows pausing even with an empty restricted list", async () => {
    expect((await PATCH(settingsRequest({ enabled: false, allowedEmails: [] }))).status).toBe(200);
    expect(rpc.mock.calls[0][1].p_enabled).toBe(false);
  });
  it("reports concurrent settings changes instead of overwriting them", async () => {
    rpc.mockResolvedValueOnce({ error: { message: "OUTBOUND_SETTINGS_CONFLICT" } });
    expect((await PATCH(settingsRequest())).status).toBe(409);
  });
  it("activates a paused campaign only through explicit send confirmation, atomically", async () => {
    const context = await mocks.context();
    mocks.context.mockResolvedValue({ ...context, ready: false, blockers: ["Paused"], settings: { ...context.settings, enabled: false, version: 0 } });
    expect((await POST(request({ settingsVersion: 0 }))).status).toBe(409);
    expect((await POST(request({ settingsVersion: 0, activateForSelection: true }))).status).toBe(202);
    expect(rpc).toHaveBeenCalledWith("activate_and_queue_outbound_email", expect.objectContaining({ p_settings_version: 0 }));
  });
  it("does not bypass source or provider readiness when activation is requested", async () => {
    const context = await mocks.context();
    mocks.context.mockResolvedValue({ ...context, ready: false, setupBlockers: ["Source not ready"], blockers: ["Source not ready"], settings: { ...context.settings, enabled: false } });
    expect((await POST(request({ activateForSelection: true }))).status).toBe(409); expect(rpc).not.toHaveBeenCalled();
  });
});
