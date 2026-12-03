begin;

create table if not exists public.consultant_document_drafts (
  id uuid primary key default gen_random_uuid(),
  proposal_id uuid not null references public.consultant_proposals(id) on delete cascade,
  kind text not null check (kind in ('skp','invoice','bap')),
  term_index integer not null,
  number text not null check (length(btrim(number)) between 1 and 80),
  revision integer not null default 1 check (revision>=1),
  skp_revision integer,
  payload jsonb not null check (jsonb_typeof(payload)='object' and octet_length(payload::text)<=48000),
  updated_by uuid not null,
  updated_at timestamptz not null default now(),
  unique (proposal_id,kind,term_index),
  check ((kind='skp' and term_index=0 and skp_revision is null)
    or (kind in ('invoice','bap') and term_index between 1 and 12 and skp_revision is not null and skp_revision>=1))
);
create unique index if not exists consultant_document_draft_number_unique
  on public.consultant_document_drafts(kind,upper(number));
alter table public.consultant_document_drafts enable row level security;
revoke all on public.consultant_document_drafts from public,anon,authenticated;
grant select on public.consultant_document_drafts to service_role;

create or replace function public.consultant_save_document_draft(
  p_actor uuid,p_lead uuid,p_workspace_version integer,p_proposal uuid,p_kind text,
  p_term integer,p_number text,p_revision integer,p_skp_revision integer,p_payload jsonb
) returns jsonb language plpgsql security definer set search_path=pg_catalog,public as $$
declare w public.consultant_workspaces; agreement jsonb; total numeric;
  saved public.consultant_document_drafts; skp public.consultant_document_drafts; term jsonb;
begin
  w:=public.consultant_lock_work(p_actor,p_lead,p_workspace_version);
  if w.assignee_id is null or exists(select 1 from public.leads where id=p_lead and opportunity_stage='lost')
    then raise exception 'CONSULTANT_CLOSED'; end if;
  agreement:=coalesce(w.handoff->'delivery',w.delivery_preparation);
  if agreement->>'confirmed' is distinct from 'true' or agreement->>'proposalId' is distinct from p_proposal::text
    then raise exception 'CONSULTANT_DOCUMENT_AGREEMENT_REQUIRED'; end if;
  select (p.snapshot->>'total')::numeric into total from public.consultant_proposals p
    where p.id=p_proposal and p.lead_id=p_lead and p.status='sent';
  if coalesce(total,0)<=0 then raise exception 'CONSULTANT_DOCUMENT_AGREEMENT_REQUIRED'; end if;
  if p_kind is null or p_kind not in ('skp','invoice','bap') or p_revision is null or p_revision<0 or p_term is null
    or p_number is null or jsonb_typeof(p_payload) is distinct from 'object'
    then raise exception 'CONSULTANT_INVALID'; end if;
  if p_kind='skp' then
    if p_term<>0 or p_skp_revision is not null
      or jsonb_typeof(p_payload->'fields'->'terms') is distinct from 'array'
      or jsonb_array_length(p_payload->'fields'->'terms') not between 1 and 12
      or exists(select 1 from jsonb_array_elements(p_payload->'fields'->'terms') t
        where coalesce((t->>'amountIdr')::numeric,0)<=0)
      or total is distinct from (select sum((t->>'amountIdr')::numeric) from jsonb_array_elements(p_payload->'fields'->'terms') t)
      then raise exception 'CONSULTANT_DOCUMENT_TERM_TOTAL'; end if;
  else
    select * into skp from public.consultant_document_drafts
      where proposal_id=p_proposal and kind='skp' and term_index=0;
    if not found then raise exception 'CONSULTANT_DOCUMENT_SKP_REQUIRED'; end if;
    if skp.revision is distinct from p_skp_revision then raise exception 'CONSULTANT_DOCUMENT_SOURCE_CHANGED'; end if;
    if p_term not between 1 and 12 then raise exception 'CONSULTANT_INVALID'; end if;
    term:=skp.payload->'fields'->'terms'->(p_term-1);
    if term is null or (p_kind='bap' and term->>'basis' is distinct from 'after_delivery')
      then raise exception 'CONSULTANT_DOCUMENT_TERM_UNAVAILABLE'; end if;
  end if;
  select * into saved from public.consultant_document_drafts
    where proposal_id=p_proposal and kind=p_kind and term_index=p_term for update;
  if found then
    if saved.payload=p_payload and saved.number=p_number and saved.skp_revision is not distinct from p_skp_revision
      then return to_jsonb(saved); end if;
    if saved.revision<>p_revision then raise exception 'CONSULTANT_CONFLICT'; end if;
    update public.consultant_document_drafts set payload=p_payload,number=p_number,revision=revision+1,
      skp_revision=p_skp_revision,updated_by=p_actor,updated_at=now() where id=saved.id returning * into saved;
  else
    if p_revision<>0 then raise exception 'CONSULTANT_CONFLICT'; end if;
    insert into public.consultant_document_drafts(proposal_id,kind,term_index,number,skp_revision,payload,updated_by)
      values(p_proposal,p_kind,p_term,p_number,p_skp_revision,p_payload,p_actor) returning * into saved;
  end if;
  perform public.consultant_event(p_actor,p_lead,'consultant_document_saved',
    'Draf '||upper(p_kind)||' tersimpan, versi '||saved.revision||'.');
  return to_jsonb(saved);
exception when unique_violation then
  raise exception 'CONSULTANT_DOCUMENT_NUMBER_TAKEN';
end; $$;

revoke all on function public.consultant_save_document_draft(uuid,uuid,integer,uuid,text,integer,text,integer,integer,jsonb)
  from public,anon,authenticated;
grant execute on function public.consultant_save_document_draft(uuid,uuid,integer,uuid,text,integer,text,integer,integer,jsonb)
  to service_role;

commit;
