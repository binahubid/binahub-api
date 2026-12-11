import { NextRequest, NextResponse } from "next/server";
import { requireWorker } from "@/lib/transformation/auth";

export async function POST(req: NextRequest) {
  const worker = requireWorker(req);
  if ("error" in worker) return NextResponse.json({ success: false, error: worker.error }, { status: worker.status });
  return NextResponse.json({ success: true, processed: 0, outcome: "paused" });
}
