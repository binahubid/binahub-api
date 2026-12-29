import { loadServiceHealth } from "./service-health";
import { outboundEmergencyStopped } from "./outbound-settings";
import { evaluateFollowUpWindow, followUpWindowFromEnvironment } from "./follow-up-policy";

type Db = Parameters<typeof loadServiceHealth>[0];
type Snapshot = Awaited<ReturnType<typeof loadServiceHealth>>;
type Ready = Extract<Snapshot, { readiness: "ready" }>;

const minute = 60_000;
const maxWait = 5 * minute;
const incomplete = "Pemeriksaan antrean tidak lengkap";
const queueNames = {
  team_analysis: "Analisis, PDF dan email diagnosis tim",
  individual_email: "Email diagnosis individu",
  program_analysis: "Analisis AI rekomendasi program",
  program_email: "PDF dan email rekomendasi program",
};

// Only fixed operational labels may leave the server. Never include a job,
// provider error, recipient, document, or any part of the monitoring URL.
function endpoint() {
  if (process.env.VERCEL_ENV && process.env.VERCEL_ENV !== "production") return null;
  const url = process.env.BETTER_STACK_OPERATIONS_HEARTBEAT_URL?.trim();
  return url && /^https:\/\/incidents\.betterstack\.com\/api\/v1\/heartbeat\/[A-Za-z0-9_-]+$/.test(url)
    ? url : null;
}

export function reportIssues(snapshot: Ready) {
  const now = Date.parse(snapshot.checkedAt);
  const issues: string[] = [];
  const { state, succeededAt, startedAt } = snapshot.worker;
  if (["failed", "stale", "never_seen"].includes(state) ||
      (state === "running" && startedAt && Date.parse(startedAt) <= now - 4 * minute) ||
      (state === "degraded" && (!succeededAt || Date.parse(succeededAt) <= now - 3 * minute))) {
    issues.push("Pemroses laporan dan tugas otomatis bermasalah");
  }
  for (const q of snapshot.queues) {
    const label = queueNames[q.key];
    if (q.overdue || (q.oldestDueAt && Date.parse(q.oldestDueAt) <= now - maxWait))
      issues.push(label + " tertunda");
    if (q.stalled) issues.push(label + " melewati batas waktu");
    if (q.review) issues.push(label + " gagal atau perlu ditinjau");
  }
  return issues;
}

// Match claim_outbound_email in SQL 0061. Jobs left overnight have five
// minutes from opening time before they count as late. Tests bypass the window.
export function businessQueueDue(now: number) {
  const jakarta = new Date(now + 7 * 60 * minute);
  const time = jakarta.getUTCHours() * 60 + jakarta.getUTCMinutes();
  const day = jakarta.getUTCDay();
  return day > 0 && day < 6 && time >= 485 && time < 1020;
}

type Settings = { enabled: boolean; business_hours_only: boolean; version: number };
type Job = { settings_version: number };
type Campaign = { outbound_campaign_settings: Settings | Settings[] };
type Delivery = {
  kind: string;
  outbound_email_jobs: Job | Job[];
  acquisition_campaigns: Campaign | Campaign[];
};
function first<T>(value: T | T[]) { return Array.isArray(value) ? value[0] : value; }

async function followUpIssue(db: Db, now: number, signal: AbortSignal) {
  // The sales scheduler runs every quarter hour. Check the last slot whose
  // grace period elapsed, even if the next slot hasn't opened yet.
  const interval = 15 * minute;
  const expected = Math.floor((now - maxWait) / interval) * interval;
  if (process.env.FOLLOW_UP_ENFORCE_BUSINESS_WINDOW !== "false" &&
      !evaluateFollowUpWindow(new Date(expected), followUpWindowFromEnvironment()).allowed) return null;
  const [settings, runs] = await Promise.all([
    db.from("sales_follow_up_settings").select("enabled,updated_at").eq("id",true).limit(1).abortSignal(signal).retry(false),
    db.from("automation_runs").select("status,started_at").eq("workflow_key","follow_up_scheduler")
      .eq("trigger_source","supabase-cron").eq("dry_run",false).gte("started_at",new Date(expected).toISOString())
      .order("started_at",{ascending:false}).limit(1).abortSignal(signal).retry(false),
  ]);
  const control = settings.data?.[0];
  if (settings.error || !control) return incomplete;
  if (!control.enabled || Date.parse(control.updated_at) > expected) return null;
  if (runs.error || !runs.data) return incomplete;
  const run = runs.data[0];
  if (!run || (run.status === "running" && Date.parse(run.started_at) <= now - maxWait))
    return "Tindak lanjut penjualan otomatis tertunda";
  return ["partial","failed"].includes(run.status) ? "Tindak lanjut penjualan perlu ditinjau" : null;
}

async function readExtraIssues(db: Db, now: number) {
  const due = new Date(now - maxWait).toISOString();
  const current = new Date(now).toISOString();
  const signal = AbortSignal.timeout(4000);
  const expired = "and(status.eq.processing,or(lease_until.is.null,lease_until.lte." + current + "))";
  const overdue = (column: string, status = "queued") =>
    "and(status.eq." + status + "," + column + ".lte." + due + ")";
  const checks = {
    "Analisis, PDF atau email diagnosis tim tertahan": db.from("assessment_jobs")
      .select("status").in("status", ["processing","emailing"]).lte("updated_at", due),
    "Pengiriman pesan konsultan bermasalah": db.from("consultant_messages")
      .select("status").or([overdue("scheduled_at"), expired, "status.in.(failed,uncertain)"].join(",")),
    "Notifikasi konsultan bermasalah": db.from("consultant_notification_outbox")
      .select("status").or([overdue("available_at","pending"), expired, "status.eq.failed"].join(",")),
    "Kampanye konsultan tertunda": db.from("consultant_campaign_deliveries")
      .select("status,consultant_campaigns!inner(status)").eq("status","queued")
      .eq("consultant_campaigns.status","scheduled").lte("due_at",due),
    "Pengiriman kampanye konsultan perlu ditinjau": db.from("consultant_campaign_deliveries")
      .select("status").or("status.in.(failed,uncertain),and(status.eq.processing,or(claimed_at.is.null,claimed_at.lte." + due + "))"),
    "Pengiriman dokumen konsultan perlu ditinjau": db.from("consultant_document_issues")
      .select("send_status").or("send_status.in.(failed,uncertain),and(send_status.eq.sending,or(send_started_at.is.null,send_started_at.lte." + due + "))"),
    "Pengiriman email outbound perlu ditinjau": db.from("outbound_email_deliveries")
      .select("status").or("status.eq.uncertain," + overdue("updated_at","processing")),
  };
  const flags = Object.entries(checks).map(async ([label, query]) => {
    const { data, error } = await query.limit(1).abortSignal(signal).retry(false);
    if (error || !data) return incomplete;
    return data.length > 0 ? label : null;
  });
  flags.push(followUpIssue(db, now, signal));
  flags.push((async () => {
    const { data, error } = await db.rpc("consultant_broadcast_scheduler_ready").abortSignal(signal).retry(false);
    if (error || typeof data !== "boolean") return incomplete;
    return data ? null : "Jadwal kampanye konsultan tidak aktif";
  })());
  flags.push((async () => {
    if (outboundEmergencyStopped()) return null;
    const { data, error } = await db.from("outbound_email_deliveries")
      .select("kind,outbound_email_jobs!inner(settings_version),acquisition_campaigns!inner(outbound_campaign_settings!inner(enabled,business_hours_only,version))")
      .eq("status","queued").lte("created_at",due)
      .eq("acquisition_campaigns.outbound_campaign_settings.enabled",true)
      .order("created_at").limit(501).abortSignal(signal).retry(false);
    if (error || !data) return incomplete;
    for (const job of data as Delivery[]) {
      const settings = first(first(job.acquisition_campaigns).outbound_campaign_settings);
      if (settings.enabled && settings.version === first(job.outbound_email_jobs).settings_version &&
          (job.kind === "test" || !settings.business_hours_only || businessQueueDue(now))) {
        return "Pengiriman kampanye outbound tertunda";
      }
    }
    return data.length > 500 ? "Antrean outbound melebihi batas pemeriksaan" : null;
  })());
  const results = await Promise.allSettled(flags);
  return results.flatMap(result => result.status === "rejected" ? [incomplete] : result.value ? [result.value] : []);
}

export async function inspectOperations(db: Db) {
  const snapshot = await loadServiceHealth(db);
  if (snapshot.readiness !== "ready" || !endpoint()) return snapshot;
  const issues = reportIssues(snapshot);
  try {
    issues.push(...await readExtraIssues(db, Date.parse(snapshot.checkedAt)));
  } catch {
    issues.push(incomplete);
  }
  return {
    ...snapshot,
    operations: issues.length ? "attention" as const : snapshot.operations,
    operationalIssues: [...new Set(issues)],
    alertChannel: "better_stack" as const,
    externalAlertsEnabled: true,
  };
}

// Called only by the scheduled worker after the DB accepted its completion.
// A failed delivery to Better Stack must never cause a replay of business work.
export async function publishOperationsHeartbeat(db: Db, outcome: "ok" | "degraded" | "error") {
  const url = endpoint();
  if (!url) return;
  try {
    const check = await inspectOperations(db);
    if (check.readiness === "ready" && check.worker.state === "running") return;
    const issues = check.readiness === "ready" && "operationalIssues" in check
      ? check.operationalIssues : [incomplete];
    if (outcome === "error" && !issues.some(label => label.startsWith("Pemroses laporan")))
      issues.push("Pemroses laporan gagal");
    // An incomplete read is not proof of a blocked queue or recovery.
    // Withhold the beat so prolonged outages trigger the independent timer.
    if (issues.length === 1 && issues[0] === incomplete) {
      console.warn("[Operations] CHECK_INCOMPLETE");
      return;
    }
    const failure = issues.length > 0;
    const response = await fetch(url + (failure ? "/fail" : ""), {
      method: "POST", cache: "no-store", redirect: "error",
      headers: { "Content-Type": "text/plain; charset=utf-8" },
      body: failure ? issues.join("\n") : "OK",
      signal: AbortSignal.timeout(2500),
    });
    if (!response.ok) console.error("[Operations] HEARTBEAT_REJECTED", response.status);
    else console.info("[Operations]", failure ? "ATTENTION" : "OK");
  } catch {
    console.error("[Operations] HEARTBEAT_UNAVAILABLE");
  }
}
