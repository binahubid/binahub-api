import { beforeEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
const mocks = vi.hoisted(() => ({ db: vi.fn(), settings: vi.fn(), send: vi.fn(), template: vi.fn() }));
vi.mock("./supabase", () => ({ createServerSupabase: mocks.db }));
vi.mock("./outbound-settings", async (original) => ({ ...await original<typeof import("./outbound-settings")>(), loadOutboundSettings: mocks.settings }));
vi.mock("./email-service", () => ({ sendOutreachEmail: mocks.send, OutreachSuppressedError: class extends Error {} }));
vi.mock("./outreach-template", () => ({ loadApprovedOutreachTemplate: mocks.template }));
import { OutreachSuppressedError } from "./email-service";
import { campaignMessageHtml, campaignMessageKey, campaignMessageText } from "./outbound-campaign-message";
import { outboundTemplateHash, processOutboundQueue, recipientBlocker, renderInitialOutreach, type OutboundProspect } from "./outbound-email";
const template = { version: "ceo-v1", subject: "Halo {{company}}", html: '<p>Yth {{name}}</p><a href="https://binahub.id/diagnosa">Diagnosa</a><a href="https://binahub.id">Website</a>' };
it("personalizes the broadcast salutation and does not repeat the honorific for an email-only import", () => {
  const draft = { ...template, html: template.html.replace("Yth {{name}}", "Yth. Bapak/Ibu {{name}},") };
  const render = (name: string) => renderInitialOutreach(draft, { name, company: null }, "https://example.com/diagnosis").html;
  expect(render("[Nama Penerima]")).toContain("Yth. Bapak/Ibu [Nama Penerima],");
  expect(render("Rina")).toContain("Yth. Bapak/Ibu Rina,");
  expect(render("Bapak/Ibu")).toContain("Yth. Bapak/Ibu,");
});
it("preserves manual email text and only inserts a tracked diagnosis link on request", () => {
  const body = "Halo {{name}}\n\nContoh <em> & teks.";
  const html = campaignMessageHtml(body);
  expect(campaignMessageText(html)).toBe(body);
  const manual = { templateKey: campaignMessageKey("11111111-1111-4111-8111-111111111111"), subject: "Diagnosis {{company}}", html };
  const recipient = { name: "A & B", company: "Uji" };
  expect(renderInitialOutreach(manual, recipient, "https://example.com/link").html)
    .toBe('<div style="line-height:1.7">Halo A &amp; B<br><br>Contoh &lt;em&gt; &amp; teks.</div>');
  expect(renderInitialOutreach({ ...manual, html: campaignMessageHtml("Daftar {{assessment_url}}") }, recipient, "https://example.com/link").html)
    .toContain('<a href="https://example.com/link">https://example.com/link</a>');
});
const source = { id: "source", lawful_basis: "legitimate_interest", retention_days: 365 };
const prospect: OutboundProspect = { id: "one", source_id: "source", campaign_id: "campaign", batch_id: "batch", name: "Rina", email: "rina@example.com", company: "Contoh", consent_status: "unknown", validation_status: "valid" };
const batch = { status: "approved", approved_by: "admin@example.com", approved_at: "2026-10-06T00:00:00Z", created_at: new Date().toISOString() };
beforeEach(() => { vi.unstubAllEnvs(); vi.resetAllMocks(); });
describe("initial outreach safety and rendering", () => {
  it("renders the revised diagnosis email with a real salutation, benefits, CTA and sign-off", () => {
    const migration = readFileSync("supabase/migrations/0110_outbound_diagnosis_email_copy.sql", "utf8");
    const html = migration.split("$email$")[1].trim();
    const email = renderInitialOutreach({ ...template, html }, { name: "Rina", company: null }, "https://api.binahub.id/api/acquisition/c/token");
    expect(email.previewHtml).toContain("Yth. Bapak/Ibu Rina,");
    expect(email.previewHtml).toContain("Pelatihan mungkin sudah menjadi agenda rutin.");
    expect(email.previewHtml.match(/<li>/g)).toHaveLength(3);
    expect(email.previewHtml).toMatch(/href="https:\/\/api\.binahub\.id\/api\/acquisition\/c\/token"[^>]*>Coba Diagnosis Gratis<\/a>/);
    expect(email.previewHtml).toContain('<a href="https://www.binahub.id/">www.binahub.id</a>');
  });
  it("personalizes approved copy safely and replaces only the diagnostic CTA", () => {
    const result = renderInitialOutreach(template, { name: '<img src=x onerror="alert(1)">', company: "A\r\nB" }, "https://api.binahub.id/api/acquisition/c/token");
    expect(result.subject).toBe("Halo A  B");
    expect(result.html).toContain("&lt;img");
    expect(result.html).toContain('href="https://api.binahub.id/api/acquisition/c/token"');
    expect(result.html).toContain('href="https://binahub.id"');
  });
  it("requires a tracked CTA, HTTPS and resolved template variables", () => {
    expect(() => renderInitialOutreach({ ...template, html: "Zonder CTA" }, prospect, "https://api.binahub.id/x")).toThrow("tautan diagnosa");
    expect(() => renderInitialOutreach(template, prospect, "javascript:alert(1)")).toThrow("HTTPS");
    expect(() => renderInitialOutreach({ ...template, html: template.html + "{{unknown}}" }, prospect, "https://api.binahub.id/x")).toThrow("variabel");
  });
  it("invalidates test approval when copy or version changes", () => {
    expect(outboundTemplateHash(template)).not.toBe(outboundTemplateHash({ ...template, html: template.html + "Berubah" }));
    expect(outboundTemplateHash(template)).not.toBe(outboundTemplateHash({ ...template, version: "v2" }));
  });
  it("checks source, campaign, consent, suppression, retention, review and recipient allowlist", () => {
    const audience = new Set([prospect.email]);
    const check = (target = prospect, origin = source, review = batch, allowed = audience, suppressed = new Set<string>()) => recipientBlocker(target, origin, "campaign", review, allowed, suppressed);
    expect(check()).toBeNull();
    expect(check({ ...prospect, source_id: "different" })).toContain("tidak sesuai");
    expect(check({ ...prospect, campaign_id: "different" })).toContain("tidak sesuai");
    expect(check({ ...prospect, validation_status: "duplicate" })).toContain("validasi");
    expect(check({ ...prospect, consent_status: "opted_out" })).toContain("Tidak boleh");
    expect(check(prospect, { ...source, lawful_basis: "consent" })).toContain("Persetujuan penerima");
    expect(check(prospect, source, { ...batch, status: "staged" })).toContain("belum disetujui");
    expect(check(prospect, source, { ...batch, created_at: "2020-01-01" })).toContain("berakhir");
    expect(check(prospect, source, batch, new Set())).toContain("Di luar alamat uji");
    expect(check(prospect, source, batch, audience, new Set([prospect.email]))).toContain("Tidak boleh");
  });
  it("never claims or sends queued emails during the technical emergency stop", async () => {
    vi.stubEnv("OUTBOUND_EMAIL_FORCE_DISABLED", "true");
    const rpc = vi.fn(); mocks.db.mockReturnValue({ rpc });
    expect(await processOutboundQueue()).toMatchObject({ processed: 0, deferred: true });
    expect(rpc).not.toHaveBeenCalled(); expect(mocks.send).not.toHaveBeenCalled();
  });
});

function workerFixture(options: { templateChanged?: boolean; optedOut?: boolean; saveFailed?: boolean } = {}) {
  for (const [key, value] of Object.entries({ FOLLOW_UP_ENFORCE_BUSINESS_WINDOW: "false", OUTBOUND_EMAIL_ENABLED: "true", RESEND_API_KEY: "test-not-a-real-key", EMAIL_FROM: "outreach@example.com", UNSUBSCRIBE_SECRET: "test".repeat(10), ACQUISITION_LINK_SECRET: "test".repeat(10), NEXT_PUBLIC_BINAHUB_API_URL: "https://api.example.com" })) vi.stubEnv(key, value);
  mocks.settings.mockResolvedValue({ enabled: true, recipientMode: "restricted", allowedEmails: [prospect.email], businessHoursOnly: false, version: 1 });
  mocks.template.mockResolvedValue({ ...template, owner: "owner", ...(options.templateChanged ? { version: "v2" } : {}) });
  mocks.send.mockResolvedValue({ data: { id: "provider-id" } });
  const updates: Array<Record<string, unknown>> = [];
  const rows: Record<string, unknown> = {
    outbound_email_jobs: { campaign_id: "campaign", requested_by: "admin@example.com", template_hash: outboundTemplateHash(template), locale: "id", settings_version: 1 },
    acquisition_campaigns: { id: "campaign", source_id: "source", channel: "email", status: "approved", approved_by: "admin", approved_at: "2026-10-06" },
    acquisition_sources: { ...source, status: "approved", active: true, channel: "outbound", approved_by: "admin", approved_at: "2026-10-06", privacy_notice_url: "https://example.com/privacy", data_owner: "owner", legal_owner: "owner" },
    pilot_release_recipients: [{ email: prospect.email }],
    acquisition_prospects: { ...prospect, ...(options.optedOut ? { consent_status: "opted_out" } : {}) },
    prospect_import_batches: batch,
    outbound_campaign_links: { id: "tracking-link" },
  };
  const rpc = vi.fn(async () => ({ data: [{ id: "delivery", job_id: "job", campaign_id: "campaign", kind: "initial", prospect_id: prospect.id, email: prospect.email, name: prospect.name, company: prospect.company }], error: null }));
  const from = (table: string) => {
    let update: Record<string, unknown> | undefined;
    const result = () => ({ data: rows[table] || null, error: options.saveFailed && update?.status === "sent" ? { message: "DB write lost" } : null });
    const query = {
      select: () => query, eq: () => query,
      insert: () => query,
      update: (value: Record<string, unknown>) => { update = value; updates.push(value); return query; },
      single: async () => result(), maybeSingle: async () => result(),
      then: (resolve: (value: ReturnType<typeof result>) => unknown) => Promise.resolve(result()).then(resolve),
    };
    return query;
  };
  mocks.db.mockReturnValue({ from, rpc });
  return { updates, rpc };
}

describe("outbound delivery worker", () => {
  it("persists provider acceptance and uses a stable per-delivery idempotency key", async () => {
    const { updates, rpc } = workerFixture();
    expect(await processOutboundQueue("job", "campaign")).toEqual({ processed: 1, deferred: false });
    expect(rpc).toHaveBeenCalledWith("claim_outbound_email", { p_job_id: "job", p_campaign_id: "campaign", p_limit: 10 });
    expect(mocks.send.mock.calls[0][5]).toEqual({ idempotencyKey: "outbound-initial-delivery", category: "marketing_initial" });
    expect(updates).toContainEqual(expect.objectContaining({ status: "sent", provider_email_id: "provider-id" }));
  });
  it.each([{ templateChanged: true }, { optedOut: true }])("rechecks approval and recipient data immediately before sending: %j", async (options) => {
    const { updates } = workerFixture(options); await processOutboundQueue();
    expect(mocks.send).not.toHaveBeenCalled(); expect(updates).toContainEqual(expect.objectContaining({ status: "blocked" }));
  });
  it("holds a provider timeout rather than retrying or claiming delivery", async () => {
    const { updates } = workerFixture(); mocks.send.mockRejectedValue(new Error("Provider timeout"));
    expect(await processOutboundQueue()).toMatchObject({ processed: 0 });
    expect(mocks.send).toHaveBeenCalledOnce(); expect(updates).toContainEqual(expect.objectContaining({ status: "uncertain" }));
    expect(updates.some((row) => row.status === "sent")).toBe(false);
  });
  it("holds an accepted send whose database confirmation could not be saved", async () => {
    const { updates } = workerFixture({ saveFailed: true }); await processOutboundQueue();
    expect(mocks.send).toHaveBeenCalledOnce(); expect(updates.at(-1)?.status).toBe("uncertain");
  });
  it("does not call an empty provider response proof of acceptance", async () => {
    const { updates } = workerFixture(); mocks.send.mockResolvedValue({ data: null }); await processOutboundQueue();
    expect(updates.at(-1)?.status).toBe("uncertain");
  });
  it("treats the last-moment suppression guard as not sent, not uncertain", async () => {
    const { updates } = workerFixture(); mocks.send.mockRejectedValue(new OutreachSuppressedError()); await processOutboundQueue();
    expect(updates.at(-1)?.status).toBe("blocked");
  });
  it("ignores legacy outbound and follow-up env toggles for a confirmed campaign", async () => {
    workerFixture(); vi.stubEnv("OUTBOUND_EMAIL_ENABLED", "false"); vi.stubEnv("FOLLOW_UP_DRY_RUN", "true"); vi.stubEnv("AUTOMATION_PILOT_ENABLED", "false");
    expect(await processOutboundQueue()).toMatchObject({ processed: 1 });
  });
  it("does not send jobs from an older settings version", async () => {
    const { updates } = workerFixture(); mocks.settings.mockResolvedValue({ enabled: true, recipientMode: "approved_list", allowedEmails: [], businessHoursOnly: false, version: 2 });
    await processOutboundQueue(); expect(mocks.send).not.toHaveBeenCalled(); expect(updates.at(-1)?.status).toBe("blocked");
  });
  it("rechecks a pause at the last read before calling the provider", async () => {
    const { updates } = workerFixture();
    mocks.settings.mockResolvedValueOnce({ enabled: true, recipientMode: "restricted", allowedEmails: [prospect.email], businessHoursOnly: false, version: 1 }).mockResolvedValue({ enabled: false, recipientMode: "restricted", allowedEmails: [prospect.email], businessHoursOnly: false, version: 2 });
    await processOutboundQueue(); expect(mocks.send).not.toHaveBeenCalled(); expect(updates.at(-1)?.status).toBe("blocked");
  });
  it("approved-list mode still enforces consent and batch approval", () => {
    expect(recipientBlocker(prospect, source, "campaign", batch, null, new Set())).toBeNull();
    expect(recipientBlocker({ ...prospect, consent_status: "opted_out" }, source, "campaign", batch, null, new Set())).toContain("Tidak boleh");
    expect(recipientBlocker(prospect, source, "campaign", { ...batch, status: "staged" }, null, new Set())).toContain("belum disetujui");
  });
});
