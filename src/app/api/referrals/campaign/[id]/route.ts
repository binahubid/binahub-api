import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { destinations, type Destination } from "@/lib/consultant/broadcast";
import { readReferralVisit, referralCookie, referralRpc } from "@/lib/referrals";

type Visit = { destination: Destination; visitId?: string; expiresAt?: string };

export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const id = z.uuid().safeParse((await params).id);
  let visit: Visit | null = null;
  if (id.success) {
    visit = await referralRpc<Visit | null>("consultant_campaign_visit", {
      p_campaign: id.data, p_existing: readReferralVisit(request),
    }).catch(() => null);
  }
  const response = NextResponse.redirect(visit ? destinations[visit.destination] : "https://binahub.id/", {
    status: 302, headers: { "Cache-Control": "no-store", "Referrer-Policy": "no-referrer" },
  });
  if (visit?.visitId && visit.expiresAt) {
    response.cookies.set(referralCookie, visit.visitId, {
      domain: "binahub.id", path: "/", httpOnly: true, secure: true, sameSite: "lax",
      expires: new Date(visit.expiresAt),
    });
  }
  return response;
}
