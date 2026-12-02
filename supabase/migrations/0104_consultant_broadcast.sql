-- Prospects, owned campaigns, immutable delivery attempts and campaign referral attribution.
begin;
create table if not exists public.consultant_prospects (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.consultant_members(user_id),
  name text not null check (length(btrim(name)) between 1 and 200),
  email text check (email=lower(btrim(email)) and length(email)<=254),
  company text not null default '',
  source text not null,
  stage text not null default 'new' check (stage in ('new','nurturing')),
  consent_at timestamptz,
  consent_source text,
  opted_out_at timestamptz,
  created_at timestamptz not null default now(),
  unique(owner_id,email),
  check ((consent_at is null)=(consent_source is null))
);
create index if not exists consultant_prospects_owner_idx on public.consultant_prospects(owner_id,created_at desc,id);

create table if not exists public.consultant_campaigns (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.consultant_members(user_id),
  title text not null,
  destination text not null check (destination in ('recommendation','team_diagnosis','individual_diagnosis','inquiry')),
  status text not null default 'draft' check (status in ('draft','scheduled','paused','completed')),
  steps jsonb not null,
  created_at timestamptz not null default now()
);
create index if not exists consultant_campaigns_owner_idx on public.consultant_campaigns(owner_id,created_at desc,id);

create table if not exists public.consultant_campaign_deliveries (
  id uuid primary key default gen_random_uuid(),
  campaign_id uuid not null references public.consultant_campaigns(id),
  prospect_id uuid not null references public.consultant_prospects(id),
  step smallint not null check (step between 0 and 3),
  due_at timestamptz not null,
  status text not null default 'queued' check (status in ('queued','processing','sent','canceled','failed','uncertain')),
  reason text,
  claimed_at timestamptz,
  sent_at timestamptz,
  provider_email_id text unique,
  unique(campaign_id,prospect_id,step)
);
create index if not exists consultant_campaign_pending_idx on public.consultant_campaign_deliveries(due_at,id) where status='queued';
create table if not exists public.consultant_campaign_replies (
  campaign_id uuid not null references public.consultant_campaigns(id),
  prospect_id uuid not null references public.consultant_prospects(id),
  recorded_at timestamptz not null default now(),
  primary key(campaign_id,prospect_id)
);
alter table public.consultant_campaign_replies enable row level security;
revoke all on public.consultant_campaign_replies from public,anon,authenticated;
grant select,insert on public.consultant_campaign_replies to service_role;

alter table public.associate_referral_visits add column if not exists campaign_id uuid references public.consultant_campaigns(id);
create index if not exists consultant_campaign_visits_idx on public.associate_referral_visits(campaign_id,created_at) where campaign_id is not null;

alter table public.consultant_prospects enable row level security;
alter table public.consultant_campaigns enable row level security;
alter table public.consultant_campaign_deliveries enable row level security;
revoke all on public.consultant_prospects,public.consultant_campaigns,public.consultant_campaign_deliveries from public,anon,authenticated;
grant select,insert,update on public.consultant_prospects,public.consultant_campaigns,public.consultant_campaign_deliveries to service_role;

create or replace function public.consultant_send_profile(p_owner uuid)
returns table(associate_id uuid, code text, name text, email text)
language sql stable security definer set search_path=pg_catalog,public as $$
  select m.ams_associate_id,c.code,m.display_name,m.email
  from public.consultant_members m
  join public.associate_referral_codes c on c.associate_id=m.ams_associate_id and c.enabled
  join public.profiles p on p.id=m.user_id and p.role in ('admin','consultant','facilitator')
  join auth.users u on u.id=m.user_id and lower(btrim(u.email))=m.email and u.email_confirmed_at is not null
  where m.user_id=p_owner and m.active and m.ams_status='active' and m.ams_associate_status='active'
    and m.agreement_accepted_at is not null;
$$;

create or replace function public.consultant_schedule_campaign(p_owner uuid,p_campaign uuid,p_ids uuid[])
returns integer language plpgsql security definer set search_path=pg_catalog,public as $$
declare campaign public.consultant_campaigns; count_rows int;
begin
  if not exists(select 1 from public.consultant_send_profile(p_owner)) then raise exception 'CONSULTANT_REFERRAL_REQUIRED'; end if;
  select * into campaign from public.consultant_campaigns where id=p_campaign and owner_id=p_owner for update;
  if not found then raise exception 'CONSULTANT_NOT_FOUND'; end if;
  if campaign.status<>'draft' then raise exception 'CONSULTANT_CONFLICT'; end if;
  if (campaign.steps->0->>'dueAt')::timestamptz<=clock_timestamp() then raise exception 'CONSULTANT_CAMPAIGN_PAST'; end if;
  insert into public.consultant_campaign_deliveries(campaign_id,prospect_id,step,due_at)
  select campaign.id,p.id,(s->>'step')::int,(s->>'dueAt')::timestamptz
  from public.consultant_prospects p cross join lateral jsonb_array_elements(campaign.steps) s
  where p.owner_id=p_owner and (p_ids is null or p.id=any(p_ids))
    and p.email is not null and p.consent_at<=now() and p.opted_out_at is null
    and not exists(select 1 from public.email_suppressions e where e.email=p.email);
  get diagnostics count_rows=row_count;
  if count_rows=0 then raise exception 'CONSULTANT_NO_RECIPIENTS'; end if;
  update public.consultant_campaigns set status='scheduled' where id=p_campaign;
  return count_rows;
end;
$$;

create or replace function public.consultant_campaign_blocker(p_delivery uuid)
returns text language sql stable security definer set search_path=pg_catalog,public as $$
  select case
    when p.consent_at is null or p.opted_out_at is not null or exists(
      select 1 from public.email_suppressions e where e.email=p.email
    ) then 'Izin email tidak aktif'
    when exists(select 1 from public.consultant_campaign_replies r
      where r.campaign_id=d.campaign_id and r.prospect_id=d.prospect_id
    ) then 'Balasan dicatat di portal'
    when exists(
      select 1 from public.associate_referral_entries e
      join public.associate_referral_visits v on v.id=e.visit_id and v.campaign_id=c.id
      join public.associate_referral_cases r on r.id=e.case_id
      where r.email_key=public.referral_email_key(p.email) and e.source<>'booking'
    ) then 'Formulir kampanye sudah diisi'
    when d.step>0 and exists(
      select 1 from public.consultant_campaign_deliveries prev
      where prev.campaign_id=d.campaign_id and prev.prospect_id=d.prospect_id and prev.step<d.step
        and prev.status in ('failed','uncertain','canceled')
    ) then 'Rangkaian sebelumnya dihentikan'
  end
  from public.consultant_campaign_deliveries d join public.consultant_prospects p on p.id=d.prospect_id
  join public.consultant_campaigns c on c.id=d.campaign_id where d.id=p_delivery;
$$;

create or replace function public.claim_consultant_campaign_deliveries(p_limit int default 15)
returns table(id uuid,owner_id uuid) language plpgsql security definer set search_path=pg_catalog,public as $$
begin
  update public.consultant_campaign_deliveries d set status='uncertain',reason='Status pengiriman perlu diperiksa'
    where d.status='processing' and d.claimed_at<now()-interval '10 minutes';
  update public.consultant_campaigns c set status='completed' where c.status='scheduled'
    and not exists(select 1 from public.consultant_campaign_deliveries d where d.campaign_id=c.id and d.status in ('queued','processing'));
  return query with candidates as (
    select d.id,c.owner_id from public.consultant_campaign_deliveries d
    join public.consultant_campaigns c on c.id=d.campaign_id
    where d.status='queued' and d.due_at<=now() and c.status='scheduled'
      and not exists(select 1 from public.consultant_campaign_deliveries prior
        where prior.campaign_id=d.campaign_id and prior.prospect_id=d.prospect_id and prior.step<d.step
          and prior.status in ('queued','processing'))
    order by d.due_at,d.id limit greatest(1,least(p_limit,30)) for update of d skip locked
  ), claimed as (
    update public.consultant_campaign_deliveries d set status='processing',claimed_at=now()
    from candidates a where d.id=a.id returning d.id,a.owner_id
  )
  select claimed.id,claimed.owner_id from claimed;
end;
$$;

create or replace function public.consultant_campaign_envelope(p_delivery uuid)
returns jsonb language sql stable security definer set search_path=pg_catalog,public as $$
  select jsonb_build_object('email',p.email,'contactName',p.name,'campaignId',c.id,'sender',m.name,
    'replyTo',m.email,'scheduled',c.status='scheduled','blocker',public.consultant_campaign_blocker(d.id),
    'message',(select s from jsonb_array_elements(c.steps) s where (s->>'step')::int=d.step))
  from public.consultant_campaign_deliveries d
  join public.consultant_prospects p on p.id=d.prospect_id
  join public.consultant_campaigns c on c.id=d.campaign_id
  cross join lateral public.consultant_send_profile(c.owner_id) m
  where d.id=p_delivery and d.status='processing' and p.owner_id=c.owner_id;
$$;

create or replace function public.consultant_campaign_list(p_owner uuid,p_page int)
returns jsonb language sql stable security definer set search_path=pg_catalog,public as $$
  select coalesce(jsonb_agg(to_jsonb(c)-'owner_id'||jsonb_build_object(
    'ownerName',m.display_name,
    'recipients',(select count(*) from public.consultant_campaign_deliveries d where d.campaign_id=c.id and d.step=0),
    'conversions',(select count(distinct r.email_key) from public.associate_referral_entries e
      join public.associate_referral_visits v on v.id=e.visit_id and v.campaign_id=c.id
      join public.associate_referral_cases r on r.id=e.case_id where r.review_status='verified' and e.source<>'booking'),
    'replies',(select count(*) from public.consultant_campaign_replies r where r.campaign_id=c.id),
    'counts',(select coalesce(jsonb_object_agg(a.status,a.total),'{}') from (
      select d.status,count(*) total from public.consultant_campaign_deliveries d where d.campaign_id=c.id group by d.status
    ) a)
  ) order by c.created_at desc,c.id),'[]')
  from (select * from public.consultant_campaigns where p_owner is null or owner_id=p_owner
    order by created_at desc,id offset p_page*20 limit 20) c
  join public.consultant_members m on m.user_id=c.owner_id;
$$;

create or replace function public.consultant_campaign_results(p_owner uuid,p_campaign uuid,p_page int)
returns jsonb language sql stable security definer set search_path=pg_catalog,public as $$
  select coalesce(jsonb_agg(x order by due_at,id),'[]') from (
    select d.id,d.due_at,jsonb_build_object('id',d.id,'prospectId',p.id,'name',p.name,'step',d.step,
      'dueAt',d.due_at,'status',d.status,'reason',d.reason,'event',(select case e.event_type
        when 'email.delivered' then 'delivered' when 'email.bounced' then 'bounced' when 'email.complained' then 'complained'
        when 'email.suppressed' then 'suppressed' when 'email.failed' then 'failed' end
      from public.email_delivery_events e where e.provider='resend' and e.email_id=d.provider_email_id
        and e.event_type in ('email.delivered','email.bounced','email.complained','email.suppressed','email.failed')
      order by (e.event_type<>'email.delivered') desc,e.received_at desc limit 1)) x
    from public.consultant_campaign_deliveries d join public.consultant_campaigns c on c.id=d.campaign_id
    join public.consultant_prospects p on p.id=d.prospect_id
    where c.id=p_campaign and (p_owner is null or c.owner_id=p_owner)
    order by d.due_at,d.id offset p_page*50 limit 50
  ) a;
$$;

create or replace function public.consultant_campaign_visit(p_campaign uuid,p_existing uuid)
returns jsonb language plpgsql security definer set search_path=pg_catalog,public as $$
declare campaign public.consultant_campaigns; profile record; previous jsonb; new_visit uuid; expiry timestamptz;
begin
  select * into campaign from public.consultant_campaigns where id=p_campaign and status<>'draft';
  if not found then return null; end if;
  select * into profile from public.consultant_send_profile(campaign.owner_id);
  if not found then return jsonb_build_object('destination',campaign.destination); end if;
  previous:=public.referral_lookup(p_existing,null);
  if previous is not null and (previous->>'associateId' is distinct from profile.associate_id::text
    or previous->>'method'='manual') then
    return jsonb_build_object('destination',campaign.destination);
  end if;
  insert into public.associate_referral_visits(associate_id,code,method,campaign_id)
    values(profile.associate_id,profile.code,'link',campaign.id) returning id,expires_at into new_visit,expiry;
  return jsonb_build_object('destination',campaign.destination,'visitId',new_visit,'expiresAt',expiry);
end;
$$;

create or replace function public.record_consultant_campaign_reply(p_actor uuid,p_campaign uuid,p_prospect uuid)
returns void language plpgsql security definer set search_path=pg_catalog,public as $$
begin
  if not exists(select 1 from public.consultant_campaign_deliveries d
    join public.consultant_campaigns c on c.id=d.campaign_id
    where d.campaign_id=p_campaign and d.prospect_id=p_prospect and c.owner_id=p_actor and d.status='sent')
  then raise exception 'CONSULTANT_NOT_FOUND'; end if;
  insert into public.consultant_campaign_replies(campaign_id,prospect_id)
    values(p_campaign,p_prospect) on conflict do nothing;
  update public.consultant_campaign_deliveries set status='canceled',reason='Balasan dicatat di portal'
    where campaign_id=p_campaign and prospect_id=p_prospect and status='queued';
end;
$$;
revoke all on function public.record_consultant_campaign_reply(uuid,uuid,uuid) from public,anon,authenticated;
grant execute on function public.record_consultant_campaign_reply(uuid,uuid,uuid) to service_role;

create or replace function public.consultant_prospect_links(p_owner uuid,p_ids uuid[]) returns jsonb
language sql stable security definer set search_path=pg_catalog,public as $$
  select coalesce(jsonb_object_agg(p.id,jsonb_build_object('id',l.id,'stage',l.opportunity_stage)),'{}')
  from public.consultant_prospects p join public.leads l on l.email=p.email
  join public.consultant_workspaces w on w.lead_id=l.id and w.assignee_id=p_owner
  where p.owner_id=p_owner and p.id=any(p_ids);
$$;
revoke all on function public.consultant_prospect_links(uuid,uuid[]) from public,anon,authenticated;
grant execute on function public.consultant_prospect_links(uuid,uuid[]) to service_role;

create or replace function public.consultant_broadcast_audience(p_owner uuid) returns integer
language sql stable security definer set search_path=pg_catalog,public as $$
  select count(*)::int from public.consultant_prospects p where p.owner_id=p_owner
    and p.email is not null and p.consent_at<=now() and p.opted_out_at is null
    and not exists(select 1 from public.email_suppressions e where e.email=p.email);
$$;

create or replace function public.reschedule_consultant_campaign_step(p_owner uuid,p_campaign uuid,p_step int,p_due timestamptz)
returns integer language plpgsql security definer set search_path=pg_catalog,public as $$
declare campaign public.consultant_campaigns; changed int;
begin
  select * into campaign from public.consultant_campaigns where id=p_campaign and owner_id=p_owner for update;
  if not found then raise exception 'CONSULTANT_NOT_FOUND'; end if;
  if campaign.status<>'paused' then raise exception 'CONSULTANT_CONFLICT'; end if;
  if p_due<=now() then raise exception 'CONSULTANT_CAMPAIGN_PAST'; end if;
  if exists(select 1 from jsonb_array_elements(campaign.steps) x
    where (x->>'step')::int<p_step and (x->>'dueAt')::timestamptz>=p_due
       or (x->>'step')::int>p_step and (x->>'dueAt')::timestamptz<=p_due)
  then raise exception 'CONSULTANT_CAMPAIGN_STEP_ORDER'; end if;
  update public.consultant_campaign_deliveries set due_at=p_due
    where campaign_id=p_campaign and step=p_step and status='queued';
  get diagnostics changed=row_count;
  if changed=0 then raise exception 'CONSULTANT_NO_PENDING'; end if;
  update public.consultant_campaigns set steps=(
    select jsonb_agg(case when (x->>'step')::int=p_step then x||jsonb_build_object('dueAt',p_due) else x end order by (x->>'step')::int)
    from jsonb_array_elements(campaign.steps) x) where id=p_campaign;
  return changed;
end;
$$;

revoke all on function public.consultant_broadcast_audience(uuid),public.reschedule_consultant_campaign_step(uuid,uuid,int,timestamptz)
  from public,anon,authenticated;
grant execute on function public.consultant_broadcast_audience(uuid),public.reschedule_consultant_campaign_step(uuid,uuid,int,timestamptz) to service_role;

revoke all on function public.consultant_send_profile(uuid),public.consultant_schedule_campaign(uuid,uuid,uuid[]),
  public.consultant_campaign_blocker(uuid),public.claim_consultant_campaign_deliveries(int),
  public.consultant_campaign_envelope(uuid),public.consultant_campaign_list(uuid,int),
  public.consultant_campaign_results(uuid,uuid,int),public.consultant_campaign_visit(uuid,uuid)
  from public,anon,authenticated;
grant execute on function public.consultant_send_profile(uuid),public.consultant_schedule_campaign(uuid,uuid,uuid[]),
  public.claim_consultant_campaign_deliveries(int),public.consultant_campaign_envelope(uuid),
  public.consultant_campaign_list(uuid,int),public.consultant_campaign_results(uuid,uuid,int),
  public.consultant_campaign_visit(uuid,uuid) to service_role;
commit;
