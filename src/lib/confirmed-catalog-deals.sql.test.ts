import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, expect, it } from "vitest";

const db = new PGlite();
const admin = randomUUID();
const consultant = randomUUID();
const other = randomUUID();
const email = "admin@example.invalid";
const day = "2026-12-02";
const projectTitle = "Pelaksanaan pengembangan tim";
const items = [
  { code: "SS-01", valueIdr: 24_000_000 },
  { code: "SS-02", valueIdr: 11_000_000 },
];
const snapshot = {
  programs: [
    { code: "SS-01", name: "Kepemimpinan", total: 25_000_000 },
    { code: "SS-02", name: "Kolaborasi", total: 10_000_000 },
  ],
};

const migration = (name: string) => db.exec(readFileSync("supabase/migrations/" + name, "utf8"));

beforeAll(async () => {
  await db.exec(`
    create role anon; create role authenticated; create role service_role bypassrls;
    create schema auth;
    create table auth.users(id uuid primary key);
    create table organizations(id uuid primary key default gen_random_uuid(),name text,
      industry text,size text,created_at timestamptz default now());
    create table leads(id uuid primary key,company text,email text,name text,phone text,source text,industry text,
      location text,qualification_profile jsonb,created_at timestamptz default now(),opportunity_stage text,
      lifecycle_stage text,opportunity_value numeric(14,2),next_action_due_at timestamptz,won_at timestamptz,
      lost_at timestamptz,outreach_paused bool,outreach_pause_reason text,outreach_paused_at timestamptz,
      outreach_paused_by text,last_meaningful_activity_at timestamptz,pipeline_updated_at timestamptz);
    create table engagements(id uuid primary key default gen_random_uuid(),organization_id uuid not null references organizations,
      code text unique,title text not null,type text not null,status text not null,created_by uuid references auth.users,
      start_date date,end_date date);
    create table projects(id uuid primary key default gen_random_uuid(),client_name text,contact_name text,contact_email text,
      program_name text,project_type text,status text,automation_mode text,start_date date,end_date date);
    create table opportunity_activities(lead_id uuid,event_type text,from_stage text,to_stage text,actor text,note text,metadata jsonb);
    create table consultant_proposals(id uuid primary key,lead_id uuid references leads,status text,snapshot jsonb);
    create table consultant_workspaces(lead_id uuid primary key,assignee_id uuid,handoff jsonb);
    create function set_transformation_updated_at() returns trigger language plpgsql as
      'begin new.updated_at=now(); return new; end';
    create table associate_referral_cases(id uuid primary key,associate_id uuid,lead_id uuid,review_status text,created_at timestamptz);
    create table associate_referral_entries(case_id uuid,source text,created_at timestamptz);
    create table consultant_members(user_id uuid primary key,ams_associate_id uuid);
    create table consultant_campaigns(id uuid primary key,owner_id uuid,title text);
    create table consultant_campaign_deliveries(id uuid,provider_email_id text,campaign_id uuid,step int,status text,sent_at timestamptz,due_at timestamptz);
    create table email_delivery_events(email_id text,event_type text,provider text);
    create table outbound_email_deliveries(id uuid,provider_email_id text,campaign_id uuid,kind text,status text,updated_at timestamptz,created_at timestamptz);
    create table acquisition_campaigns(id uuid primary key,name text);
    create table inbound_lead_journeys(lead_id uuid,journey_id uuid,linked_at timestamptz);
    create table inbound_journey_events(id uuid,journey_id uuid,created_at timestamptz,channel text,attribution jsonb);
    insert into auth.users values ('${admin}');
  `);
  await migration("0028_client_delivery_and_retention.sql");
  await migration("0105_sales_analytics.sql");
  await migration("0108_confirmed_catalog_deals.sql");
  await migration("0108_confirmed_catalog_deals.sql");
  await migration("0109_consultant_delivery_agreement.sql");
  await migration("0109_consultant_delivery_agreement.sql");
}, 30_000);
afterAll(() => db.close());

async function seed({ proposal = true, stage = "won", owner = consultant } = {}) {
  const leadId = randomUUID();
  const proposalId = randomUUID();
  await db.query(
    "insert into leads(id,company,email,name,source,opportunity_stage,opportunity_value,created_at,won_at) values ($1,'Client Example',$2,'Contact Example','spin_discovery',$3,50,$4,$4)",
    [leadId, leadId + "@example.invalid", stage, day + "T06:00:00+07:00"],
  );
  if (proposal) {
    await db.query("insert into consultant_proposals values ($1,$2,'sent',$3)", [proposalId, leadId, snapshot]);
    await db.query("insert into consultant_workspaces values ($1,$2,$3)", [leadId, owner, { proposalId }]);
  }
  return { leadId, proposalId };
}

type Deal = {
  proposalId: string;
  items: typeof items;
  additionalValueIdr: number;
};

async function confirm(leadId: string, deal: Deal | null, title = projectTitle) {
  return (await db.query<{ result: {
    duplicate?: boolean;
    account: { id: string };
    project: { id: string; engagement_id: string; confirmed_deal: unknown };
  } }>(
    "select finalize_client_handoff($1,$2,$3,$4,$5,$6,null,$7) as result",
    [leadId, email, admin, email, email, title, deal],
  )).rows[0].result;
}

it("records exactly one deal and one AMS program after repeated confirmation", async () => {
  const { leadId, proposalId } = await seed();
  const deal = { proposalId, items, additionalValueIdr: 2_000_000 };
  const saved = await confirm(leadId, deal);
  expect(saved.project.confirmed_deal).toEqual({
    ...deal, totalIdr: 37_000_000,
    items: [{ ...items[0], name: "Kepemimpinan" }, { ...items[1], name: "Kolaborasi" }],
  });
  const duplicate = await confirm(leadId, { ...deal, items: [...items].reverse() });
  expect(duplicate).toMatchObject({
    duplicate: true, account: { id: saved.account.id }, project: { id: saved.project.id, engagement_id: saved.project.engagement_id },
  });
  expect((await db.query("select title,status from engagements where id=$1", [saved.project.engagement_id])).rows)
    .toEqual([{ title: projectTitle, status: "active" }]);
  expect((await db.query("select opportunity_value::int as value from leads where id=$1", [leadId])).rows).toEqual([{ value: 37_000_000 }]);
  expect((await db.query("select * from client_activities where project_id=$1", [saved.project.id])).rows).toHaveLength(1);
  await expect(confirm(leadId, { ...deal, additionalValueIdr: 10 })).rejects.toThrow("HANDOFF_ALREADY_CONFIRMED");
  await expect(db.query("update leads set opportunity_value=1 where id=$1", [leadId])).rejects.toThrow("HANDOFF_VALUE_CONFIRMED");
});

it("rejects invalid, missing and stale confirmations without creating a project", async () => {
  const { leadId, proposalId } = await seed({ owner: other });
  const deal = { proposalId, items, additionalValueIdr: 0 };
  await expect(confirm(leadId, null)).rejects.toThrow("HANDOFF_PROPOSAL_CHANGED");
  await expect(confirm(leadId, { ...deal, proposalId: randomUUID() })).rejects.toThrow("HANDOFF_PROPOSAL_CHANGED");
  await expect(confirm(leadId, { ...deal, items: [items[0], items[0]] })).rejects.toThrow("HANDOFF_PROGRAMS_INVALID");
  await expect(confirm(leadId, { ...deal, items: [{ code: "SS-30", valueIdr: 1 }] })).rejects.toThrow("HANDOFF_PROGRAMS_INVALID");
  await expect(confirm(leadId, { ...deal, items: [{ code: "SS-01", valueIdr: -1 }] })).rejects.toThrow("HANDOFF_PROGRAMS_INVALID");
  await expect(confirm(leadId, { ...deal, additionalValueIdr: 999_999_999_999 })).rejects.toThrow("HANDOFF_VALUE_INVALID");
  expect((await db.query("select id from projects where source_lead_id=$1", [leadId])).rows).toEqual([]);
});

it("keeps legacy handover available and can reuse its project when the signed proposal is recorded", async () => {
  const { leadId, proposalId } = await seed({ proposal: false });
  const existing = await confirm(leadId, null);
  expect(existing.project.confirmed_deal).toBeNull();
  await db.query("insert into consultant_proposals values ($1,$2,'sent',$3)", [proposalId, leadId, snapshot]);
  await db.query("insert into consultant_workspaces values ($1,$2,$3)", [leadId, other, { proposalId }]);
  const updated = await confirm(leadId, { proposalId, items: [items[0]], additionalValueIdr: 0 });
  expect(updated.project).toMatchObject({ id: existing.project.id, engagement_id: existing.project.engagement_id });
});

it("aggregates each catalog code once per deal with consistent ownership, dates and referral classification", async () => {
  const report = async (owner: string | null, source?: string, date = day) =>
    (await db.query<{ data: unknown }>("select sales_analytics_with_catalog($1,$2,$2,$3) data", [owner, date, source ?? null])).rows[0].data;
  expect(await report(consultant, "spin_discovery")).toMatchObject({
    sales: { won: 1, dealValue: 37_000_000 },
    byCatalog: [
      { code: "SS-01", deals: 1, value: 24_000_000 },
      { code: "SS-02", deals: 1, value: 11_000_000 },
    ],
  });
  expect(await report(null, "spin_discovery")).toMatchObject({
    byCatalog: [{ code: "SS-01", deals: 2, value: 48_000_000 }, { code: "SS-02", deals: 1, value: 11_000_000 }],
  });
  expect(await report(other)).toMatchObject({ byCatalog: [{ code: "SS-01", deals: 1, value: 24_000_000 }] });
  expect(await report(null, "inquiry")).toMatchObject({ byCatalog: [] });
  expect(await report(null, undefined, "2026-12-01")).toMatchObject({ byCatalog: [] });
  await db.exec(`insert into associate_referral_cases(id,lead_id,review_status)
    select gen_random_uuid(),lead_id,'verified' from consultant_workspaces where assignee_id='${consultant}'`);
  expect(await report(consultant, "spin_discovery")).toMatchObject({ byCatalog: [] });
  expect(await report(consultant, "referral")).toMatchObject({ byCatalog: [{ code: "SS-01" }, { code: "SS-02" }] });
});

it("keeps the confirmation and catalog functions private", async () => {
  const grants = await db.query(`select
    has_function_privilege('authenticated','finalize_client_handoff(uuid,text,uuid,text,text,text,date,jsonb)','execute') confirm,
    has_function_privilege('anon','sales_analytics_with_catalog(uuid,date,date,text)','execute') analytics`);
  expect(grants.rows).toEqual([{ confirm: false, analytics: false }]);
});

it("copies delivery dates, outcomes and pending confirmation into one linked project", async () => {
  const { leadId, proposalId } = await seed();
  const start = "2026-12-14", end = "2026-12-15";
  const brief = { startDate: start, endDate: end, format: "offline", location: "Jakarta", pic: "Rina", scope: "Sesi pengembangan tim" };
  const goal = "Meningkatkan koordinasi lintas tim";
  const metrics = ["Evaluasi sebelum dan sesudah", "Observasi pimpinan tim"];
  const handoff = {
    proposalId, delivery: { ...brief, steps: [{ title: "Tinjau lokasi" }], confirmed: true, proposalId },
    outcomes: { goal, goalAgreed: false, indicators: [
      { text: metrics[0], agreed: true }, { text: metrics[1], agreed: false },
    ] },
  };
  await db.query("update consultant_workspaces set handoff=$2 where lead_id=$1", [leadId, handoff]);
  const deal = { proposalId, items, additionalValueIdr: 0 };
  const finalize = () => db.query<{ result: { project: { id: string; engagement_id: string }; duplicate?: boolean } }>(
    "select finalize_client_handoff_with_delivery($1,$2,$3,$2,$2,$4,null,$5) as result",
    [leadId, email, admin, projectTitle, deal],
  );
  const { project } = (await finalize()).rows[0].result;
  const pending = { goal: true, indicators: [metrics[1]] };
  expect(project).toMatchObject({
    start_date: start, end_date: end, delivery_goal: goal, success_metrics: metrics,
    delivery_brief: brief, kickoff_review: pending,
  });
  expect((await db.query("select start_date::text,end_date::text from engagements where id=$1", [project.engagement_id])).rows)
    .toEqual([{ start_date: start, end_date: end }]);
  const kickoff = (confirmed: boolean, value: string | null = goal) => db.query(
    "select (update_delivery_project_with_review($1,$2,'kickoff',$2,$3,$4,$5,$6,'low',null,null,$7)).kickoff_review",
    [project.id, email, start, end, value, JSON.stringify(metrics), confirmed],
  );
  expect((await kickoff(false)).rows[0]).toEqual({ kickoff_review: pending });
  await expect(kickoff(true, null)).rejects.toThrow("DELIVERY_REVIEW_INCOMPLETE");
  expect((await kickoff(true)).rows[0]).toEqual({ kickoff_review: null });
  expect((await finalize()).rows[0].result).toMatchObject({ duplicate: true, project: { id: project.id, kickoff_review: null } });
  expect((await db.query("select * from client_activities where project_id=$1 and event_type='delivery_outcomes_confirmed'", [project.id])).rows).toHaveLength(1);
});
