begin;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('consultant-project-documents', 'consultant-project-documents', false, 4000000, array['application/pdf'])
on conflict (id) do update set public=false, file_size_limit=excluded.file_size_limit,
  allowed_mime_types=excluded.allowed_mime_types;

create table if not exists public.consultant_skp_signer (
  email text primary key check (email = lower(btrim(email)) and length(email) <= 254)
);
insert into public.consultant_skp_signer (email) values
  ('admin@binahub.id'), ('bilal.nugraha@binahub.id'), ('binahub.id@gmail.com') on conflict do nothing;

create table if not exists public.consultant_document_issues (
  document_id uuid primary key references public.consultant_document_drafts(id) on delete cascade,
  lead_id uuid not null references public.leads(id) on delete cascade,
  revision integer not null check (revision > 0),
  signature_requested_at timestamptz,
  prepared_file text,
  signed_file text,
  signed_by uuid,
  signed_at timestamptz,
  returned_file text,
  returned_by uuid,
  returned_at timestamptz,
  send_id uuid unique,
  send_status text check (send_status in ('sending','accepted','failed','uncertain')),
  recipient text,
  sent_file text,
  send_started_at timestamptz,
  sent_at timestamptz,
  provider_id text,
  check ((send_status is null) = (send_id is null)),
  check ((signed_file is null) = (signed_at is null)),
  check ((returned_file is null) = (returned_at is null)),
  check (send_status is distinct from 'accepted' or (provider_id is not null and sent_at is not null))
);
create index if not exists consultant_document_signing_queue
  on public.consultant_document_issues (signature_requested_at desc, document_id)
  where signature_requested_at is not null;

alter table public.consultant_skp_signer enable row level security;
alter table public.consultant_document_issues enable row level security;
revoke all on public.consultant_skp_signer,public.consultant_document_issues from public,anon,authenticated;
grant select on public.consultant_document_issues to service_role;

create or replace function public.consultant_can_sign_skp(p_actor uuid)
returns boolean language sql stable security definer set search_path=pg_catalog,public as $$
  select exists(
    select 1 from public.consultant_skp_signer s
    join auth.users u on lower(u.email)=s.email and u.id=p_actor and u.email_confirmed_at is not null
    join public.profiles p on p.id=u.id and p.role='admin'
  );
$$;

create or replace function public.consultant_lock_issued_document()
returns trigger language plpgsql set search_path=pg_catalog,public as $$
begin
  if exists(select 1 from public.consultant_document_issues where document_id=old.id)
    then raise exception 'CONSULTANT_DOCUMENT_LOCKED'; end if;
  return new;
end; $$;
drop trigger if exists consultant_lock_issued_document on public.consultant_document_drafts;
create trigger consultant_lock_issued_document before update on public.consultant_document_drafts
  for each row execute function public.consultant_lock_issued_document();

create or replace function public.consultant_document_action(
  p_actor uuid, p_lead uuid, p_version integer, p_doc uuid, p_revision integer, p_action text, p_data jsonb
) returns jsonb language plpgsql security definer set search_path=pg_catalog,public as $$
declare
  w public.consultant_workspaces; doc public.consultant_document_drafts;
  issue public.consultant_document_issues; agreement jsonb; term jsonb;
  skp public.consultant_document_drafts; skp_issue public.consultant_document_issues;
  file text := p_data->>'file';
  recipient_email text := lower(btrim(p_data->>'recipient'));
  event_text text;
begin
  w:=public.consultant_lock_work(p_actor,p_lead,p_version);
  if w.assignee_id is null or exists(select 1 from public.leads where id=p_lead and opportunity_stage='lost')
    then raise exception 'CONSULTANT_CLOSED'; end if;
  agreement:=coalesce(w.handoff->'delivery',w.delivery_preparation);
  select d.* into doc from public.consultant_document_drafts d
    join public.consultant_proposals p on p.id=d.proposal_id
    where d.id=p_doc and p.lead_id=p_lead and p.status='sent' for update of d;
  if not found then raise exception 'CONSULTANT_NOT_FOUND'; end if;
  if doc.revision is distinct from p_revision then raise exception 'CONSULTANT_CONFLICT'; end if;
  if agreement->>'confirmed' is distinct from 'true' or agreement->>'proposalId' is distinct from doc.proposal_id::text
    then raise exception 'CONSULTANT_DOCUMENT_AGREEMENT_REQUIRED'; end if;
  select * into skp from public.consultant_document_drafts where proposal_id=doc.proposal_id and kind='skp';
  if doc.kind<>'skp' and (skp.id is null or doc.skp_revision is distinct from skp.revision)
    then raise exception 'CONSULTANT_DOCUMENT_SOURCE_CHANGED'; end if;
  select * into issue from public.consultant_document_issues where document_id=doc.id for update;
  select * into skp_issue from public.consultant_document_issues where document_id=skp.id;
  term:=skp.payload->'fields'->'terms'->(doc.term_index-1);
  if file is not null and file !~ ('^'||doc.id::text||'/'||doc.revision::text||'/[a-f0-9]{64}[.]pdf$')
    then raise exception 'CONSULTANT_INVALID_PDF'; end if;

  if p_action='request_signature' then
    if doc.kind<>'skp' or file is null then raise exception 'CONSULTANT_INVALID'; end if;
    if issue.document_id is not null then return to_jsonb(issue); end if;
    if nullif(btrim(doc.payload->'fields'->>'bankName'),'') is null
      or nullif(btrim(doc.payload->'fields'->>'bankAccountNumber'),'') is null
      or nullif(btrim(doc.payload->'fields'->>'bankAccountHolder'),'') is null
      then raise exception 'CONSULTANT_DOCUMENT_BANK_REQUIRED'; end if;
    insert into public.consultant_document_issues(document_id,lead_id,revision,signature_requested_at,prepared_file)
      values(doc.id,p_lead,doc.revision,now(),file) returning * into issue;
    event_text:='SKP diajukan untuk ditandatangani.';
  elsif p_action='withdraw_signature' then
    if doc.kind<>'skp' or issue.signature_requested_at is null or issue.signed_at is not null
      then raise exception 'CONSULTANT_DOCUMENT_LOCKED'; end if;
    delete from public.consultant_document_issues where document_id=doc.id;
    perform public.consultant_event(p_actor,p_lead,'consultant_document_workflow','Pengajuan SKP ditarik. Draf dapat diedit.');
    return null;
  elsif p_action='record_signature' then
    if not public.consultant_can_sign_skp(p_actor) then raise exception 'CONSULTANT_DOCUMENT_SIGNER_FORBIDDEN'; end if;
    if doc.kind<>'skp' or issue.signature_requested_at is null or file is null
      or issue.prepared_file is distinct from p_data->>'source' or file=issue.prepared_file
      then raise exception 'CONSULTANT_DOCUMENT_SIGNATURE_REQUIRED'; end if;
    if issue.signed_file=file then return to_jsonb(issue); end if;
    if issue.signed_file is not null then raise exception 'CONSULTANT_DOCUMENT_LOCKED'; end if;
    update public.consultant_document_issues set signed_file=file,signed_by=p_actor,signed_at=(p_data->>'signedAt')::timestamptz
      where document_id=doc.id returning * into issue;
    event_text:='PDF SKP dari penanda tangan BinaHub tersimpan.';
  elsif p_action='send' then
    if issue.send_status in ('sending','accepted','uncertain') then return to_jsonb(issue); end if;
    if recipient_email is null or p_data->>'senderId' is distinct from w.assignee_id::text
      or not exists(select 1 from public.leads where id=p_lead and lower(btrim(email))=recipient_email)
      or not exists(select 1 from public.consultant_members where user_id=w.assignee_id and active)
      then raise exception 'CONSULTANT_DOCUMENT_RECIPIENT_CHANGED'; end if;
    if doc.kind='skp' then
      if issue.signed_file is null then raise exception 'CONSULTANT_DOCUMENT_SIGNATURE_REQUIRED'; end if;
      file:=issue.signed_file;
    else
      if skp_issue.returned_file is null then raise exception 'CONSULTANT_DOCUMENT_RETURNED_SKP_REQUIRED'; end if;
      if doc.kind='invoice' and term->>'basis'='after_delivery' and not exists(
        select 1 from public.consultant_document_drafts b
        join public.consultant_document_issues i on i.document_id=b.id
        where b.proposal_id=doc.proposal_id and b.kind='bap' and b.term_index=doc.term_index
          and b.skp_revision=skp.revision and i.returned_file is not null)
        then raise exception 'CONSULTANT_DOCUMENT_RETURNED_BAP_REQUIRED'; end if;
    end if;
    if file is null or p_data->>'sendId' is null then raise exception 'CONSULTANT_INVALID'; end if;
    insert into public.consultant_document_issues(document_id,lead_id,revision,send_id,send_status,recipient,sent_file,send_started_at)
      values(doc.id,p_lead,doc.revision,(p_data->>'sendId')::uuid,'sending',recipient_email,file,now())
      on conflict(document_id) do update set send_id=excluded.send_id,send_status=excluded.send_status,
        recipient=excluded.recipient,sent_file=excluded.sent_file,send_started_at=excluded.send_started_at
      returning * into issue;
    event_text:=upper(doc.kind)||' diproses untuk dikirim ke klien.';
  elsif p_action='record_return' then
    if doc.kind not in ('skp','bap') or file is null or issue.sent_file=file
      or (coalesce(issue.send_status,'') not in ('accepted','uncertain')
        and not coalesce(issue.send_status='sending' and issue.send_started_at < now()-interval '2 minutes',false))
      then raise exception 'CONSULTANT_DOCUMENT_SEND_REQUIRED'; end if;
    if issue.returned_file=file then return to_jsonb(issue); end if;
    if issue.returned_file is not null then raise exception 'CONSULTANT_DOCUMENT_LOCKED'; end if;
    update public.consultant_document_issues set returned_file=file,returned_by=p_actor,returned_at=now()
      where document_id=doc.id returning * into issue;
    event_text:=upper(doc.kind)||' yang dikembalikan klien tersimpan.';
  else
    raise exception 'CONSULTANT_INVALID';
  end if;
  perform public.consultant_event(p_actor,p_lead,'consultant_document_workflow',event_text);
  return to_jsonb(issue);
end; $$;

create or replace function public.consultant_finish_document_send(
  p_actor uuid, p_doc uuid, p_send uuid, p_status text, p_provider text
) returns boolean language plpgsql security definer set search_path=pg_catalog,public as $$
declare issue public.consultant_document_issues;
begin
  if p_status not in ('accepted','failed','uncertain') or (p_status='accepted' and nullif(p_provider,'') is null)
    then raise exception 'CONSULTANT_INVALID'; end if;
  update public.consultant_document_issues set send_status=p_status,provider_id=p_provider,
    sent_at=case when p_status='accepted' then now() end
    where document_id=p_doc and send_id=p_send and send_status='sending' returning * into issue;
  if not found then return false; end if;
  perform public.consultant_event(p_actor,issue.lead_id,'consultant_document_workflow',case p_status
    when 'accepted' then 'Dokumen diterima penyedia email.'
    when 'failed' then 'Email dokumen ditolak penyedia.'
    else 'Status pengiriman dokumen belum dapat dipastikan.' end);
  return true;
end; $$;

revoke all on function public.consultant_can_sign_skp(uuid),
  public.consultant_document_action(uuid,uuid,integer,uuid,integer,text,jsonb),
  public.consultant_finish_document_send(uuid,uuid,uuid,text,text)
  from public,anon,authenticated;
grant execute on function public.consultant_can_sign_skp(uuid),
  public.consultant_document_action(uuid,uuid,integer,uuid,integer,text,jsonb),
  public.consultant_finish_document_send(uuid,uuid,uuid,text,text) to service_role;

commit;

select s.email, exists(
  select 1 from auth.users u
    join public.profiles p on p.id=u.id and p.role='admin'
  where lower(u.email)=s.email and u.email_confirmed_at is not null
) as verified_admin
from public.consultant_skp_signer s order by s.email;
