-- Route verified, consented referrals into the existing consultant workspace.
begin;
alter table public.leads add column if not exists referral_routed boolean not null default false;
create or replace function public.route_consultant_referral(p_case uuid) returns void
language plpgsql security definer set search_path=pg_catalog,public as $$
declare referral public.associate_referral_cases; member public.consultant_members;
  lead public.leads; guest public.pe_guest_contacts; workspace public.consultant_workspaces;
begin
  select * into referral from public.associate_referral_cases where id=p_case;
  if referral.review_status is distinct from 'verified' or referral.review_reason is not null then return; end if;
  select m.* into member from public.consultant_members m
    join public.profiles p on p.id=m.user_id
    join auth.users u on u.id=m.user_id and lower(btrim(u.email))=m.email
    join public.associate_referral_codes c on c.associate_id=m.ams_associate_id
    where m.ams_associate_id=referral.associate_id and c.enabled and c.email_key<>referral.email_key
      and m.active and m.ams_status='active' and m.ams_associate_status='active'
      and m.agreement_accepted_at is not null and u.email_confirmed_at is not null
      and p.role in ('admin','consultant','facilitator');
  if member.user_id is null or not exists(
    select 1 from public.associate_referral_entries e
    left join public.pe_participant_attempts a on a.id=e.individual_attempt_id
    where e.case_id=referral.id and e.claimed_associate_id=referral.associate_id and e.can_share_contact
      and (e.individual_attempt_id is null or a.retention_until>now())
  ) then return; end if;

  if referral.lead_id is null then
    -- A contact share authorizes routing the contact. Individual answers and PDFs stay gated separately.
    select g.* into guest from public.associate_referral_entries e
      join public.pe_guest_contacts g on g.attempt_id=e.individual_attempt_id
      join public.pe_participant_attempts a on a.id=g.attempt_id and a.retention_until>now()
      where e.case_id=referral.id and e.claimed_associate_id=referral.associate_id and e.can_share_contact
      order by e.created_at desc limit 1;
    if guest.email is null then return; end if;
    insert into public.leads(name,email,source)
      values(coalesce(nullif(btrim(guest.name),''),'Kontak referral'),lower(btrim(guest.email)),'individual_assessment')
      on conflict(email) do nothing;
    select * into lead from public.leads where email=lower(btrim(guest.email)) for update;
    if lead.created_at<referral.created_at then return; end if;
  else
    select * into lead from public.leads where id=referral.lead_id for update;
  end if;
  if lead.id is null or lead.opportunity_stage in ('won','lost')
    or (lead.opportunity_owner is not null and lower(btrim(lead.opportunity_owner))<>member.email) then return; end if;
  insert into public.consultant_workspaces(lead_id) values(lead.id) on conflict do nothing;
  select * into workspace from public.consultant_workspaces where lead_id=lead.id for update;
  -- A previous assignment, administrative removal, or handoff takes precedence.
  if workspace.assignee_id is not null or workspace.assignment_revision>0 or workspace.handoff is not null then return; end if;

  update public.consultant_workspaces set assignee_id=member.user_id,assignment_revision=assignment_revision+1,
    version=version+1,updated_at=now() where lead_id=lead.id;
  update public.leads set opportunity_owner=member.email,outreach_paused=true,referral_routed=true,
    outreach_pause_reason='Ditangani konsultan melalui referral',outreach_paused_at=now(),pipeline_updated_at=now()
    where id=lead.id;
  update public.associate_referral_cases set lead_id=lead.id where id=referral.id and lead_id is null;
  insert into public.opportunity_activities(lead_id,event_type,actor,note) values(lead.id,'owner_assigned','referral-system','Penanggung jawab ditetapkan otomatis melalui referral.');
end;
$$;

create or replace function public.route_consultant_referral_trigger() returns trigger
language plpgsql security definer set search_path=pg_catalog,public as $$
begin
  if TG_TABLE_NAME='associate_referral_entries' then
    perform public.route_consultant_referral(new.case_id);
  elsif old.review_status is distinct from new.review_status or old.associate_id is distinct from new.associate_id
    or old.review_reason is distinct from new.review_reason then
    perform public.route_consultant_referral(new.id);
  end if;
  return new;
end;
$$;

drop trigger if exists consultant_referral_route_on_entry on public.associate_referral_entries;
create trigger consultant_referral_route_on_entry after insert on public.associate_referral_entries
for each row execute function public.route_consultant_referral_trigger();

drop trigger if exists consultant_referral_route_on_review on public.associate_referral_cases;
create trigger consultant_referral_route_on_review after update of review_status,associate_id,review_reason on public.associate_referral_cases
for each row execute function public.route_consultant_referral_trigger();

create or replace function public.consultant_referral_links(p_actor uuid,p_cases uuid[]) returns jsonb
language sql stable security definer set search_path=pg_catalog,public as $$
  select coalesce(jsonb_object_agg(r.id,r.lead_id),'{}') from public.associate_referral_cases r
  join public.consultant_workspaces w on w.lead_id=r.lead_id and w.assignee_id=p_actor
  join public.consultant_members m on m.user_id=p_actor and m.ams_associate_id=r.associate_id
  where r.id=any(p_cases) and r.review_status='verified';
$$;
create or replace function public.consultant_referral_history(p_actor uuid,p_lead uuid) returns jsonb
language sql stable security definer set search_path=pg_catalog,public as $$
  select coalesce(jsonb_agg(jsonb_build_object('channel',q.source,'at',q.created_at) order by q.created_at desc),'[]')
  from (
    select e.source,e.created_at from public.associate_referral_cases r
    join public.associate_referral_entries e on e.case_id=r.id
    where r.lead_id=p_lead and (exists(select 1 from public.profiles p where p.id=p_actor and p.role='admin')
      or exists(select 1 from public.consultant_workspaces w where w.lead_id=p_lead and w.assignee_id=p_actor
        and (e.individual_attempt_id is null or e.can_share_contact and exists(
          select 1 from public.consultant_members m join public.pe_participant_attempts a on a.id=e.individual_attempt_id
          where m.user_id=p_actor and m.ams_associate_id=e.claimed_associate_id and a.retention_until>now()
        ))))
    order by e.created_at desc,e.source limit 25
  ) q;
$$;
revoke all on function public.consultant_referral_links(uuid,uuid[]),public.consultant_referral_history(uuid,uuid)
  from public,anon,authenticated;
grant execute on function public.consultant_referral_links(uuid,uuid[]),public.consultant_referral_history(uuid,uuid) to service_role;

revoke all on function public.route_consultant_referral(uuid),public.route_consultant_referral_trigger()
  from public,anon,authenticated,service_role;

-- Keep automatically routed referrals in the owner and admin views only.
create or replace function public.consultant_portal_read(
  p_actor uuid,p_page integer default 0,p_search text default '',p_owner text default 'all',p_view text default 'all')
returns jsonb language plpgsql stable security definer set search_path=pg_catalog,public as $$
declare result jsonb; admin_actor boolean;
begin
  admin_actor:=public.consultant_actor(p_actor);
  if p_page is null or p_page not between 0 and 10000 or p_search is null or length(p_search)>150
    or p_owner is null or (p_owner not in ('all','mine','unassigned') and p_owner !~ '^[a-f0-9-]{36}$')
    or p_view is null or p_view not in ('all','active','won','lost','handoff') then raise exception 'CONSULTANT_INVALID'; end if;
  with filtered as materialized (
    select l.id from public.leads l left join public.consultant_workspaces w on w.lead_id=l.id
    where (admin_actor or not l.referral_routed or w.assignee_id=p_actor)
      and (p_owner='all' or p_owner='mine' and w.assignee_id=p_actor
      or p_owner='unassigned' and w.assignee_id is null or w.assignee_id::text=p_owner)
      and (p_search='' or strpos(lower(concat_ws(' ',l.name,l.company,l.email,l.opportunity_owner)),lower(p_search))>0)
      and (p_view='all' or p_view='active' and coalesce(l.opportunity_stage,'identified') not in ('won','lost')
        or p_view in ('won','lost') and l.opportunity_stage=p_view or p_view='handoff' and w.handoff is not null)
  ), page_rows as (
    select l.id from public.leads l join filtered f on f.id=l.id
    order by l.next_action_due_at asc nulls last,l.created_at desc,l.id limit 20 offset p_page*20
  ) select jsonb_build_object('page',p_page,'pageSize',20,'total',(select count(*) from filtered),
    'actorId',p_actor,'isAdmin',admin_actor,
    'records',coalesce((select jsonb_agg(public.consultant_lead_record(id,p_actor)) from page_rows),'[]'::jsonb),
    'members',coalesce((select jsonb_agg(jsonb_build_object('id',m.user_id,'name',m.display_name,'active',m.active and p.role in ('admin','consultant','facilitator')) order by m.display_name)
      from public.consultant_members m join public.profiles p on p.id=m.user_id),'[]'::jsonb),
    'summary',jsonb_build_object(
      'opportunities',(select count(*) from filtered),
      'active',(select count(*) from public.leads l join filtered f on f.id=l.id where coalesce(l.opportunity_stage,'identified') not in ('won','lost')),
      'overdue',(select count(*) from public.consultant_tasks t join filtered f on f.id=t.lead_id where t.status='open' and t.due_at<now()),
      'proposals',(select count(*) from public.consultant_proposals r join filtered f on f.id=r.lead_id where r.status='draft'),
      'handoffs',(select count(*) from public.consultant_workspaces w join filtered f on f.id=w.lead_id where w.handoff is not null)),
    'tasks',coalesce((select jsonb_agg(v order by v->>'due_at') from (
      select to_jsonb(t)||jsonb_build_object('company',coalesce(l.company,l.name),'assigneeId',w.assignee_id,
        'assigneeName',coalesce(m.display_name,p.full_name,'Belum ditugaskan')) v
      from public.consultant_tasks t join filtered f on f.id=t.lead_id join public.leads l on l.id=t.lead_id
      join public.consultant_workspaces w on w.lead_id=t.lead_id left join public.consultant_members m on m.user_id=w.assignee_id
      left join public.profiles p on p.id=w.assignee_id where t.status='open' order by t.due_at limit 100) q),'[]'::jsonb),
    'bookings',coalesce((select jsonb_agg(v order by v->>'startTime') from (
      select jsonb_build_object('id',b.id,'leadId',b.lead_id,'title',b.title,'name',b.attendee_name,
        'startTime',b.start_time,'endTime',b.end_time,'status',b.status,'meetingUrl',b.meeting_url,
        'assigneeId',w.assignee_id,'assigneeName',coalesce(m.display_name,p.full_name,'Belum ditugaskan')) v
      from public.calendar_bookings b join filtered f on f.id=b.lead_id
      left join public.consultant_workspaces w on w.lead_id=b.lead_id left join public.consultant_members m on m.user_id=w.assignee_id
      left join public.profiles p on p.id=w.assignee_id where b.status in ('confirmed','rescheduled','requested') and b.end_time>=now()
      order by b.start_time limit 100) q),'[]'::jsonb)) into result;
  return result;
end; $$;

create or replace function public.consultant_portal_detail(p_actor uuid,p_lead uuid,p_history_page integer default 0)
returns jsonb language plpgsql stable security definer set search_path=pg_catalog,public as $$
declare result jsonb;
begin
  perform public.consultant_actor(p_actor);
  if p_history_page is null or p_history_page not between 0 and 10000 then raise exception 'CONSULTANT_INVALID'; end if;
  if not exists(select 1 from public.leads l left join public.consultant_workspaces w on w.lead_id=l.id
    where l.id=p_lead and (not l.referral_routed or w.assignee_id=p_actor or public.consultant_actor(p_actor)))
    then raise exception 'CONSULTANT_NOT_FOUND'; end if;
  select jsonb_build_object('record',public.consultant_lead_record(p_lead,p_actor),
    'workspace',(select to_jsonb(w) from public.consultant_workspaces w where lead_id=p_lead),
    'tasks',coalesce((select jsonb_agg(to_jsonb(t) order by t.due_at) from public.consultant_tasks t where t.lead_id=p_lead),'[]'::jsonb),
    'proposals',coalesce((select jsonb_agg(to_jsonb(r) order by r.revision desc) from public.consultant_proposals r where r.lead_id=p_lead),'[]'::jsonb),
    'messages',coalesce((select jsonb_agg(to_jsonb(e)-'lease_token'-'lease_until' order by e.created_at desc) from public.consultant_messages e where e.lead_id=p_lead),'[]'::jsonb),
    'activities',coalesce((select jsonb_agg(to_jsonb(a)-'metadata' order by a.created_at desc) from (
      select * from public.opportunity_activities where lead_id=p_lead order by created_at desc,id desc limit 30 offset p_history_page*30) a),'[]'::jsonb),
    'activityTotal',(select count(*) from public.opportunity_activities where lead_id=p_lead),
    'sources',coalesce((select jsonb_agg(jsonb_build_object('id',s.id,'submittedAt',s.submitted_at,'company',s.contact->>'company') order by s.submitted_at desc)
      from public.spin_submissions s join public.leads l on lower(s.contact->>'email')=lower(l.email)
      where l.id=p_lead and s.submitted_at is not null),'[]'::jsonb),
    'bookings',coalesce((select jsonb_agg(jsonb_build_object('id',b.id,'title',b.title,'startTime',b.start_time,
      'endTime',b.end_time,'status',b.status,'meetingUrl',b.meeting_url) order by b.start_time desc)
      from public.calendar_bookings b where b.lead_id=p_lead),'[]'::jsonb)) into result;
  return result;
end; $$;

create or replace function public.consultant_agenda(p_actor uuid,p_page integer default 0,p_owner text default 'all',p_kind text default 'tasks')
returns jsonb language plpgsql stable security definer set search_path=pg_catalog,public as $$
declare result jsonb;
begin
  perform public.consultant_actor(p_actor);
  if p_page not between 0 and 10000 or p_kind not in ('tasks','bookings') then raise exception 'CONSULTANT_INVALID'; end if;
  with items as (
    select t.id,t.lead_id,t.due_at as sort_at,to_jsonb(t)||jsonb_build_object('company',l.company,
      'assigneeName',m.display_name,'assigneeId',w.assignee_id) as value
    from public.consultant_tasks t join public.leads l on l.id=t.lead_id
      left join public.consultant_workspaces w on w.lead_id=t.lead_id left join public.consultant_members m on m.user_id=w.assignee_id
    where (not l.referral_routed or w.assignee_id=p_actor or public.consultant_actor(p_actor)) and p_kind='tasks' and t.status='open'
    union all
    select b.id,b.lead_id,b.start_time,jsonb_build_object('id',b.id,'lead_id',b.lead_id,'title',b.title,
      'start_time',b.start_time,'end_time',b.end_time,'status',b.status,'meeting_url',b.meeting_url,
      'company',l.company,'assigneeName',m.display_name,'assigneeId',w.assignee_id)
    from public.calendar_bookings b join public.leads l on l.id=b.lead_id
      left join public.consultant_workspaces w on w.lead_id=b.lead_id left join public.consultant_members m on m.user_id=w.assignee_id
    where (not l.referral_routed or w.assignee_id=p_actor or public.consultant_actor(p_actor)) and p_kind='bookings' and b.end_time>=now() and b.status in ('confirmed','rescheduled','requested')
  ), filtered as materialized (
    select * from items where p_owner='all' or p_owner='mine' and value->>'assigneeId'=p_actor::text
      or p_owner='unassigned' and value->>'assigneeId' is null or value->>'assigneeId'=p_owner
  ) select jsonb_build_object('total',(select count(*) from filtered),'page',p_page,'pageSize',20,
    'records',coalesce((select jsonb_agg(value order by sort_at,id) from (select * from filtered order by sort_at,id limit 20 offset p_page*20) q),'[]'::jsonb)) into result;
  return result;
end; $$;

commit;
