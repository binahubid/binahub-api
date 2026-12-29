# R06 — kesiapan database, antrean dan aktivitas pemroses laporan

API0.47.5 / app0.51.2. SQL81 menambah observabilitas, bukan aktivasi layanan.
Pemilik melaporkan SQL81 berhasil diterapkan pada 2 November2026; laporan ini
bukan hasil inspeksi langsung terhadap database/deployment produksi.

## Cakupan pemeriksaan

| Pemeriksaan | Arti | Bukan bukti |
| --- | --- | --- |
| GET `/api/health` publik | Proses HTTP dapat menjawab; versi/revisi tersedia | Database, AI, email, scheduler atau antrean sehat |
| GET `/api/health/database` publik | HTTP 200 dan `database: ok` jika akses baca melalui Supabase berhasil. HTTP 503 jika bukti tidak lengkap, akses gagal atau waktu habis. | Hak tulis, autentikasi peserta, status pemrosesan atau pengiriman email |
| GET `/api/admin/service-health` | Overview admin: database/schema dapat dibaca atau bukti belum tersedia; status operasional terpisah | HTTP200 overview sendiri bukan tanda siap; periksa field `health.readiness` |
| HEAD `/api/admin/service-health` | Probe database/schema:200 jika snapshot valid,503 jika tidak; tetap memerlukan admin | Aktivitas worker, analisis AI berhasil atau email sudah diterima |

Monitor **API BinaHub** di Better Stack dapat memeriksa `/api/health/database`
dengan penanda `"database":"ok"`. Pemeriksaan meminta jumlah baris untuk
kondisi kunci utama kosong yang selalu menghasilkan nol. Tidak ada data
klien atau jumlah pekerjaan yang dikirim. Batas waktu permintaan ke Supabase
empat detik. Permintaan bersamaan dalam proses yang sama menggunakan satu
pemeriksaan selama permintaan masih berjalan.

Jika pemeriksaan database gagal, bandingkan hasilnya dengan `/api/health`.
Jika keduanya gagal, periksa akses ke API dan deployment. Jika hanya database
yang gagal, periksa koneksi Supabase, konfigurasi server, dan akses tabel.
Gunakan halaman admin untuk memeriksa antrean dan aktivitas pemroses.

Detail antrean/heartbeat tidak tersedia untuk anon atau peserta. Respons tidak
dicache; tidak mengandung kontak, jawaban, PDF, token akses, ID peserta, key
provider atau error mentah. Tidak ada panggilan provider untuk pemeriksaan ini.

## Yang terlihat di Admin → Operations

- Antrean diagnosis tim/organisasi (`assessment_jobs`).
- Antrean email hasil individu (`pe_report_email_jobs`).
- Analisis rekomendasi program (`spin_submissions`, bukan draft).
- Email rekomendasi program (`spin_mail_jobs`).
- Aktivitas endpoint pemulihan `/api/assessment/worker` dan log error existing.

Hitungan SQL mencakup seluruh antrean relevan, bukan50/100 entri terbaru atau
halaman daftar admin yang sedang dibuka. Hanya agregat dan timestamp yang keluar.
Pekerjaan selesai, email terkirim dan draft SPIN tidak menjadi backlog aktif.
Retry yang belum jatuh jadwal tidak dihitung terlambat.

Status yang harus dibedakan:

- `never_seen`: belum ada catatan pemanggilan endpoint recovery. Bukan klaim
  worker mati; pengiriman awal formulir dapat bekerja lewat jalur after-response.
- `running` / `recent`: ada pemanggilan baru. Bukan bukti Cron terpasang atau
  semua pekerjaan/email berhasil. `degraded` menandai tahap gagal, setup belum
  tersedia, atau pekerjaan dikembalikan untuk retry/review; `failed` untuk
  kegagalan utama endpoint recovery.
- `stale`: pemanggilan terakhir lebih dari10 menit; jangan menganggap scheduler
  aktif hanya karena credential tersedia atau tabel ada.
- `overdue`: pekerjaan menunggu yang sudah melewati jadwal lebih dari10 menit.
- `stalled`: lease email/SPIN berakhir (atau kosong pada status processing),
  atau timestamp proses tim melewati20 menit sesuai aturan recovery SQL62.
- `review`: failed/uncertain. Hasil pengiriman mungkin tidak pasti; rekonsiliasi
  dulu, bukan langsung kirim ulang. Monitoring tidak melakukan retry tersebut.

Ambang10 menit adalah deteksi awal operasional, bukan SLA yang dijanjikan ke
klien. Snapshot di atas2 menit atau metadata tidak valid ditolak sebagai unknown.
UI memperbarui setiap60 detik saat terbuka/aktif, saat kembali ke tab, dan secara
manual; request dibatasi8 detik. Kesalahan refresh tidak mempertahankan label
sehat dari bukti lama. Mobile menggunakan ringkasan per antrean, bukan tabel lebar.

## Heartbeat yang aman saat deployment

SQL81 hanya membuat satu baris heartbeat terbaru, bukan log tanpa batas. UUID
run mengikat akhir proses ke awal yang sesuai. Selesainya run lama tidak dapat
menimpa run yang lebih baru. `succeeded_at` tetap menyimpan sukses terakhir.
Fungsi RPC hanya service_role; tabel tidak mendapat hak browser atau direct
write service_role. Ringkasan tidak mengembalikan run token.

Pencatatan heartbeat bersifat best effort (timeout2 detik). Sebelum SQL81 atau
saat pencatatan gagal, recovery existing tetap berjalan. Kegagalan telemetry
tidak mengklaim pekerjaan sudah gagal/selesai, dan tidak memicu email tambahan.
Pembacaan snapshot dibatasi5 detik dan kegagalan dilabeli unknown, bukan nol.
GET overview tidak menulis heartbeat, mengambil lease, mengubah izin/retensi,
mengirim email atau menerapkan purge.

## Peringatan operasional di Better Stack

Supabase menjalankan pemroses laporan setiap menit sesuai SQL 0089.
Hanya proses yang berhasil mencatat hasil akhir dengan token yang masih berlaku
yang dapat mengirim sinyal. Alamat rahasia `BETTER_STACK_OPERATIONS_HEARTBEAT_URL`
hanya dipasang di server produksi. Jangan memasukkannya ke log atau halaman status.
Di [Better Stack](https://incidents.betterstack.com/team/t663190/heartbeats/584224)
atur interval satu menit dan toleransi tiga menit dengan pemberitahuan email
kepada petugas utama. Setelah sinyal pertama, empat menit tanpa sinyal membuka insiden.

| Kondisi | Tindakan |
| --- | --- |
| Pekerjaan laporan terlambat lima menit, melewati batas proses, gagal atau berstatus tidak pasti | Periksa tahap diagnosis, PDF, analisis SPIN atau pengiriman. Cocokkan riwayat di Resend sebelum mempertimbangkan pengiriman ulang. |
| Pemroses gagal atau tidak pulih selama tiga menit setelah hasil parsial | Periksa log pemroses dan jadwal pemulihan di Supabase. |
| Antrean outbound admin terlambat lima menit | Periksa menu Hasil pada kampanye. Jam kerja berlaku sesuai konfigurasi. Kampanye yang dijeda atau belum memasuki jam pengiriman tidak memicu alarm keterlambatan. |
| Pesan, dokumen, notifikasi atau kampanye konsultan tertahan | Periksa antrean terkait, jadwal kampanye dan hasil proses terakhir. |
| Jadwal broadcast konsultan tidak aktif atau tindak lanjut penjualan tertunda | Periksa SQL 0106 dan 0091. Tindak lanjut penjualan diperiksa setelah toleransi lima menit untuk setiap jadwal 15 menit yang aktif dalam jam kerja. |

Saat ada bukti gangguan, API mengirim sinyal gagal dengan nama proses saja.
Pemeriksaan yang tidak lengkap menahan sinyal sehat. Sinyal kembali normal saat
seluruh pemeriksaan berhasil dan tidak ada masalah tersisa. Catatan gagal dan
pengiriman yang belum pasti perlu ditinjau hingga statusnya diselesaikan.
Pemeriksaan admin dan pemantauan hanya membaca data. Keduanya tidak membuat
pengiriman, menghubungi model AI, atau menjalankan ulang pekerjaan.

Peringatan lima menit lebih awal daripada kolom Terlambat pada tabel laporan
yang tetap mengikuti batas sepuluh menit SQL 0081. Pantau hasil penerimaan
di kotak masuk dan kesehatan penyedia secara terpisah. Tugas retensi PETA
bulanan dan proses AMS menggunakan jalur terpisah. Tindak lanjut penjualan
mencakup inquiry dan diagnosis. Antrean blast admin hanya mencakup email
pertama dan email uji. Pemeriksaan ini tidak mengaktifkan tindak lanjut blast.

## Verifikasi dan tindak lanjut operator

Tes PGlite memakai tabel/pekerjaan sintetis:125 item di satu antrean, future retry,
lease aktif/kedaluwarsa, item selesai/draft, izin RPC, reapply dan run overlap.
Tes route/helper menguji401/403/500, metadata stale, setup hilang, timeout/transport,
heartbeat gagal dan partial worker failure. Tidak mengakses data program nyata.
UI menggunakan fixture lokal dan Chromium desktop/mobile; bukan login produksi.

Setelah rilis, cocokkan waktu pemroses di admin dengan waktu sinyal terakhir
di Better Stack. Tunggu jadwal alami. Jangan menjalankan pemroses produksi
hanya untuk menguji pemantauan karena antrean klien dapat ikut diproses.
Uji jalur gangguan dan pemulihan dengan data sintetis serta tujuan simulasi.
