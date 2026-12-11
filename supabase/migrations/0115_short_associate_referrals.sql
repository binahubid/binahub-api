begin;

alter table public.associate_referral_codes drop constraint if exists associate_referral_codes_code_check;
alter table public.associate_referral_codes add constraint associate_referral_codes_code_check
  check (code ~ '^(BH-[A-F0-9]{10}|[2-9A-HJ-NP-Z]{6})$');

create table if not exists public.associate_referral_short_codes (
  code text primary key check (code ~ '^[2-9A-HJ-NP-Z]{6}$')
);
alter table public.associate_referral_short_codes enable row level security;
revoke all on public.associate_referral_short_codes from public, anon, authenticated;
insert into public.associate_referral_short_codes(code)
select code from public.associate_referral_codes where code ~ '^[2-9A-HJ-NP-Z]{6}$'
on conflict do nothing;

create or replace function public.reserve_short_referral_code()
returns text language plpgsql set search_path=pg_catalog,public as $$
declare
  alphabet constant text := '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
  bytes bytea;
  candidate text;
begin
  for attempt in 1..32 loop
    bytes := uuid_send(gen_random_uuid());
    candidate := '';
    for position in 0..5 loop
      candidate := candidate || substr(alphabet, 1 + get_byte(bytes, position) % 32, 1);
    end loop;
    insert into public.associate_referral_short_codes(code) values (candidate) on conflict do nothing;
    if found then return candidate; end if;
  end loop;
  raise exception 'REFERRAL_CODE_UNAVAILABLE';
end;
$$;
revoke all on function public.reserve_short_referral_code() from public, anon, authenticated;

create or replace function public.referral_code_settings(p_associate uuid, p_email text, p_action text, p_expected_code text)
returns jsonb language plpgsql security definer set search_path=pg_catalog,public as $$
declare settings public.associate_referral_codes;
begin
  if p_associate is null or nullif(btrim(p_email), '') is null or p_action not in ('load','enable','disable','rotate') then
    raise exception 'REFERRAL_INVALID';
  end if;

  select * into settings from public.associate_referral_codes where associate_id=p_associate for update;
  if not found then
    insert into public.associate_referral_codes(associate_id,code,email_key)
      values(p_associate,public.reserve_short_referral_code(),public.referral_email_key(p_email))
      on conflict(associate_id) do nothing;
    select * into strict settings from public.associate_referral_codes where associate_id=p_associate for update;
  end if;

  if p_action <> 'load' and settings.code is distinct from p_expected_code then raise exception 'REFERRAL_CODE_CHANGED'; end if;
  update public.associate_referral_codes set
    code=case when p_action='rotate' then public.reserve_short_referral_code() else settings.code end,
    enabled=case when p_action in ('enable','disable') then p_action='enable' else settings.enabled end,
    email_key=public.referral_email_key(p_email)
  where associate_id=p_associate and (p_action<>'load' or settings.email_key is distinct from public.referral_email_key(p_email))
  returning * into settings;
  if not found then
    select * into strict settings from public.associate_referral_codes where associate_id=p_associate;
  end if;
  return jsonb_build_object('code',settings.code,'enabled',settings.enabled);
end;
$$;

commit;
