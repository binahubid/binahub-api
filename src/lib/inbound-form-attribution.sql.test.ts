import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const db = new PGlite();
const file = (name: string) => readFileSync("supabase/migrations/" + name, "utf8");
beforeAll(async () => {
  await db.exec(`create role anon; create role authenticated; create role service_role bypassrls;
    create table leads(id uuid primary key);
    create table spin_submissions(id uuid primary key, lead_id uuid references leads(id), submitted_at timestamptz);
    create table pe_participant_attempts(id uuid primary key, status text);
    create table pe_guest_contacts(attempt_id uuid references pe_participant_attempts(id) on delete cascade, acquisition_context jsonb);`);
  await db.exec(file("0049_phase20_inbound_journeys.sql"));
  await db.exec(file("0118_inbound_form_attribution.sql"));
  await db.exec(file("0118_inbound_form_attribution.sql"));
}, 30_000);
afterAll(() => db.close());

describe("SQL 0118 inbound submissions", () => {
  it("links a submitted SPIN form to the original campaign and its existing lead exactly once", async () => {
    const [id, lead, journey] = [randomUUID(), randomUUID(), randomUUID()];
    await db.query("insert into leads values ($1)", [lead]);
    await db.query("insert into spin_submissions values ($1,$2,now())", [id, lead]);
    await db.query("select record_inbound_journey_event($1,'landing_view','/pricing',$2,'referral','{}')", [journey, { utmSource: "chatgpt.com", utmMedium: "ai_referral", utmCampaign: "pilot" }]);
    await db.query("select record_inbound_form_submission('spin',$1,$2,'{}','direct')", [id, journey]);
    await db.query("select record_inbound_form_submission('spin',$1,null,'{}','direct')", [id]);
    const events = await db.query("select route_path,channel,attribution from inbound_journey_events where spin_submission_id=$1", [id]);
    expect(events.rows).toEqual([{ route_path: "/discovery", channel: "referral", attribution: { utmSource: "chatgpt.com", utmMedium: "ai_referral", utmCampaign: "pilot" } }]);
    const conversions = await db.query("select event_type,route_path from read_inbound_form_conversions($1)", [[journey]]);
    expect(conversions.rows).toEqual([{ event_type: "assessment_submitted", route_path: "/discovery" }]);
    const links = await db.query("select lead_id, journey_id from inbound_lead_journeys where journey_id=$1", [journey]);
    expect(links.rows).toEqual([{ lead_id: lead, journey_id: journey }]);
  });

  it("counts individual submissions only after completion, without creating a lead, and cascades deletion", async () => {
    const [id, journey] = [randomUUID(), randomUUID()];
    await db.query("insert into pe_participant_attempts values ($1,'draft')", [id]);
    await db.query("insert into pe_guest_contacts values ($1,$2)", [id, { journeyId: journey, utmSource: "linkedin", utmMedium: "social" }]);
    const record = () => db.query("select record_inbound_form_submission('individual',$1,null,'{}','direct')", [id]);
    const events = () => db.query("select route_path from inbound_journey_events where individual_attempt_id=$1", [id]);
    await record();
    expect((await events()).rows).toHaveLength(0);
    await db.query("update pe_participant_attempts set status='submitted' where id=$1", [id]);
    await record();
    await record();
    expect((await events()).rows).toEqual([{ route_path: "/insight/individual" }]);
    expect((await db.query("select lead_id from inbound_lead_journeys where journey_id=$1", [journey])).rows).toEqual([]);
    await db.query("delete from pe_participant_attempts where id=$1", [id]);
    expect((await events()).rows).toHaveLength(0);
  });

  it("keeps the submission recorder restricted to the service role", async () => {
    const result = await db.query("select has_function_privilege('anon','record_inbound_form_submission(text,uuid,uuid,jsonb,text)','EXECUTE') as anon, has_function_privilege('service_role','record_inbound_form_submission(text,uuid,uuid,jsonb,text)','EXECUTE') as service");
    expect(result.rows).toEqual([{ anon: false, service: true }]);
  });
});
