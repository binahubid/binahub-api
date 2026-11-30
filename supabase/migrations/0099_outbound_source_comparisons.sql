begin;

create table if not exists public.outbound_source_comparisons (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(btrim(name)) between 3 and 150),
  created_by text not null,
  created_at timestamptz not null default now()
);

create table if not exists public.outbound_source_comparison_campaigns (
  campaign_id uuid primary key references public.acquisition_campaigns(id),
  comparison_id uuid not null references public.outbound_source_comparisons(id),
  source_label text not null check (source_label in ('apollo', 'sellbird')),
  research_minutes integer check (research_minutes >= 0),
  cost_idr bigint check (cost_idr >= 0),
  unique (comparison_id, source_label)
);

alter table public.outbound_email_deliveries
  add column if not exists comparison_id uuid references public.outbound_source_comparisons(id),
  add column if not exists positive_reply boolean not null default false,
  add column if not exists meeting_booked boolean not null default false,
  add column if not exists outcome_recorded_at timestamptz,
  add column if not exists outcome_recorded_by text;

-- Existing queue functions use ON CONFLICT DO NOTHING and return the skipped count.
create unique index if not exists outbound_comparison_initial_email_unique
  on public.outbound_email_deliveries(comparison_id, email)
  where kind = 'initial' and comparison_id is not null;

create or replace function public.assign_outbound_comparison_to_delivery()
returns trigger language plpgsql set search_path = public, pg_temp as $$
begin
  new.comparison_id := null;
  if new.kind = 'initial' then
    -- The same campaign lock is taken when pairing campaigns and when queueing.
    perform pg_advisory_xact_lock(hashtextextended(new.campaign_id::text,61));
    select comparison_id into new.comparison_id
      from public.outbound_source_comparison_campaigns where campaign_id = new.campaign_id;
    if new.comparison_id is not null then
      -- Serialize batches across the pair even when email order differs.
      perform pg_advisory_xact_lock(hashtextextended(new.comparison_id::text,99));
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists assign_outbound_comparison_to_delivery on public.outbound_email_deliveries;
create trigger assign_outbound_comparison_to_delivery before insert on public.outbound_email_deliveries
for each row execute function public.assign_outbound_comparison_to_delivery();

create or replace function public.create_outbound_source_comparison(
  p_name text, p_apollo uuid, p_sellbird uuid, p_actor text
) returns uuid language plpgsql set search_path = public, pg_temp as $$
declare comparison uuid;
begin
  if p_apollo is null or p_sellbird is null or p_apollo = p_sellbird then
    raise exception 'OUTBOUND_COMPARISON_DISTINCT_CAMPAIGNS';
  end if;
  perform pg_advisory_xact_lock(hashtextextended(least(p_apollo,p_sellbird)::text,61));
  perform pg_advisory_xact_lock(hashtextextended(greatest(p_apollo,p_sellbird)::text,61));
  if (select count(*) from public.acquisition_campaigns where id in (p_apollo,p_sellbird)
      and channel = 'email' and status in ('approved','active')) <> 2 then
    raise exception 'OUTBOUND_COMPARISON_CAMPAIGNS_NOT_READY';
  end if;
  if exists (select 1 from public.outbound_source_comparison_campaigns where campaign_id in (p_apollo,p_sellbird)) then
    raise exception 'OUTBOUND_COMPARISON_CAMPAIGN_IN_USE';
  end if;
  if exists (select 1 from public.outbound_email_deliveries where campaign_id in (p_apollo,p_sellbird) and kind = 'initial') then
    raise exception 'OUTBOUND_COMPARISON_ALREADY_QUEUED';
  end if;

  insert into public.outbound_source_comparisons(name,created_by)
    values (btrim(p_name),p_actor) returning id into comparison;
  insert into public.outbound_source_comparison_campaigns(campaign_id,comparison_id,source_label)
    values (p_apollo,comparison,'apollo'), (p_sellbird,comparison,'sellbird');
  return comparison;
end;
$$;

create or replace function public.outbound_source_comparison_summary(p_comparison uuid)
returns jsonb language sql stable set search_path = public, pg_temp as $$
  with members as (
    select * from public.outbound_source_comparison_campaigns where comparison_id = p_comparison
  ), candidates as (
    select m.campaign_id, lower(btrim(p.email)) as email,
           bool_or(p.validation_status = 'valid' and b.status in ('approved','processing','completed')
             and b.approved_at is not null and b.approved_by is not null and p.consent_status <> 'opted_out' and (p.lawful_basis_snapshot <> 'consent' or p.consent_status = 'opted_in')) as approved
    from members m
    join public.acquisition_prospects p on p.campaign_id = m.campaign_id
    join public.prospect_import_batches b on b.id = p.batch_id
    where p.email is not null and btrim(p.email) <> ''
    group by m.campaign_id, lower(btrim(p.email))
  ), shared as (
    select email from candidates group by email having count(*) > 1
  ), intake as (
    select c.campaign_id, count(*) as imported, count(*) filter (where c.approved) as approved
    from candidates c left join shared s using(email)
    where s.email is null group by c.campaign_id
  ), delivery as (
    select d.*, s.email is not null as shared
    from public.outbound_email_deliveries d left join shared s on s.email = d.email
    where d.comparison_id = p_comparison and d.kind = 'initial' and d.status = 'sent'
  ), totals as (
    select campaign_id, count(*) as sent, count(*) filter (where positive_reply) as positive,
           count(*) filter (where meeting_booked) as meetings
    from delivery where not shared group by campaign_id
  )
  select jsonb_build_object(
    'sharedCount', (select count(*) from shared),
    'sharedSent', (select count(*) from delivery where shared),
    'sharedPositive', (select count(*) from delivery where shared and positive_reply),
    'sharedMeetings', (select count(*) from delivery where shared and meeting_booked),
    'sharedAddresses', coalesce((
      select jsonb_agg(jsonb_build_object('email', s.email, 'queuedFrom', m.source_label) order by s.email)
      from (select email from shared order by email limit 100) s
      left join public.outbound_email_deliveries d on d.comparison_id = p_comparison and d.kind = 'initial' and d.email = s.email
      left join members m on m.campaign_id = d.campaign_id
    ), '[]'::jsonb),
    'groups', coalesce((
      select jsonb_agg(jsonb_build_object(
        'campaignId', m.campaign_id, 'label', m.source_label, 'campaignName', c.name,
        'researchMinutes', m.research_minutes, 'costIdr', m.cost_idr,
        'imported', coalesce(i.imported,0), 'approved', coalesce(i.approved,0),
        'sent', coalesce(t.sent,0), 'positive', coalesce(t.positive,0), 'meetings', coalesce(t.meetings,0)
      ) order by m.source_label) from members m join public.acquisition_campaigns c on c.id = m.campaign_id
      left join intake i on i.campaign_id = m.campaign_id left join totals t on t.campaign_id = m.campaign_id
    ), '[]'::jsonb),
    'recipients', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', d.id, 'name', d.name, 'email', d.email, 'company', d.company, 'label', m.source_label,
        'shared', d.shared, 'positiveReply', d.positive_reply, 'meetingBooked', d.meeting_booked
      ) order by d.created_at desc)
      from (select * from delivery order by created_at desc limit 100) d
      join members m on m.campaign_id = d.campaign_id
    ), '[]'::jsonb)
  );
$$;

alter table public.outbound_source_comparisons enable row level security;
alter table public.outbound_source_comparison_campaigns enable row level security;
revoke all on public.outbound_source_comparisons, public.outbound_source_comparison_campaigns from public, anon, authenticated;
grant select on public.outbound_source_comparisons, public.outbound_source_comparison_campaigns to service_role;
grant insert on public.outbound_source_comparisons, public.outbound_source_comparison_campaigns to service_role;
grant update(research_minutes,cost_idr) on public.outbound_source_comparison_campaigns to service_role;
revoke all on function public.assign_outbound_comparison_to_delivery() from public, anon, authenticated;
revoke all on function public.create_outbound_source_comparison(text,uuid,uuid,text) from public, anon, authenticated;
revoke all on function public.outbound_source_comparison_summary(uuid) from public, anon, authenticated;
grant execute on function public.create_outbound_source_comparison(text,uuid,uuid,text) to service_role;
grant execute on function public.outbound_source_comparison_summary(uuid) to service_role;

commit;
