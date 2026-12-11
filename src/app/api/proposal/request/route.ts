import { NextRequest, NextResponse } from "next/server";
import { enforceRateLimit } from "@/lib/rate-limit";
import { proposalRequestPage } from "@/lib/proposal-request-page";

export async function GET(req: NextRequest) {
  const limited = await enforceRateLimit(req, "proposal-request", 30, 60 * 60);
  if (limited) return limited;
  return new NextResponse(proposalRequestPage({
    state: "paused",
    title: "Konsultasikan hasil diagnosis Anda",
    message: "Tim BinaHub dapat membantu Anda memahami hasil diagnosis dan menentukan langkah pengembangan. Silakan pilih jadwal konsultasi.",
  }), {
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "private, no-store",
      "Referrer-Policy": "no-referrer",
      "X-Robots-Tag": "noindex, nofollow, noarchive",
      "X-Content-Type-Options": "nosniff",
    },
  });
}

// Old forms and repeated submissions now lead to the consultation page.
export async function POST(req: NextRequest) {
  return NextResponse.redirect(new URL("/api/proposal/request", req.url), {
    status: 303,
    headers: { "Cache-Control": "private, no-store", "Referrer-Policy": "no-referrer" },
  });
}
