import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, expect, it } from "vitest";

const db = new PGlite();
const member = "10000000-0000-4000-8000-000000000001";
const other = "10000000-0000-4000-8000-000000000002";
const associate = "20000000-0000-4000-8000-000000000001";
const referralCode = "BH-012345ABCD";
const lead = "30000000-0000-4000-8000-000000000001";
const campaign = "40000000-0000-4000-8000-000000000001";
const prospect = "50000000-0000-4000-8000-000000000001";
const visit = "60000000-0000-4000-8000-000000000001";
const day = new Date(Date.now() + 7 * 3600000).toISOString().slice(0,10);
const migrations = ["0103_consultant_referral_routing.sql","0104_consultant_broadcast.sql","0105_sales_analytics.sql","0106_consultant_broadcast_scheduler.sql"];

beforeAll(async () => {
  await db.exec(`
    create role anon; create role authenticated; create role service_role bypassrls;
    create schema auth;
    create schema binahub_scheduler;
    create schema net;
    create schema cron;
    create table cron.job(jobname text,active bool);
    insert into cron.job values ('binahub-consultant-broadcast',true);
    create schema vault;
    create table vault.decrypted_secrets(name text,decrypted_secret text);
    create table net.requests(url text,headers jsonb);
    create function cron.schedule(text,text,text) returns bigint language sql as 'select 1::bigint';
    create function net.http_post(url text,headers jsonb,body jsonb,timeout_milliseconds int)
      returns bigint language sql as 'insert into net.requests values($1,$2);select 1::bigint';
    create table auth.users(id uuid primary key,email text,email_confirmed_at timestamptz default now());
    create table profiles(id uuid primary key,role text);
    create function consultant_actor(uuid) returns bool language sql as 'select role = ''admin'' from profiles where id=$1';
    create table consultant_members(user_id uuid primary key,ams_associate_id uuid,active bool default true,
      ams_status text default 'active',ams_associate_status text default 'active',
      agreement_accepted_at timestamptz default now(),display_name text,email text);
    create table leads(id uuid primary key default gen_random_uuid(),email text unique,name text,source text,
      company text,next_action text,lifecycle_stage text,created_at timestamptz default now(),opportunity_stage text default 'identified',opportunity_owner text,
      outreach_paused bool default false,outreach_pause_reason text,outreach_paused_at timestamptz,pipeline_updated_at timestamptz,
      won_at timestamptz,lost_at timestamptz,opportunity_value numeric,next_action_due_at timestamptz);
    create table consultant_workspaces(lead_id uuid primary key,assignee_id uuid,assignment_revision int default 0,
      version int default 0,handoff jsonb,updated_at timestamptz);
    create table opportunity_activities(lead_id uuid,event_type text,actor text not null,note text);
    create table pe_participant_attempts(id uuid primary key,retention_until timestamptz,status text);
    create table pe_guest_contacts(attempt_id uuid primary key,email text,name text);
    create table associate_referral_codes(associate_id uuid primary key,code text,enabled bool default true,email_key text,created_at timestamptz default now());
    create table associate_referral_cases(id uuid primary key default gen_random_uuid(),associate_id uuid,lead_id uuid,
      email_key text,review_status text,review_reason text,created_at timestamptz default now(),updated_at timestamptz default now());
    create table associate_referral_visits(id uuid primary key default gen_random_uuid(),associate_id uuid,
      code text,method text,created_at timestamptz default now(),expires_at timestamptz default now()+interval '30 day');
    create table associate_referral_entries(case_id uuid,claimed_associate_id uuid,can_share_contact boolean,
      individual_attempt_id uuid,visit_id uuid,source text,source_ref text,created_at timestamptz default now(), unique(source,source_ref));
    create table associate_referral_follow_ups(case_id uuid, associate_id uuid, note text, revisit_on date,
      help_requested boolean, resolved_at timestamptz, created_at timestamptz);
    create table associate_referral_reviews(case_id uuid, status text, reason text, previous_associate_id uuid,
      associate_id uuid, created_at timestamptz);
    create function referral_email_key(text) returns text language sql immutable as 'select md5(lower(btrim($1)))';
    create function referral_lookup(uuid,text) returns jsonb language sql as 'select null::jsonb';
    create table email_suppressions(email text primary key);
    create table email_delivery_events(email_id text,event_type text,provider text,received_at timestamptz default now());
    create table outbound_email_deliveries(id uuid,provider_email_id text,campaign_id uuid,kind text,status text,updated_at timestamptz,created_at timestamptz);
    create table acquisition_campaigns(id uuid primary key,name text);
    create table client_accounts(source_lead_id uuid,status text,client_since timestamptz);
    create table inbound_lead_journeys(lead_id uuid,journey_id uuid,linked_at timestamptz);
    create table inbound_journey_events(id uuid,journey_id uuid,created_at timestamptz,channel text,attribution jsonb);
    insert into profiles values ('${member}','consultant'),('${other}','consultant');
    insert into auth.users(id,email) values ('${member}','consultant@example.invalid'),('${other}','other@example.invalid');
    insert into consultant_members(user_id,ams_associate_id,display_name,email) values
      ('${member}','${associate}','Konsultan','consultant@example.invalid'),('${other}',null,'Lain','other@example.invalid');
    insert into associate_referral_codes(associate_id,code,email_key) values ('${associate}','${referralCode}',referral_email_key('consultant@example.invalid'));
  `);
  for (let pass = 0; pass < 2; pass++) for (const name of migrations) await db.exec(readFileSync("supabase/migrations/" + name, "utf8"));
}, 30000);
afterAll(() => db.close());

it("routes consented referrals once and preserves prior ownership", async () => {
  await db.exec(`
    insert into leads(id,email,name) values ('${lead}','client@example.invalid','Client');
    insert into associate_referral_cases(id,associate_id,lead_id,email_key,review_status)
      values ('${lead}','${associate}','${lead}',referral_email_key('client@example.invalid'),'verified');
    insert into associate_referral_entries(case_id,claimed_associate_id,can_share_contact,source)
      values ('${lead}','${associate}',false,'inquiry');
  `);
  expect((await db.query("select * from consultant_workspaces")).rows).toEqual([]);
  await db.exec(`
    insert into associate_referral_entries(case_id,claimed_associate_id,can_share_contact,source)
      values ('${lead}','${associate}',true,'recommendation'),('${lead}','${associate}',true,'team_diagnosis');
  `);
  expect((await db.query("select assignee_id,assignment_revision from consultant_workspaces")).rows)
    .toEqual([{ assignee_id: member, assignment_revision: 1 }]);
  await db.exec(`
    update consultant_workspaces set assignee_id='${other}',assignment_revision=2 where lead_id='${lead}';
    insert into associate_referral_entries(case_id,claimed_associate_id,can_share_contact,source)
      values ('${lead}','${associate}',true,'inquiry');
  `);
  expect((await db.query("select assignee_id,assignment_revision from consultant_workspaces")).rows)
    .toEqual([{ assignee_id: other, assignment_revision: 2 }]);
  expect((await db.query("select actor from opportunity_activities")).rows).toEqual([{ actor: "referral-system" }]);
  await expect(db.query("select consultant_portal_detail($1,$2,0)", [member,lead])).rejects.toThrow("CONSULTANT_NOT_FOUND");
});

it("routes a valid manually entered code immediately and never replaces a prior assignment", async () => {
  const migration = readFileSync("supabase/migrations/0116_verify_manual_referrals.sql", "utf8");
  await db.exec(migration);
  const manualVisit = "60000000-0000-4000-8000-000000000002";
  const manualLead = "30000000-0000-4000-8000-000000000002";
  await db.exec(`
    insert into associate_referral_visits(id,associate_id,code,method)
      values ('${manualVisit}','${associate}','${referralCode}','manual');
    insert into leads(id,email,name) values ('${manualLead}','manual@example.invalid','Manual Client');
    select referral_record_entry('${manualVisit}','${manualLead}','recommendation','manual-new','manual@example.invalid',null,true,null);
    select referral_record_entry('${manualVisit}','${lead}','inquiry','manual-existing','client@example.invalid',null,true,null);
  `);
  expect((await db.query("select review_status,review_reason from associate_referral_cases where lead_id=$1", [manualLead])).rows)
    .toEqual([{ review_status: "verified", review_reason: null }]);
  expect((await db.query("select lead_id,assignee_id,assignment_revision from consultant_workspaces order by lead_id")).rows)
    .toEqual([{ lead_id: lead, assignee_id: other, assignment_revision: 2 },
      { lead_id: manualLead, assignee_id: member, assignment_revision: 1 }]);
});

it("schedules only owned opted-in prospects and does not claim twice", async () => {
  await db.exec(`
    insert into consultant_prospects(id,owner_id,name,email,source,consent_at,consent_source)
      values ('${prospect}','${member}','Client','client@example.invalid','Test',now(),'Opted in'),
        (gen_random_uuid(),'${other}','Other','other-client@example.invalid','Test',now(),'Opted in');
    insert into consultant_prospects(owner_id,name,email,source) values ('${member}','Unknown','new@example.invalid','Test');
    insert into consultant_campaigns(id,owner_id,title,destination,steps) values
      ('${campaign}','${member}','Pilot','inquiry',jsonb_build_array(
        jsonb_build_object('step',0,'dueAt',now()+interval '1 day','subject','First','body','Hello'),
        jsonb_build_object('step',1,'dueAt',now()+interval '2 days','subject','Follow up','body','Hello again')
      ));
  `);
  expect((await db.query("select consultant_schedule_campaign($1,$2,null) n",[member,campaign])).rows).toEqual([{n:2}]);
  await expect(db.query("select consultant_schedule_campaign($1,$2,null)",[member,campaign])).rejects.toThrow("CONSULTANT_CONFLICT");
  await db.exec("update consultant_campaign_deliveries set due_at=now()-interval '1 second'");
  const [first,second] = await Promise.all([
    db.query<{id:string}>("select * from claim_consultant_campaign_deliveries()"),
    db.query("select * from claim_consultant_campaign_deliveries()"),
  ]);
  expect(first.rows).toHaveLength(1);
  expect(second.rows).toHaveLength(0);
  expect((await db.query<{envelope:{email:string;blocker:null}}>("select consultant_campaign_envelope($1) envelope",[first.rows[0].id])).rows[0].envelope)
    .toMatchObject({ email:"client@example.invalid",blocker:null });
  await db.query("update consultant_campaign_deliveries set status='sent',sent_at=now(),provider_email_id='provider-1' where id=$1",[first.rows[0].id]);
});

it("blocks scheduled follow-up after campaign conversion and scopes campaign analytics", async () => {
  await db.exec(`
    insert into associate_referral_visits(id,associate_id,code,method,campaign_id)
      values ('${visit}','${associate}','${referralCode}','link','${campaign}');
    insert into associate_referral_entries(case_id,claimed_associate_id,can_share_contact,source,visit_id)
      values ('${lead}','${associate}',true,'inquiry','${visit}');
    insert into email_delivery_events(email_id,event_type,provider) values
      ('provider-1','email.delivered','resend'), ('provider-1','email.delivered','resend');
  `);
  const claimed = await db.query<{id:string}>("select * from claim_consultant_campaign_deliveries()");
  expect(claimed.rows).toHaveLength(1);
  const envelope = await db.query<{value:unknown}>("select consultant_campaign_envelope($1) value",[claimed.rows[0].id]);
  expect(envelope.rows[0].value).toMatchObject({blocker:"Formulir kampanye sudah diisi"});
  await expect(db.query("select record_consultant_campaign_reply($1,$2,$3)",[other,campaign,prospect])).rejects.toThrow("CONSULTANT_NOT_FOUND");
  await db.query("select record_consultant_campaign_reply($1,$2,$3)",[member,campaign,prospect]);
  const list = await db.query<{value:unknown}>("select consultant_campaign_list($1,0) value",[member]);
  expect(list.rows[0].value).toMatchObject([{conversions:1,recipients:1,replies:1}]);
  const scoped = await db.query<{value:unknown}>("select sales_analytics($1,$2,$3) value",[member,day,day]);
  expect(scoped.rows[0].value).toMatchObject({email:[{sent:1,delivered:1},{sent:0,delivered:0}]});
  const empty = await db.query<{value:unknown}>("select sales_analytics($1,$2,$3) value",[other,day,day]);
  expect(empty.rows[0].value).toMatchObject({email:[]});
  const history = await db.query<{value:unknown}>("select consultant_campaign_results($1,$2,0) value",[other,campaign]);
  expect(history.rows[0].value).toEqual([]);
});

it("dispatches due messages with the existing authenticated scheduler and skips idle runs", async () => {
  expect((await db.query("select consultant_broadcast_scheduler_ready() ready")).rows).toEqual([{ready:false}]);
  await db.exec("insert into vault.decrypted_secrets values ('binahub_report_worker_secret',repeat('x',40))");
  expect((await db.query("select consultant_broadcast_scheduler_ready() ready")).rows).toEqual([{ready:true}]);
  await db.query("select binahub_scheduler.dispatch_consultant_broadcast()");
  expect((await db.query("select url from net.requests")).rows)
    .toEqual([{url:"https://api.binahub.id/api/automation/consultant-broadcast"}]);
  await db.exec("update consultant_campaigns set status='completed'");
  expect((await db.query("select binahub_scheduler.dispatch_consultant_broadcast() result")).rows).toEqual([{result:null}]);
});
