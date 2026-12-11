begin;

create or replace function public.referral_record_entry(
  p_visit uuid, p_lead uuid, p_source text, p_reference text, p_email text, p_company text,
  p_share boolean, p_individual uuid
) returns void language plpgsql security definer set search_path=pg_catalog,public as $$
declare
  visit public.associate_referral_visits;
  code public.associate_referral_codes;
  ref public.associate_referral_cases;
  lead public.leads;
  needed_review text;
  email_key_value text;
begin
  if nullif(btrim(p_email),'') is null or p_reference is null then return; end if;
  email_key_value:=public.referral_email_key(p_email);
  if p_visit is not null then
    select v.* into visit from public.associate_referral_visits v
      join public.associate_referral_codes c on c.associate_id=v.associate_id and c.enabled and c.code=v.code
      where v.id=p_visit and v.expires_at>now() for share of c;
    if found then
      select * into code from public.associate_referral_codes where associate_id=visit.associate_id;
    end if;
  end if;
  if code.associate_id is null and p_source <> 'booking'
     and not exists(select 1 from public.associate_referral_cases c where c.email_key=email_key_value) then return;
  end if;

  perform pg_advisory_xact_lock(hashtextextended(email_key_value,9855));
  if exists(select 1 from public.associate_referral_entries where source=p_source and source_ref=p_reference) then return; end if;
  if p_lead is not null then
    select * into lead from public.leads where id=p_lead;
  else
    select * into lead from public.leads where email=lower(btrim(p_email)) limit 1;
  end if;
  select * into ref from public.associate_referral_cases c where c.email_key=email_key_value for update;

  if ref.id is null or (ref.associate_id is null and code.associate_id is not null and ref.review_status='pending') then
    needed_review:=case
      when code.associate_id is null then 'booking_without_code'
      when code.email_key=email_key_value then 'self_referral'
      when lead.created_at<visit.created_at and (ref.id is null or ref.lead_id is distinct from lead.id) then 'existing_contact'
      when nullif(btrim(p_company),'') is not null and exists(
        select 1 from public.leads l where lower(btrim(l.company))=lower(btrim(p_company))
          and l.id is distinct from lead.id and l.opportunity_stage in ('consultation','proposal','negotiation','won')
      ) then 'existing_organization'
    end;
    if ref.id is null then
      insert into public.associate_referral_cases(email_key,associate_id,lead_id,review_status,review_reason)
        values(email_key_value,code.associate_id,lead.id,case when needed_review is null then 'verified' else 'pending' end,needed_review)
        returning * into ref;
    else
      update public.associate_referral_cases as c set associate_id=code.associate_id,lead_id=coalesce(c.lead_id,lead.id),
        review_status=case when needed_review is null then 'verified' else 'pending' end,review_reason=needed_review,updated_at=now()
        where id=ref.id returning * into ref;
    end if;
  else
    update public.associate_referral_cases as c set lead_id=coalesce(c.lead_id,lead.id),
      review_reason=case when code.associate_id is not null and code.associate_id<>ref.associate_id
        and review_status<>'rejected' then 'conflict' else review_reason end,updated_at=now()
      where id=ref.id returning * into ref;
  end if;

  insert into public.associate_referral_entries(case_id,source,source_ref,visit_id,claimed_associate_id,
    can_share_contact,individual_attempt_id)
  values(ref.id,p_source,p_reference,visit.id,code.associate_id,
    coalesce(p_share and code.email_key<>email_key_value,false),p_individual)
  on conflict(source,source_ref) do nothing;
end;
$$;

-- Promote only cases held by the old manual-entry rule. The existing routing
-- trigger checks consultant eligibility, privacy access and prior assignments.
update public.associate_referral_cases as r
set review_status='verified', review_reason=null, updated_at=now()
where r.review_status='pending' and r.review_reason='manual'
  and exists (
    select 1
    from public.associate_referral_entries e
    join public.associate_referral_visits v on v.id=e.visit_id
    join public.associate_referral_codes c on c.associate_id=v.associate_id and c.enabled and c.code=v.code
    where e.case_id=r.id and e.claimed_associate_id=r.associate_id
      and c.associate_id=r.associate_id and c.email_key<>r.email_key and v.method='manual'
  );

create or replace function public.referral_dashboard(
  p_associate uuid,p_admin boolean,p_status text,p_source text,p_owner uuid,p_offset int,p_limit int
) returns jsonb language sql stable security definer set search_path=pg_catalog,public as $$
with cases as (
  select c.*, l.name, l.company, l.email, l.opportunity_stage, l.next_action,
    case
      when c.review_status='rejected' or l.opportunity_stage='lost' then 'closed'
      when c.review_status='pending' then 'incoming'
      when l.opportunity_stage='won' and (l.lifecycle_stage='retained'
        or exists(select 1 from public.consultant_workspaces w where w.lead_id=c.lead_id and w.handoff is not null)) then 'completed'
      when l.opportunity_stage='won' then 'won'
      when l.opportunity_stage in ('consultation','proposal','negotiation') then 'in_progress'
      else 'verified'
    end as stage,
    exists(select 1 from public.associate_referral_follow_ups f where f.case_id=c.id
      and f.associate_id=c.associate_id and f.help_requested and f.resolved_at is null) as help_requested
  from public.associate_referral_cases c left join public.leads l on l.id=c.lead_id
  where (p_admin is true or c.associate_id=p_associate)
    and (p_owner is null or not p_admin or c.associate_id=p_owner)
    and (p_source is null or exists(select 1 from public.associate_referral_entries e where e.case_id=c.id and e.source=p_source))
), filtered as (
  select c.* from cases c
  where (p_status is null or p_status=c.stage or p_status='success' and c.stage in ('won','completed')
     or p_status='review' and (c.review_status='pending' or c.review_reason is not null or c.help_requested))
), page as (
  select c.* from filtered c order by c.updated_at desc,c.id
  offset greatest(coalesce(p_offset,0),0) limit greatest(1,least(coalesce(p_limit,20),50))
)
select jsonb_build_object(
  'totals',(select jsonb_build_object(
    'visits',(select count(*) from public.associate_referral_visits v
      where p_admin is true and (p_owner is null or v.associate_id=p_owner) or v.associate_id=p_associate),
    'incoming',count(*) filter(where stage='incoming'),
    'verified',count(*) filter(where stage='verified'),
    'inProgress',count(*) filter(where stage='in_progress'),
    'successful',count(*) filter(where stage in ('won','completed')),
    'review',count(*) filter(where review_status='pending' or review_reason is not null or help_requested)
  ) from cases),
  'total',(select count(*) from filtered),
  'records',coalesce((select jsonb_agg(jsonb_build_object(
    'id',c.id,'stage',c.stage,'reviewStatus',c.review_status,'needsHelp',c.help_requested,
    'createdAt',c.created_at,'updatedAt',c.updated_at,
    'company',case when p_admin or c.review_status='verified' and consent.allowed then nullif(c.company,'') end,
    'canShareContact',c.review_status='verified' and consent.allowed,
    'associateCode',case when p_admin then (select code from public.associate_referral_codes a where a.associate_id=c.associate_id) end,
    'contact',case when (p_admin or c.review_status='verified' and consent.allowed)
      and coalesce(c.email,guests.email) is not null then
      jsonb_build_object('name',coalesce(c.name,guests.name),'email',coalesce(c.email,guests.email)) end,
    'nextAction',case when p_admin then c.next_action end,
    'leadId',case when p_admin then c.lead_id end,
    'opportunityStage',case when p_admin then c.opportunity_stage end,
    'associateId',case when p_admin then c.associate_id end,
    'reviewReason',case when p_admin then c.review_reason end,
    'sources',coalesce(hist.entries,'[]'::jsonb),
    'followUps',coalesce(notes.entries,'[]'::jsonb),
    'reviews',case when p_admin then coalesce(audit.entries,'[]'::jsonb) end
   ) order by c.updated_at desc,c.id)
  from page c
  left join lateral (
    select exists(select 1 from public.associate_referral_entries e
      left join public.pe_participant_attempts a on a.id=e.individual_attempt_id
      where e.case_id=c.id and e.claimed_associate_id=c.associate_id and e.can_share_contact
        and (e.individual_attempt_id is null or a.retention_until>now())) allowed
  ) consent on true
  left join lateral (
    select g.name,g.email from public.associate_referral_entries e
      join public.pe_guest_contacts g on g.attempt_id=e.individual_attempt_id
      join public.pe_participant_attempts a on a.id=g.attempt_id and a.status='submitted' and a.retention_until>now()
      where e.case_id=c.id and e.can_share_contact and (p_admin or e.claimed_associate_id=c.associate_id)
      order by e.created_at desc limit 1
  ) guests on c.lead_id is null
  left join lateral (
    select jsonb_agg(jsonb_build_object('channel',e.source,'at',e.created_at,
      'claimedAssociateId',case when p_admin then e.claimed_associate_id end,
      'reference',case when p_admin then e.source_ref end) order by e.created_at,e.source,e.source_ref) entries
    from (select * from public.associate_referral_entries where case_id=c.id order by created_at,source,source_ref limit 30) e
  ) hist on true
  left join lateral (
    select jsonb_agg(jsonb_build_object('note',f.note,'revisitOn',f.revisit_on,'requestedHelp',f.help_requested,
      'resolvedAt',f.resolved_at,'at',f.created_at) order by f.created_at desc) entries
    from (select * from public.associate_referral_follow_ups
      where case_id=c.id and associate_id=c.associate_id and (not p_admin or help_requested)
      order by created_at desc limit 5) f
  ) notes on true
  left join lateral (
    select jsonb_agg(jsonb_build_object('status',v.status,'reason',v.reason,'at',v.created_at,
      'previousAssociateId',v.previous_associate_id,'associateId',v.associate_id) order by v.created_at desc) entries
    from (select * from public.associate_referral_reviews where case_id=c.id and p_admin
      order by created_at desc limit 10) v
  ) audit on true
  ),'[]'::jsonb),
  'associates',case when p_admin then coalesce((select jsonb_agg(jsonb_build_object(
    'id',a.associate_id,'code',a.code,'enabled',a.enabled,
    'visits',(select count(*) from public.associate_referral_visits v where v.associate_id=a.associate_id),
    'referrals',(select count(*) from public.associate_referral_cases r where r.associate_id=a.associate_id),
    'meetings',(select count(*) from public.associate_referral_cases r join public.leads l on l.id=r.lead_id
      where r.associate_id=a.associate_id and r.review_status='verified' and l.opportunity_stage in ('consultation','proposal','negotiation','won')),
    'proposals',(select count(*) from public.associate_referral_cases r join public.leads l on l.id=r.lead_id
      where r.associate_id=a.associate_id and r.review_status='verified' and l.opportunity_stage in ('proposal','negotiation','won')),
    'won',(select count(*) from public.associate_referral_cases r join public.leads l on l.id=r.lead_id
      where r.associate_id=a.associate_id and r.review_status='verified' and l.opportunity_stage='won')
  ) order by a.created_at desc) from public.associate_referral_codes a),'[]'::jsonb) end
);
$$;

commit;
