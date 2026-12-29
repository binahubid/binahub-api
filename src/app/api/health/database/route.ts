import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

let pending: Promise<boolean> | undefined;

async function canReadDatabase(): Promise<boolean> {
  try {
    // Load inside the guard so missing Supabase settings also yield a safe 503.
    const { createServerSupabase } = await import("@/lib/supabase");
    // The primary key cannot be null. Require an exact count without reading
    // any assessment records or scanning the full queue.
    const result = await createServerSupabase()
      .from("assessment_jobs")
      .select("assessment_id", { head: true, count: "exact" })
      .is("assessment_id", null)
      .abortSignal(AbortSignal.timeout(4000))
      .retry(false);
    return result.status === 200 && !result.error && result.count === 0;
  } catch {
    return false;
  }
}

export async function GET() {
  pending ??= canReadDatabase().finally(() => {
    pending = undefined;
  });
  const ready = await pending;
  return NextResponse.json(
    {
      status: ready ? "ok" : "degraded",
      service: "binahub-api",
      check: "database",
      database: ready ? "ok" : "unavailable",
    },
    {
      status: ready ? 200 : 503,
      headers: { "Cache-Control": "no-store, max-age=0" },
    },
  );
}
