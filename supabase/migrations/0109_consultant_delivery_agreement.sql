begin;

alter table public.consultant_workspaces add column if not exists delivery_preparation jsonb;
alter table public.projects add column if not exists delivery_brief jsonb;
alter table public.projects add column if not exists kickoff_review jsonb;

create or replace function public.consultant_prepare_delivery(
  p_actor uuid, p_lead uuid, p_version integer, p_preparation jsonb
) returns jsonb language plpgsql security definer set search_path=pg_catalog,public as $$
declare w public.consultant_workspaces;
begin
  w := public.consultant_lock_work(p_actor,p_lead,p_version);
  if w.handoff is not null or exists(select 1 from public.leads where id=p_lead and opportunity_stage='lost')
    then raise exception 'CONSULTANT_CLOSED'; end if;
  if p_preparation->>'confirmed' = 'true' and not exists (
    select 1 from public.consultant_proposals p where p.id=(p_preparation->>'proposalId')::uuid
      and p.lead_id=p_lead and p.status='sent' and p.checklist_revision=w.checklist_revision
      and p.revision=(select max(revision) from public.consultant_proposals
        where lead_id=p_lead and status='sent' and checklist_revision=w.checklist_revision)
  ) then raise exception 'CONSULTANT_PROPOSAL_REQUIRED'; end if;
  update public.consultant_workspaces set delivery_preparation=p_preparation, version=version+1,
    updated_by=p_actor, updated_at=now() where lead_id=p_lead;
  if p_preparation->>'confirmed' = 'true'
    and (w.delivery_preparation - 'steps') is distinct from (p_preparation - 'steps') then
    perform public.consultant_event(p_actor,p_lead,'delivery_agreement_saved','Jadwal dan detail pelaksanaan disepakati.');
  end if;
  return jsonb_build_object('success',true);
end; $$;

create or replace function public.consultant_submit_delivery_handoff(
  p_actor uuid, p_lead uuid, p_version integer, p_data jsonb
) returns jsonb language plpgsql security definer set search_path=pg_catalog,public as $$
declare
  w public.consultant_workspaces;
  latest_proposal uuid;
  result jsonb;
begin
  w := public.consultant_lock_work(p_actor,p_lead,p_version);
  if w.handoff is not null or exists(select 1 from public.leads where id=p_lead and opportunity_stage='lost')
    then raise exception 'CONSULTANT_CLOSED'; end if;
  select id into latest_proposal from public.consultant_proposals where lead_id=p_lead and status='sent'
    and checklist_revision=w.checklist_revision order by revision desc limit 1;
  if latest_proposal is null then raise exception 'CONSULTANT_PROPOSAL_REQUIRED'; end if;
  if w.delivery_preparation->>'confirmed' is distinct from 'true'
    or w.delivery_preparation->>'proposalId' is distinct from latest_proposal::text
    or w.delivery_preparation->>'startDate' is null or w.delivery_preparation->>'endDate' is null
    or (w.delivery_preparation->>'startDate')::date > (w.delivery_preparation->>'endDate')::date
    or nullif(btrim(w.delivery_preparation->>'location'),'') is null
    or nullif(btrim(w.delivery_preparation->>'pic'),'') is null
    or nullif(btrim(w.delivery_preparation->>'scope'),'') is null
    then raise exception 'CONSULTANT_DELIVERY_AGREEMENT_REQUIRED'; end if;

  result := public.consultant_save_work(p_actor,p_lead,p_version,'handoff',p_data);
  update public.consultant_workspaces
    set handoff=handoff || jsonb_build_object('delivery',w.delivery_preparation,'outcomes',p_data->'outcomes')
    where lead_id=p_lead;
  return result;
end; $$;

create or replace function public.finalize_client_handoff_with_delivery(
  p_lead_id uuid, p_actor text, p_actor_id uuid, p_commercial_owner text,
  p_delivery_owner text, p_project_title text, p_kickoff_date date, p_confirmation jsonb
) returns jsonb language plpgsql security definer set search_path=pg_catalog,public as $$
declare
  result jsonb;
  handoff jsonb;
  delivery jsonb;
  outcomes jsonb;
  saved public.projects%rowtype;
  pending_indicators jsonb;
begin
  result := public.finalize_client_handoff(p_lead_id,p_actor,p_actor_id,p_commercial_owner,
    p_delivery_owner,p_project_title,p_kickoff_date,p_confirmation);
  if result->>'duplicate' = 'true' then return result; end if;
  select w.handoff into handoff from public.consultant_workspaces w where w.lead_id=p_lead_id;
  delivery := handoff->'delivery';
  outcomes := handoff->'outcomes';
  if delivery is null or outcomes is null then return result; end if;

  select coalesce(jsonb_agg(item.value->>'text' order by item.position),'[]'::jsonb)
    into pending_indicators from jsonb_array_elements(outcomes->'indicators')
    with ordinality as item(value,position) where item.value->'agreed' = 'false'::jsonb;

  update public.projects set
    delivery_brief=delivery - 'steps',
    start_date=case when start_date is null and end_date is null then (delivery->>'startDate')::date else start_date end,
    end_date=case when start_date is null and end_date is null then (delivery->>'endDate')::date else end_date end,
    delivery_goal=coalesce(nullif(btrim(delivery_goal),''),outcomes->>'goal'),
    success_metrics=case when success_metrics='[]'::jsonb then
      (select coalesce(jsonb_agg(item.value->>'text' order by item.position),'[]'::jsonb)
       from jsonb_array_elements(outcomes->'indicators') with ordinality as item(value,position))
      else success_metrics end,
    kickoff_review=case when outcomes->'goalAgreed' = 'false'::jsonb or pending_indicators <> '[]'::jsonb
      then jsonb_build_object('goal', outcomes->'goalAgreed' = 'false'::jsonb, 'indicators',pending_indicators) end
    where id=(result->'project'->>'id')::uuid returning * into strict saved;

  update public.engagements set start_date=saved.start_date,end_date=saved.end_date
    where id=saved.engagement_id and start_date is null and end_date is null;
  return jsonb_set(result,'{project}',to_jsonb(saved));
end; $$;

create or replace function public.update_delivery_project_with_review(
  p_project_id uuid,p_actor text,p_delivery_stage text,p_delivery_owner text,p_start_date date,
  p_end_date date,p_delivery_goal text,p_success_metrics jsonb,p_risk_level text,p_risk_summary text,
  p_note text,p_confirm_kickoff boolean
) returns public.projects language plpgsql security definer set search_path=pg_catalog,public as $$
declare saved public.projects%rowtype;
begin
  saved := public.update_delivery_project(p_project_id,p_actor,p_delivery_stage,p_delivery_owner,
    p_start_date,p_end_date,p_delivery_goal,p_success_metrics,p_risk_level,p_risk_summary,p_note);
  if p_confirm_kickoff and saved.kickoff_review is not null then
    if nullif(btrim(saved.delivery_goal),'') is null or coalesce(saved.success_metrics,'[]'::jsonb)='[]'::jsonb
      then raise exception 'DELIVERY_REVIEW_INCOMPLETE'; end if;
    update public.projects set kickoff_review=null where id=p_project_id returning * into saved;
    insert into public.client_activities(client_account_id,project_id,event_type,actor,note)
      values(saved.client_account_id,p_project_id,'delivery_outcomes_confirmed',p_actor,
        'Tujuan dan indikator pelaksanaan dikonfirmasi bersama klien.');
  end if;
  return saved;
end; $$;

revoke all on function public.consultant_prepare_delivery(uuid,uuid,integer,jsonb) from public,anon,authenticated;
revoke all on function public.consultant_submit_delivery_handoff(uuid,uuid,integer,jsonb) from public,anon,authenticated;
revoke all on function public.finalize_client_handoff_with_delivery(uuid,text,uuid,text,text,text,date,jsonb) from public,anon,authenticated;
revoke all on function public.update_delivery_project_with_review(uuid,text,text,text,date,date,text,jsonb,text,text,text,boolean) from public,anon,authenticated;
grant execute on function public.consultant_prepare_delivery(uuid,uuid,integer,jsonb) to service_role;
grant execute on function public.consultant_submit_delivery_handoff(uuid,uuid,integer,jsonb) to service_role;
grant execute on function public.finalize_client_handoff_with_delivery(uuid,text,uuid,text,text,text,date,jsonb) to service_role;
grant execute on function public.update_delivery_project_with_review(uuid,text,text,text,date,date,text,jsonb,text,text,text,boolean) to service_role;

commit;
