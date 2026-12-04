-- One calendar month from submission. Keep previous PE submissions on their recorded policy.
-- Preserve the existing service-only grants, hashed links, and email worker leases.
begin;
create or replace function public.spin_claim_mail(p_id uuid default null,p_from text default null,p_origin text default null)returns jsonb
language plpgsql security definer set search_path=pg_catalog,public as $$
declare j public.spin_mail_jobs; a public.spin_submissions;
begin
 update public.spin_mail_jobs set status='uncertain' where first_attempt_at<now()-interval '23 hours' and status in('pending','sending');
 select * into j from public.spin_mail_jobs where (p_id is null or submission_id=p_id) and
 (status='pending' or status='sending' and lease_until<now()) and attempts<5 and next_attempt_at<=now()
 order by created_at limit 1 for update skip locked;
 if not found then return null;end if;
 if p_from is null or p_origin is null then raise exception 'SPIN_SETUP_REQUIRED';end if;
 select * into strict a from public.spin_submissions where id=j.submission_id and report is not null;
 if a.submitted_at+interval '1 month'<=now() then
  update public.spin_mail_jobs set status='failed',lease=null,lease_until=null where id=j.id;
  return null;
 end if;
 update public.spin_mail_jobs set status='sending',lease=gen_random_uuid(),lease_until=now()+interval '3 minutes',attempts=attempts+1,
 first_attempt_at=coalesce(first_attempt_at,now()),from_address=coalesce(from_address,p_from),app_origin=coalesce(app_origin,p_origin),
 link_until=coalesce(link_until,a.submitted_at+interval '1 month') where id=j.id returning * into j;
 return to_jsonb(j)||jsonb_build_object('report',a.report,'name',a.contact->>'name');
end;$$;

create or replace function public.spin_open_result(p_id uuid,p_link uuid,p_hash text,p_session text) returns boolean
language plpgsql security definer set search_path=pg_catalog,public as $$
declare deadline timestamptz;
begin
 if p_session is null or p_session !~ '^[a-f0-9]{64}$' then raise exception 'SPIN_INVALID_REQUEST';end if;
 update public.spin_mail_jobs j set link_used_at=coalesce(j.link_used_at,now())
 from public.spin_submissions a
 where j.id=p_link and j.submission_id=p_id and a.id=j.submission_id and j.link_hash=p_hash
   and j.link_until>now() and a.submitted_at+interval '1 month'>now()
 returning least(j.link_until,a.submitted_at+interval '1 month') into deadline;
 if not found then raise exception 'SPIN_LINK_EXPIRED';end if;
 delete from public.spin_result_sessions where submission_id=p_id and expires_at<=now();
 insert into public.spin_result_sessions(hash,submission_id,expires_at) values(p_session,p_id,deadline);
 return true;
end; $$;

create or replace function public.spin_read_result(p_id uuid,p_session text) returns jsonb
language plpgsql security definer set search_path=pg_catalog,public as $$
declare report jsonb;
begin
 select a.report into report from public.spin_submissions a
 join public.spin_result_sessions s on s.submission_id=a.id
 where a.id=p_id and s.hash=p_session and s.expires_at>now()
   and a.submitted_at+interval '1 month'>now();
 if report is null then raise exception 'SPIN_NOT_FOUND';end if;
 return report;
end; $$;

create or replace function public.spin_request_link(p_id uuid,p_email text)returns void
language plpgsql security definer set search_path=pg_catalog,public as $$
declare a public.spin_submissions;
begin
 select * into a from public.spin_submissions where id=p_id and status='ready' and submitted_at+interval '1 month'>now() and lower(contact->>'email')=lower(p_email) for update;
 if not found then return;end if;
 if exists(select 1 from public.spin_mail_jobs where submission_id=p_id and created_at>now()-interval '10 minutes')then return;end if;
 insert into public.spin_mail_jobs(submission_id,recipient)values(p_id,a.contact->>'email');
end;$$;

create or replace function public.pe_apply_free_access_window() returns trigger
language plpgsql set search_path=pg_catalog,public as $$
begin
 if new.policy_id='pe-free3-2026-10-13-v1' and old.status='draft' and new.status='submitted' then
  new.access_policy:='free1m-2026-12-04';
  new.retention_until:=new.submitted_at+interval '1 month';
 end if;
 return new;
end; $$;

create or replace function public.pe_bound_free_email_link() returns trigger
language plpgsql set search_path=pg_catalog,public as $$
declare deadline timestamptz; policy text;
begin
 select retention_until,access_policy into deadline,policy from public.pe_participant_attempts where id=new.attempt_id;
 if found and new.expires_at is not null then
  if policy='free1m-2026-12-04' then new.expires_at:=deadline;
  elsif policy='free48-2026-10-28' then new.expires_at:=least(new.expires_at,deadline);
  end if;
 end if;
 return new;
end; $$;

create or replace function public.pe_exchange_email_link(p_id uuid,p_hash text,p_session_hash text) returns boolean
language plpgsql security definer set search_path=pg_catalog,public as $$
declare link public.pe_email_links; deadline timestamptz; policy text; window_end timestamptz;
begin
 if p_session_hash is null or p_session_hash !~ '^[a-f0-9]{64}$' then raise exception 'PE_INVALID_REQUEST';end if;
 select l.* into link from public.pe_email_links l join public.pe_participant_attempts a on a.id=l.attempt_id
  where l.attempt_id=p_id and l.token_hash=p_hash and l.expires_at>now() and a.retention_until>now()
  and (a.access_policy='free1m-2026-12-04' or l.consumed_at is null or (a.access_policy='free48-2026-10-28' and l.consumed_at+interval '30 minutes'>now())) for update of l;
 if not found then raise exception 'PE_LINK_EXPIRED';end if;
 select retention_until,access_policy into deadline,policy from public.pe_participant_attempts where id=p_id;
 window_end:=case when policy='free1m-2026-12-04' then least(link.expires_at,deadline)
  else least(link.expires_at,deadline,coalesce(link.consumed_at,now())+interval '30 minutes') end;
 update public.pe_email_links set consumed_at=coalesce(consumed_at,now()) where id=link.id;
 insert into public.pe_result_sessions(token_hash,attempt_id,expires_at) values(p_session_hash,p_id,window_end);
 insert into public.pe_delivery_events(attempt_id,event) values(p_id,'result_opened');
 return true;
end; $$;

create or replace function public.pe_cleanup_result_sessions() returns int
language plpgsql security definer set search_path=pg_catalog,public as $$
declare n int;
begin
 delete from public.pe_result_sessions where expires_at<=now();get diagnostics n=row_count;
 -- Bounded cleanup through the existing assessment worker. Access is denied at
 -- the exact deadline even if physical cleanup runs later.
 delete from public.pe_participant_attempts where id in
  (select id from public.pe_participant_attempts where access_policy in ('free48-2026-10-28','free1m-2026-12-04')
    and retention_until<=now() order by retention_until limit 100 for update skip locked);
 return n;
end; $$;

create or replace function public.pe_free_access_policy() returns jsonb
language sql stable security definer set search_path=pg_catalog,public as $$
 select jsonb_build_object('version','free1m-2026-12-04','hours',null,'months',1,'reusable',true,'startsAt','submitted_at');
$$;

commit;
