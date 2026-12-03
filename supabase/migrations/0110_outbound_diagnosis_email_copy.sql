-- Publish the approved Indonesian introduction. Do not enqueue or send email.
begin;

do $$
declare
  initial_key constant text := 'marketing_blast_initial';
  revision constant text := 'v3.2-20261203-development-level';
  prior_owner text;
  html constant text := $email$
<p>Yth. Bapak/Ibu {{name}},</p>
<p>Pelatihan mungkin sudah menjadi agenda rutin. Namun, sejauh mana pengembangan SDM telah menjadi bagian dari strategi dan memberikan dampak nyata bagi organisasi?</p>
<p>Perkenalkan, saya Bilal Dwi Nugraha, CEO BinaHub. Selama lebih dari 20 tahun, saya berkecimpung dalam pengembangan SDM dan organisasi.</p>
<p>Dari pengalaman tersebut, saya melihat bahwa pengembangan SDM yang efektif berawal dari pemahaman yang tepat mengenai kondisi, kebutuhan, dan prioritas organisasi.</p>
<p>Atas dasar itulah, BinaHub hadir untuk membantu organisasi mengembangkan kapabilitas SDM secara lebih terarah, sistematis, dan berkelanjutan.</p>
<p>Sebagai langkah awal, kami menyediakan <strong>Diagnosis Tim/Organisasi</strong> yang dapat membantu Bapak/Ibu:</p>
<ul style="margin:0 0 16px;padding-left:22px;">
  <li>Memetakan level pengembangan SDM di tujuh area, mulai dari identifikasi kebutuhan hingga pengukuran dampak.</li>
  <li>Mengenali kekuatan organisasi serta kesenjangan yang perlu dijembatani.</li>
  <li>Menentukan prioritas pengembangan SDM yang lebih tepat sasaran.</li>
</ul>
<p>Bapak/Ibu dapat memanfaatkan diagnosis ini secara gratis, tanpa komitmen untuk menggunakan layanan BinaHub.</p>
<p><a href="https://binahub.id/insight" style="display:inline-block;background:#0B2C6B;color:#FFFFFF;text-decoration:none;padding:13px 22px;border-radius:6px;font-weight:700;">Coba Diagnosis Gratis</a></p>
<p>Semoga hasil diagnosis ini dapat menjadi referensi yang bermanfaat dalam menentukan arah pengembangan SDM di organisasi Bapak/Ibu.</p>
<p>Salam hangat,</p>
<p><strong>Bilal Dwi Nugraha</strong><br>CEO | BinaHub<br><em>People. Learning. Elevated.</em><br><a href="https://www.binahub.id/">www.binahub.id</a></p>
$email$;
begin
  perform pg_advisory_xact_lock(hashtextextended(initial_key || ':id', 0));
  if exists (
    select 1 from public.outreach_templates
    where template_key = initial_key and locale = 'id' and version = revision
  ) then
    return;
  end if;

  select owner into prior_owner from public.outreach_templates
  where template_key = initial_key and locale = 'id' and status = 'approved' and not is_mock;

  perform public.save_outreach_template(
    null, initial_key, 'id', revision, 'approved',
    'Seberapa Dalam Level Pengembangan SDM Dalam Organisasi Anda?', btrim(html),
    coalesce(prior_owner, 'BinaHub'), false, 'ops:binahub-2026-12-03',
    'Gunakan naskah email diagnosis sesuai pembaruan 3 Desember 2026.'
  );
end $$;

commit;
