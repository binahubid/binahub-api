import { afterEach, expect, it, vi } from "vitest";

const send = vi.hoisted(() => vi.fn());
vi.mock("resend", () => ({ Resend: class { emails = { send }; } }));
vi.mock('@/lib/supabase', () => ({ createServerSupabase: vi.fn() }));
import { GET } from "@/app/api/consultation/book/route";
import { sendReviewedInquiryReply } from "./email-service";

afterEach(() => {
  vi.unstubAllEnvs();
  send.mockReset();
});

it("sends the same BinaHub booking URL in HTML and plain text", async () => {
  send.mockResolvedValue({ data: { id: "mocked-inquiry" }, error: null });
  await sendReviewedInquiryReply({
    to: "reader@example.invalid", name: "Pembaca Contoh", subject: "Konsultasi BinaHub",
    body: "Terima kasih sudah menghubungi BinaHub.",
  });
  const payload = send.mock.calls[0][0];
  const bookingUrl = "https://api.binahub.id/api/consultation/book";
  expect(payload.html).toContain(`href="${bookingUrl}"`);
  expect(payload.html).not.toContain("cal.com");
  expect(payload.text).toContain(bookingUrl);
});

it.each([
  ["https://app.cal.com/binahub/meeting?location=online", "https://app.cal.com/binahub/meeting?location=online"],
  ["https://cal.com.example.invalid/binahub/meeting", "https://cal.com/binahub/konsultasi"],
])("redirects only to the configured Cal.com event or the existing BinaHub fallback", (configured, target) => {
  vi.stubEnv("CALCOM_BOOKING_URL", configured);
  const response = GET();
  expect(response.status).toBe(307);
  expect(response.headers.get("location")).toBe(target);
  expect(response.headers.get("cache-control")).toBe("no-store");
});
