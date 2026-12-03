begin;

create table if not exists public.consultant_discount_requests (
  proposal_id uuid primary key references public.consultant_proposals(id) on delete cascade,
  requested_by uuid not null,
  requested_at timestamptz not null default now(),
  reason text not null check (length(btrim(reason)) between 1 and 2000),
  status text not null default 'pending' check (status in ('pending','approved','rejected')),
  decided_by uuid,
  decided_at timestamptz,
  decision_note text check (length(decision_note) <= 2000),
  check ((status='pending') = (decided_by is null and decided_at is null)),
  check (status<>'rejected' or nullif(btrim(decision_note),'') is not null)
);
create index if not exists consultant_discount_requests_queue_idx
  on public.consultant_discount_requests(status,requested_at desc,proposal_id);
alter table public.consultant_discount_requests enable row level security;
revoke all on public.consultant_discount_requests from public,anon,authenticated;
grant select on public.consultant_discount_requests to service_role;

create or replace function public.consultant_discount_requires_review(p_snapshot jsonb)
returns boolean language sql immutable set search_path=pg_catalog,public as $$
  select exists (
    select 1 from jsonb_array_elements(coalesce(p_snapshot->'programs','[]'::jsonb)) line
    where (line->>'baseTotalIdr')::numeric * 4 > (line->>'total')::numeric * 5
  );
$$;

create or replace function public.consultant_discount_approver(p_actor uuid)
returns boolean language sql stable security definer set search_path=pg_catalog,public as $$
  select exists(
    select 1 from public.approval_delegations d join public.profiles p on p.id=d.primary_approver_user_id
    where d.approval_key='discount_exception' and d.active and p.id=p_actor and p.role='admin'
      and (d.valid_from is null or d.valid_from<=now())
      and (d.valid_until is null or d.valid_until>now())
  );
$$;

create or replace function public.consultant_request_discount(
  p_actor uuid,p_lead uuid,p_proposal uuid,p_version integer,p_reason text
) returns jsonb language plpgsql security definer set search_path=pg_catalog,public as $$
declare w public.consultant_workspaces; proposal public.consultant_proposals;
  request public.consultant_discount_requests;
begin
  w:=public.consultant_lock_work(p_actor,p_lead,p_version);
  select * into proposal from public.consultant_proposals where id=p_proposal and lead_id=p_lead;
  if not found then raise exception 'CONSULTANT_NOT_FOUND'; end if;
  if w.handoff is not null or exists(select 1 from public.leads where id=p_lead and opportunity_stage in ('won','lost'))
    then raise exception 'CONSULTANT_CLOSED'; end if;
  if proposal.status<>'draft' or proposal.checklist_revision<>w.checklist_revision
    then raise exception 'CONSULTANT_STALE_PROPOSAL'; end if;
  if not public.consultant_discount_requires_review(proposal.snapshot)
    then raise exception 'CONSULTANT_DISCOUNT_REVIEW_UNNECESSARY'; end if;
  if p_reason is null or length(btrim(p_reason)) not between 1 and 2000
    then raise exception 'CONSULTANT_INVALID'; end if;

  insert into public.consultant_discount_requests(proposal_id,requested_by,reason)
    values(p_proposal,p_actor,btrim(p_reason)) on conflict (proposal_id) do nothing returning * into request;
  if found then
    perform public.consultant_event(p_actor,p_lead,'consultant_discount_requested','Pengecualian diskon diajukan ke CEO.');
  else
    select * into request from public.consultant_discount_requests where proposal_id=p_proposal;
    if request.requested_by<>p_actor or request.reason<>btrim(p_reason)
      then raise exception 'CONSULTANT_DISCOUNT_ALREADY_REQUESTED'; end if;
  end if;
  return to_jsonb(request);
end; $$;

create or replace function public.consultant_decide_discount(
  p_actor uuid,p_proposal uuid,p_decision text,p_note text
) returns jsonb language plpgsql security definer set search_path=pg_catalog,public as $$
declare proposal public.consultant_proposals; request public.consultant_discount_requests;
  w public.consultant_workspaces;
begin
  perform 1 from public.approval_delegations where approval_key='discount_exception' for share;
  if not public.consultant_discount_approver(p_actor)
    then raise exception 'CONSULTANT_DISCOUNT_APPROVER_FORBIDDEN'; end if;
  if p_decision is null or p_decision not in ('approved','rejected') or length(coalesce(p_note,''))>2000
    or (p_decision='rejected' and nullif(btrim(p_note),'') is null)
    then raise exception 'CONSULTANT_INVALID'; end if;
  select * into proposal from public.consultant_proposals where id=p_proposal;
  if not found then raise exception 'CONSULTANT_NOT_FOUND'; end if;
  perform 1 from public.leads where id=proposal.lead_id for update;
  select * into w from public.consultant_workspaces where lead_id=proposal.lead_id for update;
  select * into request from public.consultant_discount_requests where proposal_id=p_proposal for update;
  if not found then raise exception 'CONSULTANT_NOT_FOUND'; end if;
  if request.status<>'pending' then
    if request.status=p_decision and request.decided_by=p_actor
      and request.decision_note is not distinct from nullif(btrim(p_note),'') then return to_jsonb(request); end if;
    raise exception 'CONSULTANT_DISCOUNT_ALREADY_DECIDED';
  end if;
  if p_decision='approved' and (proposal.checklist_revision<>w.checklist_revision or w.handoff is not null
    or exists(select 1 from public.leads where id=proposal.lead_id and opportunity_stage in ('won','lost')))
    then raise exception 'CONSULTANT_STALE_PROPOSAL'; end if;
  update public.consultant_discount_requests
    set status=p_decision,decided_by=p_actor,decided_at=now(),decision_note=nullif(btrim(p_note),'')
    where proposal_id=p_proposal returning * into request;
  perform public.consultant_event(p_actor,proposal.lead_id,'consultant_discount_decided',
    case when p_decision='approved' then 'Pengecualian diskon disetujui CEO.' else 'Pengecualian diskon ditolak CEO.' end);
  return to_jsonb(request);
end; $$;

create or replace function public.consultant_check_manual_price_base()
returns trigger language plpgsql security definer set search_path=pg_catalog,public as $$
declare line jsonb; first_base numeric;
begin
  for line in select value from jsonb_array_elements(coalesce(new.snapshot->'programs','[]'::jsonb))
    where value->>'pricingSource'='manual' loop
    select coalesce((item->>'baseTotalIdr')::numeric,(item->>'total')::numeric)
    into first_base from public.consultant_proposals p
      cross join lateral jsonb_array_elements(coalesce(p.snapshot->'programs','[]'::jsonb)) item
    where p.lead_id=new.lead_id and p.snapshot->>'days'=new.snapshot->>'days'
      and p.snapshot->>'participants'=new.snapshot->>'participants'
      and item->>'code'=line->>'code' and item->>'pricingSource'='manual' and (item->>'total')::numeric>0
    order by p.revision limit 1;
    if first_base is not null and first_base is distinct from
      coalesce((line->>'baseTotalIdr')::numeric,(line->>'total')::numeric)
      then raise exception 'CONSULTANT_MANUAL_BASE_CHANGED'; end if;
  end loop;
  return new;
end; $$;
drop trigger if exists consultant_check_manual_price_base on public.consultant_proposals;
create trigger consultant_check_manual_price_base before insert on public.consultant_proposals
  for each row execute function public.consultant_check_manual_price_base();

create or replace function public.consultant_check_message_discount()
returns trigger language plpgsql security definer set search_path=pg_catalog,public as $$
begin
  if new.proposal_id is not null and new.status in ('queued','processing')
    and exists(select 1 from public.consultant_proposals p where p.id=new.proposal_id
      and public.consultant_discount_requires_review(p.snapshot))
    and not exists(select 1 from public.consultant_discount_requests a where a.proposal_id=new.proposal_id and a.status='approved')
    then raise exception 'CONSULTANT_DISCOUNT_APPROVAL_REQUIRED'; end if;
  return new;
end; $$;
drop trigger if exists consultant_check_message_discount on public.consultant_messages;
create trigger consultant_check_message_discount before insert or update of status,proposal_id on public.consultant_messages
  for each row execute function public.consultant_check_message_discount();

revoke all on function public.consultant_discount_requires_review(jsonb),
  public.consultant_discount_approver(uuid), public.consultant_request_discount(uuid,uuid,uuid,integer,text),
  public.consultant_decide_discount(uuid,uuid,text,text), public.consultant_check_manual_price_base(),
  public.consultant_check_message_discount() from public,anon,authenticated;
grant execute on function public.consultant_discount_approver(uuid),
  public.consultant_request_discount(uuid,uuid,uuid,integer,text),
  public.consultant_decide_discount(uuid,uuid,text,text) to service_role;

commit;
