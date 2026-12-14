begin;

create or replace function public.remove_invalid_outbound_targets(
  p_campaign_id uuid, p_prospect_ids uuid[], p_actor text
) returns integer
language plpgsql security invoker set search_path=pg_catalog,public as $$
declare
  removal record;
  removed_count integer := 0;
begin
  if coalesce(cardinality(p_prospect_ids),0) not between 1 and 500
      or nullif(btrim(p_actor),'') is null
      or not exists (
        select 1 from public.acquisition_campaigns c
        join public.acquisition_sources s on s.id=c.source_id
        where c.id=p_campaign_id and c.channel='email' and s.channel='outbound'
      ) then
    raise exception 'OUTBOUND_TARGET_SCOPE_INVALID';
  end if;

  -- Lock affected batches in the same order for concurrent cleanup.
  perform b.id from public.prospect_import_batches b
  where b.campaign_id=p_campaign_id and exists (
    select 1 from public.acquisition_prospects p where p.batch_id=b.id and p.id=any(p_prospect_ids)
  ) order by b.id for update;

  for removal in
    with deleted as (
      delete from public.acquisition_prospects p
      using public.prospect_import_batches b
      where p.id=any(p_prospect_ids) and p.campaign_id=p_campaign_id
        and b.id=p.batch_id and b.campaign_id=p_campaign_id
        and b.status in ('staged','approved','completed','rejected')
        and p.validation_status in ('invalid','duplicate')
        and p.matched_lead_id is null and p.promoted_at is null
        and not exists (select 1 from public.outbound_email_deliveries d where d.prospect_id=p.id)
        and not exists (select 1 from public.outbound_campaign_links l where l.prospect_id=p.id)
      returning p.batch_id,p.validation_status
    )
    select batch_id,count(*)::integer as total,
      count(*) filter (where validation_status='invalid')::integer as invalid,
      count(*) filter (where validation_status='duplicate')::integer as duplicate
    from deleted group by batch_id
  loop
    update public.prospect_import_batches b set
      total_rows=greatest(0,b.total_rows-removal.total),
      invalid_rows=greatest(0,b.invalid_rows-removal.invalid),
      duplicate_rows=greatest(0,b.duplicate_rows-removal.duplicate),
      status=case when b.status='staged' and b.total_rows<=removal.total then 'rejected' else b.status end,
      updated_by=p_actor,updated_at=now()
    where b.id=removal.batch_id;
    removed_count := removed_count + removal.total;
  end loop;
  return removed_count;
end;
$$;

revoke all on function public.remove_invalid_outbound_targets(uuid,uuid[],text) from public,anon,authenticated;
grant execute on function public.remove_invalid_outbound_targets(uuid,uuid[],text) to service_role;

commit;
