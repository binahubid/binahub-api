begin;

alter table public.inbound_journey_events
  add column if not exists spin_submission_id uuid references public.spin_submissions(id) on delete cascade,
  add column if not exists individual_attempt_id uuid references public.pe_participant_attempts(id) on delete cascade;

create unique index if not exists inbound_event_spin_submission_idx
  on public.inbound_journey_events (spin_submission_id) where spin_submission_id is not null;
create unique index if not exists inbound_event_individual_attempt_idx
  on public.inbound_journey_events (individual_attempt_id) where individual_attempt_id is not null;
create index if not exists inbound_journeys_first_campaign_idx
  on public.inbound_journeys ((first_attribution->>'utmCampaign'), last_seen_at desc);

create or replace function public.record_inbound_form_submission(
  p_kind text, p_id uuid, p_journey_id uuid, p_attribution jsonb, p_channel text
)
returns void
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_path text;
  v_journey uuid := coalesce(p_journey_id, gen_random_uuid());
  v_lead uuid;
  v_context jsonb := coalesce(p_attribution, '{}'::jsonb);
  v_channel text := p_channel;
begin
  if p_kind not in ('spin', 'individual') or p_id is null then
    raise exception 'INVALID_INBOUND_SUBMISSION' using errcode = '22023';
  end if;
  -- Serialize retries for the same submitted form before performing any journey writes.
  perform pg_advisory_xact_lock(hashtextextended('inbound:' || p_kind || ':' || p_id::text, 0));
  if p_kind = 'spin' then
    if exists (select 1 from public.inbound_journey_events where spin_submission_id = p_id) then return; end if;
    select lead_id into v_lead from public.spin_submissions where id = p_id and submitted_at is not null;
    if not found then return; end if;
    v_path := '/discovery';
  else
    if exists (select 1 from public.inbound_journey_events where individual_attempt_id = p_id) then return; end if;
    select acquisition_context into v_context
    from public.pe_guest_contacts c join public.pe_participant_attempts a on a.id = c.attempt_id
    where a.id = p_id and a.status = 'submitted';
    if not found then return; end if;
    v_path := '/insight/individual';
    if v_context->>'journeyId' ~* '^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$' then
      v_journey := (v_context->>'journeyId')::uuid;
    end if;
    v_channel := coalesce((select first_channel from public.inbound_journeys where id = v_journey), case lower(v_context->>'utmMedium')
      when 'ai_referral' then 'referral' when 'referral' then 'referral' when 'email' then 'email' when 'newsletter' then 'email'
      when 'paid_social' then 'paid_social' when 'cpc' then 'paid_search' when 'organic' then 'organic'
      when 'social' then 'social' else case when v_context ? 'utmSource' then 'other' else 'direct' end
    end);
    v_context := coalesce(v_context, '{}'::jsonb) - 'journeyId';
  end if;

  -- Preserve the journey's attribution across internal navigation with no campaign parameters.
  if not (v_context ? 'utmSource' or v_context ? 'utmCampaign') then
    select first_attribution, first_channel into v_context, v_channel from public.inbound_journeys where id = v_journey;
    if not found then v_context := coalesce(p_attribution, '{}'::jsonb); v_channel := p_channel; end if;
  end if;
  v_channel := coalesce(v_channel, 'direct');

  insert into public.inbound_journeys
    (id, first_attribution, last_attribution, first_channel, last_channel, first_landing_path, last_path)
  values (v_journey, v_context, v_context, v_channel, v_channel, v_path, v_path)
  on conflict (id) do update set last_path = excluded.last_path, last_seen_at = now(), updated_at = now();

  insert into public.inbound_journey_events (journey_id, event_type, route_path, channel, attribution, spin_submission_id, individual_attempt_id)
  values (v_journey, 'assessment_submitted', v_path, v_channel, v_context,
    case when p_kind = 'spin' then p_id end,
    case when p_kind = 'individual' then p_id end);

  if v_lead is not null then perform public.link_inbound_journey_to_lead(v_journey, v_lead, 'assessment'); end if;
end;
$$;

revoke all on function public.record_inbound_form_submission(text,uuid,uuid,jsonb,text) from public, anon, authenticated;
grant execute on function public.record_inbound_form_submission(text,uuid,uuid,jsonb,text) to service_role;
create or replace function public.read_inbound_form_conversions(p_journey_ids uuid[])
returns table(journey_id uuid, event_type text, route_path text)
language sql
stable
security invoker
set search_path = pg_catalog, public
as $$
  select distinct e.journey_id, e.event_type, e.route_path
  from public.inbound_journey_events e
  where e.journey_id = any(p_journey_ids)
    and (e.event_type = 'assessment_submitted' and e.route_path in ('/insight','/insight/individual','/discovery')
      or e.event_type = 'inquiry_submitted' and e.route_path = '/contact');
$$;

revoke all on function public.read_inbound_form_conversions(uuid[]) from public, anon, authenticated;
grant execute on function public.read_inbound_form_conversions(uuid[]) to service_role;

notify pgrst, 'reload schema';

commit;
