import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createClient } from "@supabase/supabase-js";
import { businessQueueDue, inspectOperations, publishOperationsHeartbeat } from "./operations-heartbeat";

const now = Date.parse("2026-12-29T02:10:00Z");
const ago = (minutes: number) => new Date(now - minutes * 60_000).toISOString();
const url = "https://incidents.betterstack.com/api/v1/heartbeat/test-secret";
const makeSnapshot = () => ({
  version: 1, checkedAt: ago(0), overdueMinutes: 10, workerStaleMinutes: 10,
  queues: ["team_analysis", "individual_email", "program_analysis", "program_email"].map(key => ({
    key, pending: 0, processing: 0, review: 0, overdue: 0, stalled: 0, oldestDueAt: null as string | null,
  })),
  worker: { startedAt: ago(0), finishedAt: ago(0), outcome: "ok", succeededAt: ago(0) },
});

function fixture() {
  const snapshot = makeSnapshot();
  const rows: Record<string,unknown> = {
    read_service_health_snapshot: snapshot,
    consultant_broadcast_scheduler_ready: true,
    sales_follow_up_settings: [{ enabled: true, updated_at: ago(180) }],
    automation_runs: [{ status: "succeeded", started_at: ago(10) }],
  };
  const query = vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
    const path = new URL(input instanceof Request ? input.url : input);
    const table = path.pathname.split("/").at(-1)!;
    const key = table === "outbound_email_deliveries" && path.searchParams.has("or") ? "processing" : table;
    if (rows[key] instanceof Error) throw rows[key];
    if (init?.method !== "GET" && !path.pathname.includes("/rpc/")) throw Error("UNEXPECTED_WRITE");
    return Response.json(rows[key] ?? []);
  });
  const db = createClient("https://db.invalid", "synthetic", {
    auth: { persistSession: false, autoRefreshToken: false }, global: { fetch: query },
  });
  return { db, rows, snapshot, query };
}
const send = vi.fn<typeof fetch>();
beforeEach(() => {
  vi.useFakeTimers({toFake:["Date"]});
  vi.setSystemTime(now);
  vi.stubEnv("BETTER_STACK_OPERATIONS_HEARTBEAT_URL",url);
  vi.stubEnv("VERCEL_ENV","production");
  vi.stubEnv("OUTBOUND_EMAIL_FORCE_DISABLED","false");
  vi.stubEnv("FOLLOW_UP_HOLIDAYS","");
  vi.stubGlobal("fetch",send.mockReset().mockResolvedValue(new Response(null,{status:200})));
  vi.spyOn(console,"info").mockImplementation(()=>{});
  vi.spyOn(console,"warn").mockImplementation(()=>{});
  vi.spyOn(console,"error").mockImplementation(()=>{});
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.useRealTimers();
});

describe("Operations heartbeat", () => {
  it("keeps admin reads passive, excludes client fields and only pings once after a successful check", async () => {
    const { db, query } = fixture();
    const result = await inspectOperations(db);
    expect(result).toMatchObject({ operations:"healthy", externalAlertsEnabled:true, operationalIssues:[] });
    expect(JSON.stringify(result)).not.toContain("test-secret");
    expect(send).not.toHaveBeenCalled();
    await publishOperationsHeartbeat(db, "ok");
    expect(send).toHaveBeenCalledExactlyOnceWith(url,expect.objectContaining({ method:"POST", redirect:"error", body:"OK" }));
    for (const [input, init] of query.mock.calls) {
      const path = new URL(String(input));
      expect(path.searchParams.get("select") || "").not.toMatch(/\*|recipient|email,|pdf_base64|contact|answer/);
      if (init?.method !== "GET") expect(path.pathname.split("/").at(-1)).toMatch(/^(read_service_health_snapshot|consultant_broadcast_scheduler_ready)$/);
    }
  });
  it("reports delayed AI work, a stuck PDF, an uncertain email and a failed job without exposing payloads", async () => {
    const { db, snapshot } = fixture();
    snapshot.queues[0].review = 1;
    snapshot.queues[1].review = 1;
    snapshot.queues[2].oldestDueAt = ago(5);
    snapshot.queues[3].stalled = 1;
    await publishOperationsHeartbeat(db, "ok");
    expect(send).toHaveBeenCalledExactlyOnceWith(url+"/fail",expect.objectContaining({body:expect.stringMatching(/diagnosis tim.*\n.*individu.*\n.*AI.*tertunda\n.*PDF.*batas waktu/)}));
  });
  it("does not flag short retries, does flag sustained failures and recovers", async () => {
    const { db,snapshot } = fixture();
    snapshot.queues[0].oldestDueAt=ago(4);
    snapshot.worker.outcome="degraded";
    snapshot.worker.succeededAt=ago(1);
    await publishOperationsHeartbeat(db, "degraded");
    snapshot.worker.succeededAt=ago(3);
    await publishOperationsHeartbeat(db, "degraded");
    snapshot.worker.outcome="ok";
    await publishOperationsHeartbeat(db, "ok");
    expect(send.mock.calls.map(call=>call[0])).toEqual([url,url+"/fail",url]);
  });
  it.each(["assessment_jobs","consultant_messages","consultant_notification_outbox","consultant_campaign_deliveries","consultant_document_issues","processing"])("alerts for %s without leaking queue records", async table => {
    const { db,rows } = fixture();
    rows[table]=[{status:"PRIVATE"}];
    await publishOperationsHeartbeat(db,"ok");
    expect(send).toHaveBeenCalledExactlyOnceWith(url+"/fail",expect.objectContaining({body:expect.not.stringContaining("PRIVATE")}));
  });
  it("ignores suspended, obsolete or paused outbound jobs and detects a late eligible one", async () => {
    const { db,rows } = fixture();
    const job = (enabled: boolean, version: number) => ({ kind:"initial",outbound_email_jobs:{ settings_version:2 },
      acquisition_campaigns:{outbound_campaign_settings:[{enabled, version, business_hours_only:true}]} });
    rows.outbound_email_deliveries=[job(true,1),job(false,2)];
    await publishOperationsHeartbeat(db,"ok");
    rows.outbound_email_deliveries=[job(true,2)];
    await publishOperationsHeartbeat(db,"ok");
    vi.stubEnv("OUTBOUND_EMAIL_FORCE_DISABLED","true");
    await publishOperationsHeartbeat(db,"ok");
    expect(send.mock.calls.map(call=>call[0])).toEqual([url,url+"/fail",url]);
  });
  it("observes business hours and the opening grace period in Jakarta", () => {
    const allowed=(time:string)=>businessQueueDue(Date.parse(time+"+07:00"));
    expect(allowed("2026-12-29T08:04:59")).toBe(false);
    expect(allowed("2026-12-29T08:05:00")).toBe(true);
    expect(allowed("2026-12-29T17:00:00")).toBe(false);
    expect(allowed("2026-12-27T09:00:00")).toBe(false);
  });
  it("detects missed automatic runs but honors pauses and holidays", async () => {
    const {db,rows}=fixture();
    rows.automation_runs=[];
    await publishOperationsHeartbeat(db,"ok");
    vi.stubEnv("FOLLOW_UP_HOLIDAYS","2026-12-29");
    await publishOperationsHeartbeat(db,"ok");
    vi.stubEnv("FOLLOW_UP_HOLIDAYS","");
    rows.sales_follow_up_settings=[{enabled:false}];
    await publishOperationsHeartbeat(db,"ok");
    rows.consultant_broadcast_scheduler_ready=false;
    await publishOperationsHeartbeat(db,"ok");
    expect(send.mock.calls.map(call=>call[0])).toEqual([url+"/fail",url,url,url+"/fail"]);
  });
  it("does not signal recovery on unreadable, stale or still-running work", async () => {
    const {db,snapshot,rows}=fixture();
    snapshot.worker.outcome="running";
    await publishOperationsHeartbeat(db,"ok");
    snapshot.worker.outcome="ok";
    rows.consultant_messages=new Error("PRIVATE");
    await publishOperationsHeartbeat(db,"ok");
    snapshot.checkedAt=ago(5);
    await publishOperationsHeartbeat(db,"ok");
    expect(send).not.toHaveBeenCalled();
    await publishOperationsHeartbeat(db,"error");
    expect(send).toHaveBeenCalledExactlyOnceWith(url+"/fail",expect.anything());
  });
  it("ignores missing, preview or invalid URLs and tolerates a transport failure without exposing secrets", async () => {
    const { db, query }=fixture();
    vi.stubEnv("VERCEL_ENV","preview");
    await publishOperationsHeartbeat(db,"ok");
    vi.stubEnv("VERCEL_ENV","production");
    for (const value of ["",url+"/fail",url+"?token=xyz","https://example.invalid/api/v1/heartbeat/test-secret"]) {
      vi.stubEnv("BETTER_STACK_OPERATIONS_HEARTBEAT_URL",value);
      await publishOperationsHeartbeat(db,"ok");
    }
    expect(query).not.toHaveBeenCalled();
    vi.stubEnv("BETTER_STACK_OPERATIONS_HEARTBEAT_URL",url);
    send.mockRejectedValueOnce(new Error(url));
    await expect(publishOperationsHeartbeat(db,"ok")).resolves.toBeUndefined();
    expect(send).toHaveBeenCalledTimes(1);
    expect(console.error).toHaveBeenCalledExactlyOnceWith("[Operations] HEARTBEAT_UNAVAILABLE");
  });
});
