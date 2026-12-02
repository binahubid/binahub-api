-- Aggregate from the CRM and durable delivery records. Paid platform figures are imported by an admin.
begin;
create table if not exists public.sales_ads_daily (
  day date not null,
  platform text not null check (platform in ('google','meta','linkedin','tiktok','other')),
  campaign text not null,
  impressions bigint not null check(impressions>=0),
  clicks bigint not null check(clicks between 0 and impressions),
  spend_idr numeric(16,2) not null check(spend_idr>=0),
  imported_by uuid not null,
  imported_at timestamptz not null default now(),
  primary key(day,platform,campaign)
);
alter table public.sales_ads_daily enable row level security;
revoke all on public.sales_ads_daily from public,anon,authenticated;
grant select,insert,update on public.sales_ads_daily to service_role;

create index if not exists consultant_analytics_email_event_idx
  on public.email_delivery_events(email_id,event_type) where email_id is not null;

create or replace function public.sales_analytics(
  p_owner uuid,p_from date,p_to date,p_source text default null
) returns jsonb language sql stable security definer set search_path=pg_catalog,public as $$
with bounds as (
  select p_from::timestamp at time zone 'Asia/Jakarta' as since,
    (p_to+1)::timestamp at time zone 'Asia/Jakarta' as until
  where p_to>=p_from and p_to-p_from<=365
), partitioned as (
  select l.id,l.created_at,l.won_at,l.lost_at,l.opportunity_value,l.opportunity_stage,l.next_action_due_at,
    case when exists(select 1 from public.associate_referral_cases r where r.lead_id=l.id and r.review_status='verified')
      then 'referral' else coalesce(nullif(l.source,''),'unknown') end as source
  from public.leads l
  where p_owner is null or exists(select 1 from public.consultant_workspaces w where w.lead_id=l.id and w.assignee_id=p_owner)
), leads as (
  select l.*,l.created_at>=b.since and l.created_at<b.until as is_new,
    l.opportunity_stage='won' and l.won_at>=b.since and l.won_at<b.until as is_won,
    l.opportunity_stage='lost' and l.lost_at>=b.since and l.lost_at<b.until as is_lost
  from partitioned l cross join bounds b where p_source is null or l.source=p_source
), clients as (
  select a.status,a.client_since from public.client_accounts a
  where (p_owner is null and p_source is null) or exists(select 1 from leads l where a.source_lead_id=l.id)
), messages as (
  select 'consultant'::text sender,d.step::int,c.title campaign,c.id campaign_id,d.status,d.provider_email_id,d.id,
    d.status='sent' as accepted,d.sent_at>=b.since and d.sent_at<b.until as sent_in_period,
    d.due_at>=b.since and d.due_at<b.until as due_in_period
  from public.consultant_campaign_deliveries d join public.consultant_campaigns c on c.id=d.campaign_id cross join bounds b
  where (p_owner is null or c.owner_id=p_owner) and (p_source is null or p_source='referral')
    and (d.due_at>=b.since and d.due_at<b.until or d.sent_at>=b.since and d.sent_at<b.until)
  union all
  select 'binahub',0,c.name,c.id,d.status,d.provider_email_id,d.id,d.status='sent',
    d.updated_at>=b.since and d.updated_at<b.until,d.created_at>=b.since and d.created_at<b.until
  from public.outbound_email_deliveries d join public.acquisition_campaigns c on c.id=d.campaign_id cross join bounds b
  where p_owner is null and (p_source is null or p_source='outbound')
    and d.kind='initial' and (d.created_at>=b.since and d.created_at<b.until or d.updated_at>=b.since and d.updated_at<b.until)
), email_counts as (
  select sender,step,campaign,campaign_id,
    count(*) filter(where accepted and sent_in_period) sent,
    count(*) filter(where accepted and sent_in_period and coalesce(e.delivered,false)) delivered,
    count(*) filter(where accepted and sent_in_period and coalesce(e.clicked,false)) clicked,
    count(*) filter(where accepted and sent_in_period and coalesce(e.bounced,false)) bounced,
    count(*) filter(where accepted and sent_in_period and coalesce(e.complained,false)) complained,
    count(*) filter(where due_in_period and status in ('blocked','failed','uncertain') or accepted and sent_in_period and coalesce(e.failed,false)) failed,
    count(*) filter(where due_in_period and status in ('queued','processing')) pending
  from messages m left join lateral (
    select bool_or(event_type='email.delivered') delivered,bool_or(event_type='email.clicked') clicked,
      bool_or(event_type='email.bounced') bounced,bool_or(event_type='email.complained') complained,
      bool_or(event_type in ('email.suppressed','email.failed')) failed
    from public.email_delivery_events where email_id=m.provider_email_id and provider='resend'
  ) e on m.provider_email_id is not null group by sender,step,campaign,campaign_id
), referrals as (
  select r.id,r.review_status,r.lead_id,r.created_at from public.associate_referral_cases r
  where (p_source is null or p_source='referral') and (p_owner is null or exists(
    select 1 from public.consultant_members m where m.user_id=p_owner and m.ams_associate_id=r.associate_id))
), paid_touches as (
  select l.id,t.platform,t.campaign,l.is_won from leads l
  cross join lateral (
    select case lower(e.attribution->>'utmSource')
      when 'google' then 'google' when 'facebook' then 'meta' when 'instagram' then 'meta'
      when 'meta' then 'meta' when 'linkedin' then 'linkedin' when 'tiktok' then 'tiktok' else 'other' end platform,
      lower(coalesce(nullif(left(e.attribution->>'utmCampaign',120),''),'(tanpa kampanye)')) campaign,e.channel
    from public.inbound_lead_journeys j join public.inbound_journey_events e on j.journey_id=e.journey_id
    where j.lead_id=l.id and e.channel<>'direct' and e.created_at between j.linked_at-interval '30 days' and j.linked_at
    order by e.created_at desc,e.id desc limit 1
  ) t where p_owner is null and l.is_new and t.channel in ('paid_search','paid_social')
), ad_totals as (
  select platform,campaign,sum(impressions) impressions,sum(clicks) clicks,sum(spend_idr) spend
  from public.sales_ads_daily cross join bounds
  where p_owner is null and p_source is null and day between p_from and p_to group by platform,campaign
), attributed as (
  select platform,campaign,count(*) leads,count(*) filter(where is_won) won from paid_touches group by platform,campaign
)
select jsonb_build_object(
  'sales', (select jsonb_build_object('leads',count(*) filter(where is_new),
    'won',count(*) filter(where is_won),'lost',count(*) filter(where is_lost),
    'dealValue',sum(opportunity_value) filter(where is_won),'pricedDeals',count(opportunity_value) filter(where is_won),
    'open',count(*) filter(where opportunity_stage not in ('won','lost')),
    'overdue',count(*) filter(where opportunity_stage not in ('won','lost') and next_action_due_at<now())) from leads),
  'bySource',coalesce((select jsonb_agg(to_jsonb(x) order by leads desc,source) from (
    select source,count(*) filter(where is_new) leads,count(*) filter(where is_won) won,
      count(*) filter(where is_lost) lost,sum(opportunity_value) filter(where is_won) value
    from leads where is_new or is_won or is_lost group by source
  ) x),'[]'),
  'pipeline',coalesce((select jsonb_object_agg(opportunity_stage,n) from (
    select opportunity_stage,count(*) n from leads where opportunity_stage is not null group by opportunity_stage
  ) x),'{}'),
  'trend',coalesce((select jsonb_agg(to_jsonb(x) order by day) from (
    select day,sum(leads) leads,sum(won) won from (
      select (created_at at time zone 'Asia/Jakarta')::date as day,count(*) leads,0 won
        from leads where is_new group by 1
      union all
      select (won_at at time zone 'Asia/Jakarta')::date,0,count(*) from leads where is_won group by 1
    ) d group by day
  ) x),'[]'),
  'clients', (select jsonb_build_object('new',count(*) filter(where client_since>=b.since and client_since<b.until),
    'active',count(*) filter(where status='active'),'onboarding',count(*) filter(where status='onboarding'),
    'atRisk',count(*) filter(where status='at_risk'),'inactive',count(*) filter(where status='inactive'),
    'churned',count(*) filter(where status='churned')) from clients cross join bounds b),
  'email',coalesce((select jsonb_agg(to_jsonb(e) order by campaign,step,sender) from email_counts e),'[]'),
  'referrals',(select jsonb_build_object(
    'new',count(*) filter(where r.created_at>=b.since and r.created_at<b.until),
    'verified',count(*) filter(where r.review_status='verified' and r.created_at>=b.since and r.created_at<b.until),
    'review',count(*) filter(where r.review_status='pending'),
    'assigned',count(*) filter(where w.assignee_id is not null and r.created_at>=b.since and r.created_at<b.until),
    'won',count(distinct l.id) filter(where l.is_won))
    from referrals r left join public.consultant_workspaces w on w.lead_id=r.lead_id
    left join leads l on l.id=r.lead_id cross join bounds b),
  'referralChannels',coalesce((select jsonb_agg(to_jsonb(x) order by total desc,channel) from (
    select e.source channel,count(*) total,count(distinct e.case_id) cases
    from referrals r join public.associate_referral_entries e on e.case_id=r.id cross join bounds b
    where e.created_at>=b.since and e.created_at<b.until group by e.source
  ) x),'[]'),
  'ads',coalesce((select jsonb_agg(to_jsonb(x) order by platform,campaign) from (
    select coalesce(d.platform,a.platform) platform,coalesce(d.campaign,a.campaign) campaign,
      d.spend,d.impressions,d.clicks,coalesce(a.leads,0) leads,coalesce(a.won,0) won
    from ad_totals d full join attributed a using(platform,campaign)
  ) x),'[]')
);
$$;

revoke all on function public.sales_analytics(uuid,date,date,text) from public,anon,authenticated;
grant execute on function public.sales_analytics(uuid,date,date,text) to service_role;
commit;
