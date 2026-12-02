-- Register two distinct sources for prospects. Source review remains in Acquisition.
begin;
do $$
declare source record;
begin
  perform pg_advisory_xact_lock(hashtextextended('binahub-first-party-source-setup',0));
  for source in select * from (values
    ('database_ceo','Database CEO','CSV dari basis kontak CEO. Catat asal data dan bukti persetujuan email dari setiap kontak sebelum dimasukkan ke kampanye.'),
    ('database_ig','Database IG','CSV dari kontak yang memberikan data lewat formulir atau interaksi Instagram dan meminta komunikasi email. Catat sumber dan persetujuan kontak.')
  ) as s(source_key,name,description)
  loop
    if not exists(select 1 from public.acquisition_sources a where a.source_key=source.source_key) then
      perform public.save_acquisition_source(
        null,'ops:binahub',source.source_key,source.name,'manual_upload','outbound',source.description,
        null,null,null,null,null,'draft',false,'{}',false,null
      );
    end if;
  end loop;
end $$;
commit;

select name,source_key,status,active from public.acquisition_sources
where source_key in ('database_ceo','database_ig') order by name;
