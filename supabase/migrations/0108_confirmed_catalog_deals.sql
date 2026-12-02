begin;

alter table public.projects add column if not exists confirmed_deal jsonb;

create or replace function public.finalize_client_handoff(
  p_lead_id uuid, p_actor text, p_actor_id uuid, p_commercial_owner text,
  p_delivery_owner text, p_project_title text, p_kickoff_date date,
  p_confirmation jsonb
) returns jsonb language plpgsql security definer set search_path = pg_catalog, public as $$
declare
  lead_record public.leads%rowtype;
  project_record public.projects%rowtype;
  proposal_record public.consultant_proposals%rowtype;
  proposal_id uuid;
  result jsonb;
  deal jsonb;
  items jsonb;
  item_count integer;
  selected_count integer;
  additional_value numeric;
  final_value numeric;
  program_id uuid;
begin
  select * into lead_record from public.leads where id = p_lead_id for update;
  if not found then raise exception 'LEAD_NOT_FOUND'; end if;
  if lead_record.opportunity_stage is distinct from 'won' then raise exception 'LEAD_NOT_WON'; end if;

  select (w.handoff->>'proposalId')::uuid into proposal_id
  from public.consultant_workspaces w where w.lead_id = p_lead_id;

  if proposal_id is not null then
    if p_confirmation is null or p_confirmation->>'proposalId' is distinct from proposal_id::text then
      raise exception 'HANDOFF_PROPOSAL_CHANGED';
    end if;
    select * into proposal_record from public.consultant_proposals
      where id = proposal_id and lead_id = p_lead_id and status = 'sent';
    if not found or jsonb_typeof(proposal_record.snapshot->'programs') is distinct from 'array' then
      raise exception 'HANDOFF_PROPOSAL_MISSING';
    end if;
    if jsonb_typeof(p_confirmation->'items') is distinct from 'array'
      or jsonb_typeof(p_confirmation->'additionalValueIdr') is distinct from 'number' then
      raise exception 'HANDOFF_VALUE_INVALID';
    end if;
    selected_count := jsonb_array_length(p_confirmation->'items');
    if selected_count not between 1 and 32 then raise exception 'HANDOFF_PROGRAMS_INVALID'; end if;

    additional_value := (p_confirmation->>'additionalValueIdr')::numeric;
    if additional_value < 0 or additional_value <> trunc(additional_value) then
      raise exception 'HANDOFF_VALUE_INVALID';
    end if;

    with selected as (
      select choice.code, choice."valueIdr" as value
      from jsonb_to_recordset(p_confirmation->'items') as choice(code text, "valueIdr" numeric)
    ), accepted as (
      select selected.code, max(saved.name) as name, min(selected.value) as value
      from selected join jsonb_to_recordset(proposal_record.snapshot->'programs') as saved(code text, name text)
        using (code)
      where selected.code ~ '^SS-[0-9]{2}$' and length(btrim(saved.name)) > 0
        and selected.value >= 0 and selected.value = trunc(selected.value)
      group by selected.code
      having count(*) = 1
    )
    select count(*), coalesce(sum(value), 0) + additional_value,
      jsonb_agg(jsonb_build_object('code', code, 'name', name, 'valueIdr', value) order by code)
    into item_count, final_value, items from accepted;

    if item_count <> selected_count then raise exception 'HANDOFF_PROGRAMS_INVALID'; end if;
    if final_value > 999999999999 then raise exception 'HANDOFF_VALUE_INVALID'; end if;
    deal := jsonb_build_object('proposalId', proposal_id, 'items', items,
      'totalIdr', final_value, 'additionalValueIdr', additional_value);
  elsif p_confirmation is not null then
    raise exception 'HANDOFF_PROPOSAL_CHANGED';
  end if;

  select * into project_record from public.projects
    where source_lead_id = p_lead_id and initial_handoff for update;
  if project_record.confirmed_deal is not null then
    if project_record.confirmed_deal is distinct from deal then raise exception 'HANDOFF_ALREADY_CONFIRMED'; end if;
    return jsonb_build_object('account', jsonb_build_object('id', project_record.client_account_id),
      'project', to_jsonb(project_record), 'duplicate', true);
  end if;

  result := public.convert_won_lead_to_client(p_lead_id, p_actor, p_commercial_owner,
    p_delivery_owner, p_project_title, p_kickoff_date);
  select * into strict project_record from public.projects where id = (result->'project'->>'id')::uuid;

  program_id := project_record.engagement_id;
  if program_id is null then
    insert into public.engagements (organization_id, code, title, type, status, created_by)
    values ((result->'organization'->>'id')::uuid,
      'PRJ-' || upper(replace(project_record.id::text, '-', '')),
      project_record.program_name, 'training', 'active', p_actor_id)
    returning id into program_id;
  end if;

  update public.projects set engagement_id = program_id, confirmed_deal = deal
    where id = project_record.id returning * into project_record;
  if deal is not null then
    update public.leads set opportunity_value = final_value where id = p_lead_id;
  end if;

  return jsonb_set(result, '{project}', to_jsonb(project_record));
end;
$$;

create or replace function public.protect_confirmed_opportunity_value()
returns trigger language plpgsql security definer set search_path = pg_catalog, public as $$
begin
  if new.opportunity_value is distinct from old.opportunity_value and exists (
    select 1 from public.projects p where p.source_lead_id = new.id and p.initial_handoff
      and p.confirmed_deal is not null
      and new.opportunity_value is distinct from (p.confirmed_deal->>'totalIdr')::numeric
  ) then raise exception 'HANDOFF_VALUE_CONFIRMED'; end if;
  return new;
end;
$$;

drop trigger if exists guard_confirmed_opportunity_value on public.leads;
create trigger guard_confirmed_opportunity_value before update of opportunity_value on public.leads
  for each row execute function public.protect_confirmed_opportunity_value();

create or replace function public.sales_analytics_with_catalog(
  p_owner uuid, p_from date, p_to date, p_source text default null
) returns jsonb language sql stable security definer set search_path = pg_catalog, public as $$
  select public.sales_analytics(p_owner, p_from, p_to, p_source) || jsonb_build_object(
    'byCatalog', coalesce((
      select jsonb_agg(to_jsonb(t) order by t.deals desc, t.code)
      from (
        select item.code, (array_agg(item.name order by l.won_at desc, l.id))[1] as name,
          count(distinct l.id) as deals, sum(item."valueIdr") as value
        from public.projects p
        join public.leads l on l.id = p.source_lead_id
        cross join lateral jsonb_to_recordset(p.confirmed_deal->'items') as item(code text, name text, "valueIdr" numeric)
        where p.initial_handoff and p.confirmed_deal is not null and l.opportunity_stage = 'won'
          and p_to >= p_from and p_to - p_from <= 365
          and l.won_at >= p_from::timestamp at time zone 'Asia/Jakarta'
          and l.won_at < (p_to + 1)::timestamp at time zone 'Asia/Jakarta'
          and (p_owner is null or exists (select 1 from public.consultant_workspaces w
            where w.lead_id = l.id and w.assignee_id = p_owner))
          and (p_source is null or p_source = case when exists (
            select 1 from public.associate_referral_cases r where r.lead_id = l.id and r.review_status = 'verified'
          ) then 'referral' else coalesce(nullif(l.source, ''), 'unknown') end)
        group by item.code
      ) t
    ), '[]'::jsonb)
  );
$$;

revoke all on function public.finalize_client_handoff(uuid,text,uuid,text,text,text,date,jsonb) from public, anon, authenticated;
grant execute on function public.finalize_client_handoff(uuid,text,uuid,text,text,text,date,jsonb) to service_role;
revoke all on function public.protect_confirmed_opportunity_value() from public, anon, authenticated;
revoke all on function public.sales_analytics_with_catalog(uuid,date,date,text) from public, anon, authenticated;
grant execute on function public.sales_analytics_with_catalog(uuid,date,date,text) to service_role;

commit;
