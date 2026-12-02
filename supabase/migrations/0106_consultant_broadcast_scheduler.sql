-- Reuses the existing Supabase Cron, Vault and report worker authorization.
begin;
create or replace function binahub_scheduler.dispatch_consultant_broadcast()
returns bigint language plpgsql security invoker set search_path=pg_catalog as $$
declare worker_secret text;
begin
  if not pg_try_advisory_xact_lock(914732105436::bigint) then return null; end if;
  if not exists(select 1 from public.consultant_campaign_deliveries d
    join public.consultant_campaigns c on c.id=d.campaign_id
    where c.status='scheduled' and d.due_at<=now() and d.status in ('queued','processing'))
    and not exists(select 1 from public.consultant_campaigns c where c.status='scheduled' and not exists(
      select 1 from public.consultant_campaign_deliveries d where d.campaign_id=c.id and d.status in ('queued','processing')
    ))
    then return null; end if;
  select decrypted_secret into worker_secret from vault.decrypted_secrets where name='binahub_report_worker_secret';
  if worker_secret is null or length(worker_secret) not between 32 and 512 or worker_secret ~ '[[:space:][:cntrl:]]' then return null; end if;
  return net.http_post(
    url:='https://api.binahub.id/api/automation/consultant-broadcast',
    headers:=jsonb_build_object('Content-Type','application/json','Authorization','Bearer '||worker_secret),
    body:='{}'::jsonb,timeout_milliseconds:=120000);
end;
$$;
revoke all on function binahub_scheduler.dispatch_consultant_broadcast() from public,anon,authenticated,service_role;
select cron.schedule('binahub-consultant-broadcast','* * * * *','select binahub_scheduler.dispatch_consultant_broadcast();');

create or replace function public.consultant_broadcast_scheduler_ready() returns boolean
language sql stable security definer set search_path=pg_catalog as $$
  select exists(select 1 from cron.job j where j.jobname='binahub-consultant-broadcast' and j.active)
    and exists(select 1 from vault.decrypted_secrets v where v.name='binahub_report_worker_secret'
      and length(v.decrypted_secret) between 32 and 512 and v.decrypted_secret !~ '[[:space:][:cntrl:]]');
$$;
revoke all on function public.consultant_broadcast_scheduler_ready() from public,anon,authenticated;
grant execute on function public.consultant_broadcast_scheduler_ready() to service_role;
commit;
