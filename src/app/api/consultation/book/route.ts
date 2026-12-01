import { referralBookingDestination } from "@/lib/referrals";

// The destination comes from the configured Cal.com event. Email links carry no visitor data.
export function GET() {
  const destination = referralBookingDestination() ?? new URL("https://cal.com/binahub/konsultasi");
  return new Response(null, {
    status: 307,
    headers: { Location: destination.href, "Cache-Control": "no-store", "Referrer-Policy": "no-referrer" },
  });
}
