import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { PGlite } from "@electric-sql/pglite";
import { beforeAll, beforeEach, afterAll, describe, expect, it } from "vitest";

const db = new PGlite();
const admin = randomUUID(),
  alice = randomUUID(),
  bob = randomUUID(),
  client = randomUUID();
let lead: string;
async function rpc<T = Record<string, unknown>>(
  name: string,
  values: unknown[] = [],
): Promise<T> {
  const placeholders = values.map((_, index) => `$${index + 1}`).join(",");
  return (
    await db.query<{ value: T }>(
      `select ${name}(${placeholders}) as value`,
      values,
    )
  ).rows[0].value;
}
const amsProof = (userId: string) => ({
  amsAssociateId: userId,
  verifiedAmsEmail: userId === alice ? "alice@example.invalid" : "bob@example.invalid",
});
const syncMember = async (id: string, name: string, active = true, revision = 1) => {
  const email = id === alice ? "alice@example.invalid" : "bob@example.invalid";
  await db.query("insert into ams_identity_links values($1,$1,$2) on conflict do nothing", [id, email]);
  return rpc("consultant_sync_team", [id,id,id,revision,active?"active":"paused","2026-11-01T00:00:00Z","a".repeat(64),"active","2026-11-01T00:00:00Z",name,email]);
};
const manage = (action: string, data: Record<string, unknown>) => action === "member"
  ? syncMember(String(data.userId), String(data.name), Boolean(data.active), data.active ? 1 : 2)
  : rpc("consultant_manage", [admin, action,
    action === "assign" ? { ...data, ...amsProof(String(data.userId)) } : data]);
const save = (actor: string, version: number, action: string, data: unknown) =>
  rpc("consultant_save_work", [actor, lead, version, action, data]);
const read = (actor = alice, owner = "all", page = 0, search = "") =>
  rpc<{
    records: { id: string; canEdit: boolean; assigneeId: string | null }[];
    total: number;
    summary: Record<string, number>;
  }>("consultant_portal_read", [actor, page, search, owner, "all"]);
const proposal = (actor = alice, hash = "a".repeat(64), version = 2) =>
  rpc<{ id: string; revision: number }>("consultant_store_proposal", [
    actor,
    lead,
    version,
    hash,
    { title: "Synthetic program", amount: 50000000 },
  ]);
const queue = (
  id: string,
  proposalId: string,
  actor = alice,
  envelope = { subject: "Synthetic", body: "Synthetic" },
) =>
  rpc("consultant_queue_message", [
    actor,
    lead,
    2,
    id,
    proposalId,
    "proposal",
    envelope,
    "2020-01-01T00:00:00Z",
  ]);

beforeAll(async () => {
  await db.exec(`create role anon; create role authenticated; create role service_role bypassrls;
    create schema auth; create table auth.users(id uuid primary key,email text,email_confirmed_at timestamptz default now());
    create table ams_identity_links(ams_associate_id uuid primary key,profile_id uuid unique,email text);
    create table profiles(id uuid primary key,role text,full_name text);
    create table approval_delegations(approval_key text primary key,primary_approver_user_id uuid,
      active boolean,valid_from timestamptz,valid_until timestamptz);
    create table projects(id uuid primary key);
    create table leads(id uuid primary key,name text,email text,company text,phone text,opportunity_stage text,
      opportunity_owner text,next_action text,next_action_due_at timestamptz,created_at timestamptz default now(),
      outreach_paused boolean,outreach_pause_reason text,outreach_paused_by text,outreach_paused_at timestamptz,
      pipeline_updated_at timestamptz,lost_reason text,won_at timestamptz,lost_at timestamptz);
    create table spin_submissions(id uuid primary key,contact jsonb,answers jsonb,question_version text,submitted_at timestamptz);
    create table calendar_bookings(id uuid primary key,lead_id uuid,title text,attendee_name text,start_time timestamptz,end_time timestamptz,status text,meeting_url text);
    create schema binahub_scheduler;
    create function binahub_scheduler.report_cron_status() returns jsonb language sql as $$ select '{}'::jsonb $$;
    create schema vault;
    create table vault.decrypted_secrets(name text,decrypted_secret text);
    insert into vault.decrypted_secrets values('binahub_report_worker_secret','synthetic-report-worker-secret-value');
    create schema net;
    create table net.requests(id bigint generated always as identity,url text,body jsonb);
    create function net.http_post(url text,headers jsonb,body jsonb,timeout_milliseconds integer)
    returns bigint language sql as $$ insert into net.requests(url,body) values($1,$3) returning id $$;
    create table opportunity_activities(id uuid primary key default gen_random_uuid(),lead_id uuid,event_type text,actor text,note text,metadata jsonb,created_at timestamptz default now());`);
  await db.exec(
    readFileSync("supabase/migrations/0090_consultant_portal.sql", "utf8"),
  );
  await db.exec(readFileSync("supabase/migrations/0092_consultant_ams_assignment.sql", "utf8"));
  await db.exec(readFileSync("supabase/migrations/0093_consultant_ams_membership.sql", "utf8"));
  await db.exec(readFileSync("supabase/migrations/0094_consultant_notification_outbox.sql", "utf8"));
  await db.exec(readFileSync("supabase/migrations/0095_consultant_notification_immediate.sql", "utf8"));
  await db.exec(readFileSync("supabase/migrations/0109_consultant_delivery_agreement.sql", "utf8"));
  await db.exec(readFileSync("supabase/migrations/0111_consultant_discount_approval.sql", "utf8"));
  await db.exec(readFileSync("supabase/migrations/0112_consultant_document_drafts.sql", "utf8"));
  await db.exec(`create schema storage; create table storage.buckets(
    id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);`);
  await db.exec(readFileSync("supabase/migrations/0113_consultant_document_delivery.sql", "utf8"));
}, 30000);
beforeEach(async () => {
  await db.exec(
    "truncate net.requests,consultant_notification_outbox,consultant_messages,consultant_proposals,consultant_tasks,consultant_workspaces,consultant_members,opportunity_activities,calendar_bookings,spin_submissions,leads,profiles,auth.users,ams_identity_links,approval_delegations cascade",
  );
  for (const [id, role, name] of [
    [admin, "admin", "Admin"],
    [alice, "consultant", "Alice"],
    [bob, "facilitator", "Bob"],
    [client, "client", "Client"],
  ]) {
    await db.query("insert into profiles values($1,$2,$3)", [id, role, name]);
    await db.query("insert into auth.users values($1,$2)", [
      id,
      `${name.toLowerCase()}@example.invalid`,
    ]);
  }
  for (const [userId, name] of [
    [alice, "Alice"],
    [bob, "Bob"],
  ])
    await manage("member", { userId, name, active: true });
  lead = randomUUID();
  await db.query(
    `insert into leads(id,name,email,company,opportunity_stage) values($1,'Client','client@example.invalid','Synthetic Org','consultation')`,
    [lead],
  );
  await manage("assign", { leadId: lead, userId: alice, version: 0 });
});
afterAll(() => db.close());

describe("SQL90/92–95 consultant portal authorization and workflow", () => {
  it("only releases each exceptional discount after approval by the named CEO", async () => {
    await save(alice, 1, "meeting", { answers: {}, notes: "", status: "completed" });
    const quote = (base: number, total: number, hash: string, source = "catalog") =>
      rpc<{ id: string }>("consultant_store_proposal", [alice, lead, 2, hash.repeat(64), {
        days: 1, participants: 30, total,
        programs: [{ code: "SS-11", baseTotalIdr: base, total, pricingSource: source }],
      }]);
    const standard = await quote(25_000_000, 20_000_000, "a");
    const exception = await quote(25_000_000, 19_999_999, "b");
    const revision = await quote(25_000_000, 18_000_000, "c");
    const request = (actor: string, id: string) =>
      rpc("consultant_request_discount", [actor, lead, id, 2, "Ada batas anggaran klien"]);
    const decide = (actor: string, id: string, status: string, note = "") =>
      rpc("consultant_decide_discount", [actor, id, status, note]);
    await expect(queue(randomUUID(), standard.id)).resolves.toMatchObject({ status: "queued" });
    await expect(request(alice, standard.id)).rejects.toThrow("CONSULTANT_DISCOUNT_REVIEW_UNNECESSARY");
    await expect(queue(randomUUID(), exception.id)).rejects.toThrow("CONSULTANT_DISCOUNT_APPROVAL_REQUIRED");
    await expect(request(bob, exception.id)).rejects.toThrow("CONSULTANT_NOT_ASSIGNED");
    const pending = await request(alice, exception.id);
    expect(pending).toMatchObject({ status: "pending" });
    expect(await request(alice, exception.id)).toEqual(pending);
    await expect(decide(admin, exception.id, "approved")).rejects.toThrow("CONSULTANT_DISCOUNT_APPROVER_FORBIDDEN");
    const ceo = randomUUID();
    await db.query("insert into profiles values($1,'admin','CEO')", [ceo]);
    await db.query("insert into approval_delegations values('discount_exception',$1,true,null,null)", [ceo]);
    await expect(decide(admin, exception.id, "approved")).rejects.toThrow("CONSULTANT_DISCOUNT_APPROVER_FORBIDDEN");
    await expect(decide(ceo, exception.id, "approved")).resolves.toMatchObject({ status: "approved", decided_by: ceo });
    await expect(queue(randomUUID(), exception.id)).resolves.toMatchObject({ status: "queued" });
    await expect(queue(randomUUID(), revision.id)).rejects.toThrow("CONSULTANT_DISCOUNT_APPROVAL_REQUIRED");
    await request(alice, revision.id);
    await expect(decide(ceo, revision.id, "rejected")).rejects.toThrow("CONSULTANT_INVALID");
    await decide(ceo, revision.id, "rejected", "Pertahankan harga acuan.");
    await expect(queue(randomUUID(), revision.id)).rejects.toThrow("CONSULTANT_DISCOUNT_APPROVAL_REQUIRED");

    await quote(30_000_000, 25_000_000, "e", "manual");
    await expect(quote(25_000_000, 20_000_000, "f", "manual")).rejects.toThrow("CONSULTANT_MANUAL_BASE_CHANGED");
    await db.exec(readFileSync("supabase/migrations/0111_consultant_discount_approval.sql", "utf8"));
    await expect(queue(randomUUID(), exception.id)).resolves.toMatchObject({ status: "queued" });
  });

  it("keeps one editable draft per confirmed proposal and protects totals and term revisions", async () => {
    await save(alice, 1, "meeting", { answers: {}, notes: "", status: "completed" });
    const quote = await rpc<{ id: string }>("consultant_store_proposal", [alice, lead, 2, "f".repeat(64), {
      total: 25_000_000, programs: [{ code: "SS-11", total: 25_000_000 }],
    }]);
    const write = (kind: string, term: number, rev: number, parent: number | null, payload: unknown, actor = alice) =>
      rpc("consultant_save_document_draft", [actor, lead, 3, quote.id, kind, term, `BH/${kind}/${term}`, rev, parent, payload]);
    const terms = [
      { name: "DP", amountIdr: 12_500_000, basis: "advance", dueOn: "2026-12-04" },
      { name: "Pelunasan", amountIdr: 12_500_000, basis: "after_delivery", dueOn: "2027-01-12" },
    ];
    const first = {
      fields: { terms, bankName: "Bank Contoh", bankAccountNumber: "001234", bankAccountHolder: "PT Contoh" },
      content: "Draf 1",
    };
    await db.query("update consultant_proposals set status='sent' where id=$1", [quote.id]);
    await rpc("consultant_prepare_delivery", [alice, lead, 2, {
      confirmed: true, proposalId: quote.id, startDate: "2027-01-10", endDate: "2027-01-11",
      format: "offline", location: "Jakarta", pic: "Client", scope: "Program",
    }]);
    await expect(write("skp", 0, 0, null, first, bob)).rejects.toThrow("CONSULTANT_NOT_ASSIGNED");
    await expect(write("skp", 0, 0, null, { fields: { terms: terms.slice(1) } })).rejects.toThrow("CONSULTANT_DOCUMENT_TERM_TOTAL");
    await expect(write("invoice", 1, 0, 1, { content: "Tagihan DP" })).rejects.toThrow("CONSULTANT_DOCUMENT_SKP_REQUIRED");
    const created = await write("skp", 0, 0, null, first) as { id: string; revision: number };
    expect(created).toMatchObject({ revision: 1 });
    expect(await write("skp", 0, 0, null, first)).toEqual(created);
    await expect(write("bap", 1, 0, 1, { content: "BAP DP" })).rejects.toThrow("CONSULTANT_DOCUMENT_TERM_UNAVAILABLE");
    expect(await write("invoice", 1, 0, 1, { content: "Tagihan DP" })).toMatchObject({ revision: 1 });
    expect(await write("bap", 2, 0, 1, { content: "Pekerjaan selesai" })).toMatchObject({ revision: 1 });
    expect(await write("invoice", 2, 0, 1, { content: "Pelunasan" })).toMatchObject({ revision: 1 });
    const edited = await write("skp", 0, 1, null, { ...first, content: "Klausa tambahan" });
    expect(edited).toMatchObject({ id: created.id, revision: 2 });
    await expect(write("skp", 0, 1, null, { ...first, content: "Tab lain" })).rejects.toThrow("CONSULTANT_CONFLICT");
    await expect(write("invoice", 2, 1, 1, { content: "SKP lama" })).rejects.toThrow("CONSULTANT_DOCUMENT_SOURCE_CHANGED");
    await db.exec(readFileSync("supabase/migrations/0112_consultant_document_drafts.sql", "utf8"));
    expect(await write("invoice", 2, 1, 2, { content: "SKP baru" })).toMatchObject({ revision: 2 });
    expect((await db.query("select count(*)::int as drafts from consultant_document_drafts")).rows).toEqual([{ drafts: 4 }]);
    expect((await db.query(`select has_table_privilege('authenticated','consultant_document_drafts','select') as allowed`)).rows)
      .toEqual([{ allowed: false }]);

    const [dp, bap, final] = (await db.query<{ id: string; revision: number }>(
      "select id,revision from consultant_document_drafts where kind<>'skp' order by term_index,kind",
    )).rows;
    // The DP and BAP drafts also need the new SKP revision before delivery.
    for (const [kind, term] of [["invoice", 1], ["bap", 2]] as const)
      await write(kind, term, 1, 2, { content: "Draf ditinjau ulang" });
    const skp = { id: created.id, revision: 2 };
    const advance = { ...dp, revision: 2 };
    const acceptance = { ...bap, revision: 2 };
    const path = (d: { id: string; revision: number }, digest: string) => `${d.id}/${d.revision}/${digest.repeat(64)}.pdf`;
    const action = (d: { id: string; revision: number }, name: string, data: object, actor = alice) =>
      rpc<{ send_id?: string; send_status?: string; returned_file?: string; signed_by?: string }>(
        "consultant_document_action", [actor, lead, 3, d.id, d.revision, name, data],
      );
    const mail = { recipient: "client@example.invalid", senderId: alice };
    const send = (d: { id: string; revision: number }, sendId = randomUUID()) =>
      action(d, "send", { ...mail, sendId, file: path(d, "d") });
    const finish = (d: { id: string }, id: string) => rpc("consultant_finish_document_send", [alice, d.id, id, "accepted", randomUUID()]);

    await expect(action(skp, "record_return", { file: path(skp, "c") })).rejects.toThrow("CONSULTANT_DOCUMENT_SEND_REQUIRED");
    await expect(send(skp)).rejects.toThrow("CONSULTANT_DOCUMENT_SIGNATURE_REQUIRED");
    await action(skp, "request_signature", { file: path(skp, "a") });
    await expect(write("skp", 0, 2, null, { ...first, content: "Harus terkunci" })).rejects.toThrow("CONSULTANT_DOCUMENT_LOCKED");
    const signature = { file: path(skp, "b"), source: path(skp, "a"), signedAt: "2026-12-04T08:00:00Z" };
    await expect(action(skp, "record_signature", signature, admin)).rejects.toThrow("CONSULTANT_DOCUMENT_SIGNER_FORBIDDEN");
    for (const email of ["admin@binahub.id", "bilal.nugraha@binahub.id", "binahub.id@gmail.com"]) {
      await db.query("update auth.users set email=$1 where id=$2", [email, admin]);
      expect(await rpc("consultant_can_sign_skp", [admin])).toBe(true);
    }
    await expect(action(skp, "record_signature", signature, alice)).rejects.toThrow("CONSULTANT_DOCUMENT_SIGNER_FORBIDDEN");
    expect((await action(skp, "record_signature", signature, admin)).signed_by).toBe(admin);
    await expect(send(advance)).rejects.toThrow("CONSULTANT_DOCUMENT_RETURNED_SKP_REQUIRED");
    const skpSend = await send(skp);
    expect(await send(skp)).toMatchObject({ send_id: skpSend.send_id, send_status: "sending" });
    await finish(skp, skpSend.send_id!);
    expect(await send(skp)).toMatchObject({ send_id: skpSend.send_id, send_status: "accepted" });
    await expect(action(skp, "record_return", { file: path(skp, "b") })).rejects.toThrow("CONSULTANT_DOCUMENT_SEND_REQUIRED");
    expect(await action(skp, "record_return", { file: path(skp, "c") })).toMatchObject({ returned_file: path(skp, "c") });
    const dpSend = await send(advance);
    await finish(advance, dpSend.send_id!);
    await expect(send(final)).rejects.toThrow("CONSULTANT_DOCUMENT_RETURNED_BAP_REQUIRED");
    const bapSend = await send(acceptance);
    await finish(acceptance, bapSend.send_id!);
    await action(acceptance, "record_return", { file: path(acceptance, "c") });
    expect(await send(final)).toMatchObject({ send_status: "sending" });
    expect((await db.query("select has_table_privilege('authenticated','consultant_document_issues','select') as allowed")).rows)
      .toEqual([{ allowed: false }]);
  });
  it("wakes the bridge once for a completed payload and claims only that event", async () => {
    const rows = (await db.query<{id:string}>("select id from consultant_notification_outbox")).rows;
    expect(rows).toHaveLength(1);
    const queued = (await db.query<{url:string;body:{id:string}}>("select url,body from net.requests")).rows;
    expect(queued).toHaveLength(1);
    expect(new URL(queued[0].url).pathname).toBe("/api/integrations/ams/notification-dispatch");
    expect(queued[0].body).toEqual({ id:rows[0].id });
    const claim = (id:string) => db.query("select * from consultant_notice_claim_new($1,$2)",[randomUUID(),id]);
    expect((await claim(randomUUID())).rows).toHaveLength(0);
    expect((await claim(rows[0].id)).rows).toMatchObject([{ id:rows[0].id, status:"processing", attempts:1 }]);
    expect((await claim(rows[0].id)).rows).toHaveLength(0);
    await db.exec(readFileSync("supabase/migrations/0095_consultant_notification_immediate.sql", "utf8"));
    expect((await db.query("select * from net.requests")).rows).toHaveLength(1);
  });
  it("queues only the current recipient and drops stale work after reassignment", async () => {
    const original = (await db.query<{ id: string }>("select id from consultant_notification_outbox where kind='assignment'")).rows[0];
    expect(await rpc("consultant_notice_payload", [original.id])).toMatchObject({ associateId: alice, active: true, leadId: lead });
    await manage("assign", { leadId: lead, userId: bob, version: 1 });
    expect(await rpc("consultant_notice_payload", [original.id])).toBeNull();
    const current = (await db.query<{ id: string }>("select id from consultant_notification_outbox where kind='assignment' order by sequence desc limit 1")).rows[0];
    expect(await rpc("consultant_notice_payload", [current.id])).toMatchObject({ associateId: bob, active: true });
    await syncMember(bob,"Bob",false,2);
    expect(await rpc("consultant_notice_payload", [current.id])).toBeNull();
  });

  it("invalidates schedule and task notifications when work changes", async () => {
    const schedule = randomUUID(), task = randomUUID();
    await db.query("insert into calendar_bookings(id,lead_id,status,start_time) values($1,$2,'confirmed',now()+interval '2 days')", [schedule,lead]);
    await db.query("insert into consultant_tasks(id,lead_id,title,due_at,created_by) values($1,$2,'Synthetic task',now()+interval '1 day',$3)", [task,lead,admin]);
    const [initialSchedule, initialTask] = await Promise.all([schedule,task].map(async id =>
      (await db.query<{ id: string }>("select id from consultant_notification_outbox where source_id=$1 order by sequence desc limit 1",[id])).rows[0].id,
    ));
    expect(await rpc("consultant_notice_payload",[initialSchedule])).toMatchObject({ kind:'schedule', status:'confirmed', active:true });
    expect(await rpc("consultant_notice_payload",[initialTask])).toMatchObject({ kind:'task', status:'open', active:true });
    await db.query("update calendar_bookings set status='cancelled' where id=$1",[schedule]);
    await db.query("update consultant_tasks set status='completed' where id=$1",[task]);
    expect(await rpc("consultant_notice_payload",[initialSchedule])).toBeNull();
    expect(await rpc("consultant_notice_payload",[initialTask])).toBeNull();
    const newSchedule=(await db.query<{ id: string }>("select id from consultant_notification_outbox where source_id=$1 order by sequence desc limit 1",[schedule])).rows[0].id;
    expect(await rpc("consultant_notice_payload",[newSchedule])).toMatchObject({ status:'cancelled', active:true, associateId:alice });
  });
  it("grants access only from accepted AMS membership and prevents stale activation after revocation", async () => {
    await expect(rpc("consultant_manage",[admin,"member",{userId:bob,name:"Bob",active:true}]))
      .rejects.toThrow("CONSULTANT_MANAGE_IN_AMS");
    await syncMember(alice,"Alice",false,2);
    await expect(read(alice)).rejects.toThrow("CONSULTANT_FORBIDDEN");
    expect(await syncMember(alice,"Alice",true,1)).toMatchObject({stale:true});
    await expect(read(alice)).rejects.toThrow("CONSULTANT_FORBIDDEN");
    await expect(syncMember(alice,"Alice",true,2)).rejects.toThrow("CONSULTANT_CONFLICT");
    await syncMember(alice,"Alice",true,3);
    expect((await read(alice)).total).toBe(1);
    await db.query("update consultant_members set ams_membership_id=null where user_id=$1",[alice]);
    await expect(read(alice)).rejects.toThrow("CONSULTANT_FORBIDDEN");
  });
  it("requires Portal verification for a new consultant owner while preserving Pipeline's regular owners", async () => {
    await expect(db.query("update leads set opportunity_owner=$1 where id=$2", [
      "bob@example.invalid",
      lead,
    ])).rejects.toThrow("CONSULTANT_ASSIGN_VIA_PORTAL");
    expect((await read(alice)).records[0].assigneeId).toBe(alice);
    await manage("assign", { leadId: lead, userId: bob, version: 1 });
    expect((await read(alice)).records[0]).toMatchObject({
      assigneeId: bob,
      canEdit: false,
    });
    expect((await read(bob)).records[0]).toMatchObject({
      assigneeId: bob,
      canEdit: true,
    });
    await db.query("update leads set opportunity_owner=$1 where id=$2", [
      "different@example.invalid",
      lead,
    ]);
    expect((await read(bob)).records[0]).toMatchObject({
      assigneeId: null,
      canEdit: false,
    });
  });

  it("does not assign an unverified or mismatched AMS identity", async () => {
    const data = { leadId: lead, userId: bob, version: 1 };
    await expect(rpc("consultant_manage", [admin, "assign", data]))
      .rejects.toThrow("CONSULTANT_AMS_REQUIRED");
    await expect(rpc("consultant_manage", [admin, "assign", { ...data, ...amsProof(alice) }]))
      .rejects.toThrow("CONSULTANT_AMS_REQUIRED");
    await db.query("update auth.users set email='changed@example.invalid' where id=$1", [bob]);
    expect((await db.query("select * from consultant_ams_roster($1)", [bob])).rows).toEqual([]);
    await expect(manage("assign", data)).rejects.toThrow("CONSULTANT_INVALID_MEMBER");
    expect((await read(alice)).records[0].assigneeId).toBe(alice);
  });

  it("keeps the verified APP roster private and omits unconfirmed logins", async () => {
    await db.query("update auth.users set email_confirmed_at=null where id=$1", [bob]);
    expect((await db.query("select user_id from consultant_ams_roster()")).rows).toEqual([{ user_id: alice }]);
    await db.exec("set role authenticated");
    try {
      await expect(db.query("select * from consultant_ams_roster()")).rejects.toThrow(/permission denied/);
    } finally { await db.exec("reset role"); }
  });

  it("paginates the team agenda and allows a read-only consultant to filter the assigned tasks", async () => {
    for (let n = 1; n <= 21; n++) {
      await save(alice, n, "task", {
        id: randomUUID(),
        title: `Task ${n}`,
        dueAt: "2099-01-01T00:00:00Z",
      });
    }
    expect(
      await rpc("consultant_agenda", [bob, 1, alice, "tasks"]),
    ).toMatchObject({
      total: 21,
      page: 1,
      records: [expect.objectContaining({ lead_id: lead })],
    });
    expect(
      await rpc("consultant_agenda", [bob, 0, "mine", "tasks"]),
    ).toMatchObject({ total: 0, records: [] });
  });

  it("cancels a scheduled proposal when the checklist changes and requires a fresh proposal for handoff", async () => {
    await save(alice, 1, "meeting", {
      answers: {},
      notes: "Initial",
      status: "completed",
    });
    const p = await proposal();
    const id = randomUUID();
    await queue(id, p.id);
    await save(alice, 2, "meeting", {
      answers: {},
      notes: "Updated scope",
      status: "completed",
    });
    expect(
      await rpc("consultant_claim_message", [randomUUID(), id]),
    ).toBeNull();
    await expect(
      rpc("consultant_queue_message", [
        alice,
        lead,
        3,
        randomUUID(),
        p.id,
        "proposal",
        {},
        "2020-01-01T00:00:00Z",
      ]),
    ).rejects.toThrow("CONSULTANT_STALE_PROPOSAL");
    await expect(
      save(alice, 3, "handoff", { note: "Approved" }),
    ).rejects.toThrow("CONSULTANT_PROPOSAL_REQUIRED");
  });
  it("only hands off confirmed delivery dates from the latest sent proposal", async () => {
    const prep = {
      startDate: "2026-12-14", endDate: "2026-12-15", format: "hybrid", location: "Jakarta",
      pic: "Rina", scope: "Lokakarya kolaborasi untuk 32 peserta", confirmed: true, proposalId: "",
      steps: [
        { id: randomUUID(), title: "Bahas ruang lingkup", mode: "online", date: "2026-12-04T10:00:00+07:00", place: "https://meeting.example.invalid/review", done: true },
        { id: randomUUID(), title: "Tinjau lokasi", mode: "offline", date: "2026-12-08T10:00:00+07:00", place: "Jakarta", done: true },
      ],
    };
    const outcomes = { goal: "Tingkatkan kolaborasi", goalAgreed: true, indicators: [{ text: "Observasi atasan", agreed: false }] };
    const prepare = (version: number, input: typeof prep, actor = alice) =>
      rpc("consultant_prepare_delivery", [actor, lead, version, input]);
    const handoff = (version: number) => rpc("consultant_submit_delivery_handoff", [
      alice, lead, version, { note: "Sudah sepakat", outcomes },
    ]);

    await save(alice, 1, "meeting", { answers: {}, notes: "", status: "completed" });
    const first = await proposal();
    await db.query("update consultant_proposals set status='sent' where id=$1", [first.id]);
    await expect(handoff(2)).rejects.toThrow("CONSULTANT_DELIVERY_AGREEMENT_REQUIRED");
    await expect(prepare(2, { ...prep, proposalId: first.id }, bob)).rejects.toThrow("CONSULTANT_NOT_ASSIGNED");
    await prepare(2, { ...prep, proposalId: first.id });
    await expect(handoff(2)).rejects.toThrow("CONSULTANT_CONFLICT");

    const latest = await proposal(alice, "b".repeat(64), 3);
    await db.query("update consultant_proposals set status='sent' where id=$1", [latest.id]);
    await expect(handoff(3)).rejects.toThrow("CONSULTANT_DELIVERY_AGREEMENT_REQUIRED");
    await expect(prepare(3, { ...prep, proposalId: first.id })).rejects.toThrow("CONSULTANT_PROPOSAL_REQUIRED");
    const finalPrep = { ...prep, proposalId: latest.id };
    await prepare(3, finalPrep);
    expect((await db.query("select opportunity_stage from leads where id=$1", [lead])).rows).toEqual([{ opportunity_stage: "consultation" }]);
    await handoff(4);
    expect((await db.query("select handoff from consultant_workspaces where lead_id=$1", [lead])).rows[0]).toMatchObject({
      handoff: { proposalId: latest.id, delivery: finalPrep, outcomes },
    });
    expect((await db.query("select opportunity_stage from leads where id=$1", [lead])).rows).toEqual([{ opportunity_stage: "won" }]);
    await expect(prepare(5, finalPrep)).rejects.toThrow("CONSULTANT_CLOSED");
    expect((await db.query("select has_function_privilege('authenticated','consultant_submit_delivery_handoff(uuid,uuid,integer,jsonb)','execute') as permitted")).rows)
      .toEqual([{ permitted: false }]);
  });
  it("lets every consultant read team work and scopes writes to the assigned account", async () => {
    expect((await read()).records[0]).toMatchObject({
      id: lead,
      assigneeId: alice,
      canEdit: true,
    });
    expect((await read(bob)).records[0]).toMatchObject({
      id: lead,
      assigneeId: alice,
      canEdit: false,
    });
    expect(await read(bob, "mine")).toMatchObject({ total: 0 });
    await expect(
      save(bob, 1, "activity", { note: "Not authorized" }),
    ).rejects.toThrow("CONSULTANT_NOT_ASSIGNED");
    expect(
      await rpc("consultant_portal_detail", [bob, lead, 0]),
    ).toHaveProperty("record");
    await save(alice, 1, "activity", { note: "Client replied" });
    await expect(save(alice, 1, "activity", { note: "Stale" })).rejects.toThrow(
      "CONSULTANT_CONFLICT",
    );
  });
  it("denies client/admin operations even when IDs and RPC names are known", async () => {
    await expect(read(client)).rejects.toThrow("CONSULTANT_FORBIDDEN");
    await expect(
      rpc("consultant_manage", [
        alice,
        "assign",
        { leadId: lead, userId: bob, version: 1 },
      ]),
    ).rejects.toThrow("CONSULTANT_ADMIN_REQUIRED");
    for (const role of ["anon", "authenticated"]) {
      await db.exec(`set role ${role}`);
      await expect(read(admin)).rejects.toThrow(/permission denied/);
      await expect(
        db.query("select * from consultant_workspaces"),
      ).rejects.toThrow(/permission denied/);
      await db.exec("reset role");
    }
  });
  it("keeps distinct opportunities from the same company independently assigned", async () => {
    const other = randomUUID();
    await db.query(
      `insert into leads(id,name,email,company) values($1,'Client','client@example.invalid','Synthetic Org')`,
      [other],
    );
    await manage("assign", { leadId: other, userId: bob, version: 0 });
    const data = await read();
    expect(data.total).toBe(2);
    expect(data.records.find((row) => row.id === other)?.canEdit).toBe(false);
    expect((await read(alice, "mine")).records.map((row) => row.id)).toEqual([
      lead,
    ]);
  });
  it("counts/searches before pagination and exposes unassigned work read-only", async () => {
    await db.exec(
      `insert into leads(id,name,email,company) select gen_random_uuid(),'Synthetic '||i,'test'||i||'@example.invalid','Other' from generate_series(1,1005)i`,
    );
    expect((await read()).total).toBe(1006);
    expect((await read(alice, "all", 50)).records).toHaveLength(6);
    expect((await read(alice, "all", 0, "Synthetic 1005")).total).toBe(1);
    expect(
      (await read(alice, "unassigned")).records.every(
        (row) => row.canEdit === false,
      ),
    ).toBe(true);
  });
  it("blocks deactivated or downgraded accounts while retaining the shared archive", async () => {
    await manage("member", { userId: alice, name: "Alice", active: false });
    await expect(read()).rejects.toThrow("CONSULTANT_FORBIDDEN");
    expect((await read(bob)).total).toBe(1);
    await db.query("update profiles set role='client' where id=$1", [bob]);
    await expect(read(bob)).rejects.toThrow("CONSULTANT_FORBIDDEN");
  });
  it("preserves source answers and rejects a draft/unrelated submission", async () => {
    const source = randomUUID();
    await db.query(
      `insert into spin_submissions values($1,'{"email":"client@example.invalid"}','{"example":"Original"}','spin-v3.2-ceo-2026-10-22',null)`,
      [source],
    );
    await expect(
      save(alice, 1, "source", { sourceId: source }),
    ).rejects.toThrow("CONSULTANT_INVALID_SOURCE");
    await db.query(
      "update spin_submissions set submitted_at=now() where id=$1",
      [source],
    );
    await save(alice, 1, "source", { sourceId: source });
    await save(alice, 2, "meeting", {
      answers: { example: "Clarification" },
      notes: "",
      status: "completed",
    });
    expect(
      (
        await db.query<{ answers: object }>(
          "select answers from spin_submissions",
        )
      ).rows[0].answers,
    ).toEqual({ example: "Original" });
    await expect(
      save(alice, 3, "source", { sourceId: source }),
    ).rejects.toThrow("CONSULTANT_SOURCE_LOCKED");
  });
  it("validates completion, creates one proposal snapshot per input and protects colleague proposals", async () => {
    await expect(proposal(alice, "a".repeat(64), 1)).rejects.toThrow(
      "CONSULTANT_CHECKLIST_REQUIRED",
    );
    await save(alice, 1, "meeting", {
      answers: {},
      notes: "Ready",
      status: "completed",
    });
    const first = await proposal();
    expect(await proposal()).toEqual(first);
    expect((await proposal(alice, "b".repeat(64))).revision).toBe(2);
    await expect(proposal(bob)).rejects.toThrow("CONSULTANT_NOT_ASSIGNED");
  });
  it("requires task and message IDs to belong to the authorized opportunity", async () => {
    const task = randomUUID();
    await save(alice, 1, "task", {
      id: task,
      title: "Call client",
      dueAt: "2099-01-01",
    });
    await expect(
      save(bob, 2, "complete_task", { taskId: task, revision: 1 }),
    ).rejects.toThrow("CONSULTANT_NOT_ASSIGNED");
    await expect(
      save(alice, 2, "complete_task", { taskId: randomUUID(), revision: 1 }),
    ).rejects.toThrow("CONSULTANT_CONFLICT");
    await save(alice, 2, "complete_task", { taskId: task, revision: 1 });
  });
  it("queues idempotently, claims once and prevents reassignment while a send is in flight", async () => {
    await save(alice, 1, "meeting", {
      answers: {},
      notes: "",
      status: "completed",
    });
    const p = await proposal(),
      message = randomUUID(),
      lease = randomUUID();
    const first = await queue(message, p.id);
    expect(await queue(message, p.id)).toEqual(first);
    await expect(
      queue(message, p.id, alice, { subject: "Changed", body: "Changed" }),
    ).rejects.toThrow("CONSULTANT_CONFLICT");
    expect(
      await rpc("consultant_claim_message", [lease, message]),
    ).toHaveProperty("id", message);
    expect(
      await rpc("consultant_claim_message", [randomUUID(), message]),
    ).toBeNull();
    await expect(
      manage("assign", { leadId: lead, userId: bob, version: 2 }),
    ).rejects.toThrow("CONSULTANT_SEND_IN_FLIGHT");
    expect(
      await rpc("consultant_finish_message", [
        message,
        randomUUID(),
        "accepted",
        "wrong",
        null,
      ]),
    ).toBe(false);
    expect(
      await rpc("consultant_finish_message", [
        message,
        lease,
        "accepted",
        "provider-id",
        null,
      ]),
    ).toBe(true);
    expect(
      (
        await db.query<{ status: string }>(
          "select status from consultant_proposals",
        )
      ).rows[0].status,
    ).toBe("sent");
  });
  it("cancels queued old-owner messages on reassignment and removes old-owner write capability", async () => {
    await save(alice, 1, "meeting", {
      answers: {},
      notes: "",
      status: "completed",
    });
    const p = await proposal(),
      message = randomUUID();
    await queue(message, p.id);
    await manage("assign", { leadId: lead, userId: bob, version: 2 });
    expect((await read()).records[0].canEdit).toBe(false);
    expect((await read(bob)).records[0].canEdit).toBe(true);
    expect(
      (
        await db.query<{ status: string }>(
          "select status from consultant_messages",
        )
      ).rows[0].status,
    ).toBe("cancelled");
    await expect(
      save(alice, 3, "activity", { note: "Old owner" }),
    ).rejects.toThrow("CONSULTANT_NOT_ASSIGNED");
  });
  it("marks interrupted processing uncertain and never blindly resends it", async () => {
    await save(alice, 1, "meeting", {
      answers: {},
      notes: "",
      status: "completed",
    });
    const p = await proposal(),
      message = randomUUID();
    await queue(message, p.id);
    await rpc("consultant_claim_message", [randomUUID(), message]);
    await db.query(
      "update consultant_messages set lease_until=now()-interval '1 minute' where id=$1",
      [message],
    );
    await rpc("consultant_expire_messages");
    expect(
      (
        await db.query<{ status: string }>(
          "select status from consultant_messages",
        )
      ).rows[0].status,
    ).toBe("uncertain");
    expect(
      await rpc("consultant_claim_message", [randomUUID(), message]),
    ).toBeNull();
  });
});
