# MASTERPLAN - Ekosistem Digitalisasi Sekolah SMPN 2 Karawang Barat

> Dokumen hidup. Agen AI WAJIB membaca file ini di awal setiap sesi dan memperbaruinya di akhir setiap fitur.
> Status SELESAI hanya boleh bila ada bukti uji nyata (output perintah atau uji browser). Jangan mengarang hash commit.

**Terakhir diperbarui:** 2026-12-01 (B-12 manajemen akun real; cabang kerja `tahap-b`)

---

## 1. Tujuan Proyek

1. Mengintegrasikan administrasi sekolah, guru, siswa, pembelajaran, penilaian, dan LMS dalam satu portal.
2. Mengurangi pekerjaan administrasi manual guru.
3. Satu database terpusat (PostgreSQL/Supabase) yang dikendalikan sekolah.
4. Dapodik sebagai referensi awal data master (tahap awal: import XLSX/CSV), dengan histori dan rollback.
5. Sistem aman, modular, dapat dikembangkan jangka panjang, dan dapat di-clone ke sekolah lain tanpa data pribadi.

## 2. Keputusan Arsitektur Tetap

Jangan diubah tanpa alasan teknis dan persetujuan pemilik.

| Komponen | Keputusan |
|---|---|
| Database | PostgreSQL via Supabase (RLS wajib) |
| Frontend | React + Vite + TypeScript + Tailwind |
| Hosting awal | GitHub Pages (staging), HashRouter |
| Integrasi Dapodik awal | Import XLSX/CSV. API/Web Service hanya setelah riset dan izin terverifikasi |
| e-Rapor | Hanya format ekspor/impor resmi (tanpa akses DB atau endpoint tebakan) |
| Login | Username/NIP/NIPD/NISN -> email internal; siswa tanpa Google |
| Kunci data | UUID internal; NISN/NIK/NIP bukan primary key |
| Kepemilikan | Akun, repo, dan Supabase di bawah kendali sekolah |
| Orang tua | Tahap 11, setelah guru dan siswa stabil |

## 3. Papan Progres (satu-satunya sumber status)

Legenda: [SELESAI] selesai dan teruji | [SEBAGIAN] ada tetapi belum teruji penuh | [BERJALAN] sedang dikerjakan | [MENUNGGU] butuh keputusan | [BELUM] belum dimulai

| Tahap | Nama | Status | Bukti / Catatan |
|---|---|---|---|
| 0 | Riset dan audit kebutuhan | [SELESAI] | `docs/riset/01..03`, `docs/AUDIT-KONSISTENSI-TAHAP1.md` |
| 1 | Fondasi: DB inti, Auth, Role, RLS, Audit | [SELESAI] | 13 migrasi, 16 tabel, 33 policy, 34 fungsi; E2E 75 PASS / 0 FAIL |
| 2 | Import Dapodik (file) | [SEBAGIAN] | Wizard 8 entitas, rollback 7 hari kalender, uji dummy. Online: 2 sesi import (44 guru). Import produksi penuh belum |
| 2a | Deploy staging | [SEBAGIAN] | GitHub Pages aktif; login 5 akun via API OK; uji browser interaktif masih perlu dicatat |
| 3 | Administrasi Guru (rombel, penugasan, presensi, jurnal, wali kelas) | [BERJALAN] | Lihat rincian 3.1 |
| 4 | Perangkat Pembelajaran | [BELUM] | |
| 5 | Bank Soal | [BELUM] | |
| 6 | Asesmen dan Penilaian | [SEBAGIAN] | LJO Fase A–D selesai (kegiatan, peserta, jawaban, hasil, susulan, PH/PTS guru); e-Rapor/catatan nilai penuh belum |
| 6a | LJO - Lembar Jawaban Online | [SELESAI] | `/akademik/penilaian` (tab Jadwal/Peserta/Kartu/Hasil/Analisis), `/ljo`; Fase A-D + analisis teruji |
| 7 | LMS | [BELUM] | |
| 8 | Jurnal Siswa | [BELUM] | |
| 9 | Integrasi e-Rapor dan Dapodik lanjutan | [MENUNGGU] | Hanya setelah kelayakan dan izin terverifikasi |
| 10 | Email belajar dan Google Auth | [BELUM] | |
| 11 | Portal Orang Tua | [BELUM] | |
| 12 | AI dan otomatisasi | [BELUM] | Hasil AI harus ditinjau guru |

### 3.1 Rincian Tahap 3 (pekerjaan aktif)

| Butir | Status | Catatan |
|---|---|---|
| Login Guru dan Siswa di browser staging | [SEBAGIAN] | Login via API + `current_user_context` berhasil; uji browser interaktif belum dicatat |
| Penurunan role `wali_kelas` dari `homeroom_classroom_ids` | [SEBAGIAN] | Ada di `AuthContext.tsx`; belum diuji dengan data wali kelas nyata |
| Halaman Rombel: daftar, anggota, pencarian | [SEBAGIAN] | `RombelPage.tsx`; belum diuji dengan data |
| CRUD rombel dan anggota | [SEBAGIAN] | Kode ada (commit `b53547d`); belum teruji, termasuk validasi unik dan error ramah |
| Data rombel/mapel/pembelajaran online | [BELUM] | Dashboard online: Rombel 0, Mapel 0, Pembelajaran 0 |
| UI penugasan guru (`/pembelajaran`) + wali kelas | [BELUM] | Kunci unik (semester, rombel, mapel, guru); satu wali kelas per rombel per semester |
| Akun nyata per peran | [SEBAGIAN] | B-12 selesai: CRUD akun + 5 akun staging (superadmin, admin, operator, guru, siswa); generator massal tersedia tetapi belum dijalankan di staging |
| Login Tahun Pelajaran & Semester | [SELESAI] | `login_period_options`, `PeriodContext`, localStorage, header; smoke test |
| Profil akun & menu pengguna | [SELESAI] | Modal Profil, `/profil`, Ubah Tampilan (WIP), Info Aplikasi |
| Generator akun Guru/Siswa | [SELESAI] | RPC `admin_generate_person_accounts`, maks 50/batch, E2E |
| Modal Rombel & pagination | [SELESAI] | Wali kelas clickable, Anggota Rombel, Pembelajaran, pagination; E2E 93 PASS |
| Ubah Tampilan (tema) | [SELESAI] | 7 aksen, ukuran teks, kerapatan, terang/gelap/sistem; localStorage; smoke test |
| Email Belajar siswa | [SELESAI] | Tabel + import XLSX/CSV + sinkronisasi identitas login; E2E |
| Ekstrakurikuler (fondasi) | [SELESAI] | Ekskul + Pembina + anggota + Copy/Excel/Import; 9 ekskul staging; E2E |
| Generator pilih semua + Semua | [SELESAI] | Pilih semua hasil, pagination Semua, chunk 50 + progress; E2E |
| Data Ruang + ruang Rombel | [SELESAI] | `rooms`, `classrooms.room_id`, halaman `/ruang`, aksi Ruang di Rombel; E2E 120 PASS |
| Foto Profil siswa | [SELESAI] | Bucket privat `student-photos`, folder cohort `2627/2526/2425`, upload Walas/Admin, auto-detect, signed URL; E2E |
| Monitoring Pengguna | [SELESAI] | `user_presence` + `user_login_events`, heartbeat 60 detik, halaman `/sistem/monitoring`; E2E |
| Jurnal/Absensi/Nilai Ekskul | [BELUM] | Backlog E-02..E-08 di MasterPlan; fokus fondasi data dulu |
| Presensi, Jurnal mengajar | [BELUM] | Setelah penugasan stabil |

## 4. Registri Teknis (perbarui setiap perubahan)

**Migrasi (urut, aditif, idempoten):** `090000` enums; `090100` core reference; `090200` academic structure; `090300` identity/auth; `090400` import dan audit; `090500` helpers dan RLS; `090600` RPC auth; `090700` import_apply; `090800` import_rollback; `090900` security_overview; `091000` normalisasi login (trim); `100000` manajemen akun B-12; `100500` identitas sekolah; `110000` periode login, generator akun, wali kelas; `120000` email belajar + ekskul; `130000` validasi email belajar; `20261202100000` grant DML tabel baru; `20261202100100` default privileges; `20261202110000`/`20261202120000` validasi email longgar; `20261202130000` ruang/foto/presence; `20261202140000` fix presence login; `20261202150000` koreksi tanggal TP; `20261202160000` LJO events/jadwal/peserta/kunci; `20261202170000` LJO siswa/draf/submit/susulan; `20261202180000` perketat akses LJO; `20261202190000` hasil guru/walas + PH/PTS guru; `20261202200000` guard mapel PH/PTS; `20261202210000` nomor peserta `YY-GGGG-KKK-T` + renumber; `20261202220000` ruang/no meja-kursi otomatis; `20261202230000` analisis butir + reset jawaban; `20261202240000` mapel agama sesuai agama peserta; `20261203090000` email guru + monitoring + rekap; `20261203091000` batas foto 2 MB; `20261204090000` kunci dianulir + skor ulang + pembuat + matriks; `20261204091000` wali kelas Rombel; `20261207090000` impor jadwal mapel; `20261208090000` KKM/remedial + hasil publik; `20261208091000` pertahankan KKM saat impor; `20261208092000` percepat izin hasil; `20261208093000` percepat rekap; `20261208094000` mapel terjadwal di hasil publik; `20261208095000` pemisah kunci `|`; `20261208096000` RLS daftar siswa cepat; `20261208097000` RPC publik sLJO; `20261208098000` impor hasil LJO alternatif; `20261208099000` token E jawaban kosong. Terpasang di online: semua **48**.

**Fungsi backend utama:** `resolve_login_identifier`, `current_user_context`, `import_apply`, `import_rollback`, `security_overview`, helper RLS (`is_homeroom_of`, `teaches_classroom`, dll), `admin_create_account` dkk., `login_period_options`, `admin_set_homeroom`, `admin_generate_person_accounts`, `slugify_username`, `admin_import_learning_emails`, `learning_email_check`, `ekskul_*`/`is_ekskul_pembina`, `is_walas_of_student`, `student_cohort_code`, `student_photo_context`, `save_student_photo`, `delete_student_photo`, `touch_presence`, `log_auth_event`, `monitoring_presence`, `assessment_*` (event/subject/peserta/kartu/hasil), `can_manage_assessment_event`, `ljo_*` (overview/paper/draf/submit/hasil/susulan).

**Halaman:** Dashboard, Login (pilih TP/Semester/Email), data referensi (`DataPage`/`dataConfigs.tsx`, pagination), `RombelPage.tsx` (modal wali/anggota/pembelajaran/ruang), `RoomsPage.tsx` (CRUD ruang), `MonitoringPage.tsx` (presence/menu aktif), `AssessmentPage.tsx` (Kegiatan Penilaian LJO Fase B + PH/PTS guru + tab Hasil), `LjoPage.tsx` (LJO siswa Fase C), `ResultsTab.tsx` (hasil Guru/Walas Fase D), `EmailBelajarPage.tsx`, `EkskulPage.tsx` (pembina/anggota/Copy/Excel/Import), Import Wizard dan Riwayat, `UsersPage.tsx` (tab, profil, generator), `ProfilePage.tsx`, `AppearancePage.tsx` (tema), Audit, Keamanan.

**Sumber kebenaran wali kelas:** `teaching_assignments.is_homeroom` (dipakai RLS dan `current_user_context`).

## 5. Masalah dan Risiko Terbuka

| # | Masalah | Tindakan |
|---|---|---|
| 1 | E2E lokal belum dijalankan setelah migrasi `091000` | Pemilik menjalankan dengan Docker; kirim jumlah PASS/FAIL |
| 2 | `main` (`1ed0533`) tertinggal dari `tahap-b`; merge memicu deploy | Merge hanya bila build lulus dan fitur teruji |
| 3 | Auto-commit editor menghasilkan pesan tidak deskriptif (`A`, `c`, `Update ...`) | Pakai branch kerja; agen menulis pesan jelas |
| 4 | Hapus rombel (`delete`) dapat berdampak ke anggota lewat cascade | Verifikasi perilaku FK; cegah hapus bila ada anggota/penugasan |
| 5 | NISN dan anggota rombel di sumber belum lengkap | Minta ekspor ulang dan file Anggota Rombel |
| 6 | Jendela rollback 7 hari kalender belum disetujui sekolah | Minta keputusan resmi |
| 7 | Identitas login yang hanya beda spasi bisa bentrok di migrasi produksi | Cek duplikat sebelum `db push` produksi |
| 8 | Bundle lebih dari 900 kB (xlsx) | Code-splitting (prioritas rendah) |
| 9 | Akun uji `@staging.sekolah.local` harus dinonaktifkan sebelum produksi | Checklist produksi |

## 6. Protokol Agen (wajib)

**Awal sesi:** baca file ini, `git log -10`, `git status`; sebutkan tahap aktif dan butir berikutnya.

**Siklus per fitur:** rencana singkat -> implementasi kecil -> `npm run typecheck` dan `npm run build` -> uji (E2E lokal/browser) -> perbarui `MASTERPLAN.md`, `PROJECT_STATUS.md`, `FEATURE_MATRIX.md`, `DATABASE_STATUS.md`, `CHANGELOG.md` -> commit dengan pesan jelas -> push ke branch kerja -> cek fitur sebelumnya tidak rusak.

**Otomatis (tanpa menunggu persetujuan):** perubahan frontend, migrasi aditif ditulis sebagai berkas, commit dan push ke branch kerja, pembaruan dokumen.

**Wajib minta persetujuan:** data sensitif (password, kunci, NIK, KK, alamat, kontak, orang tua); pembuatan akun nyata massal; reset password; perintah yang menghapus atau menimpa data; import data produksi; menerapkan migrasi ke database online; menjalankan `seed.sql` atau E2E terhadap online (jangan set `E2E_ALLOW_REMOTE=1`); merge ke `main` bila build atau uji gagal.

**Keamanan tetap:** service role key tidak boleh ada di frontend, repo, atau log; RLS adalah sumber kebenaran dan setiap fitur tulis butuh policy serta uji peran tak berwenang; kredensial hanya di berkas gitignored; jangan commit `.env*` atau `.test-accounts.local`; jangan hapus data historis.

**Format laporan:** tahap, pekerjaan, berkas diubah, tabel/fungsi, hasil uji (output nyata), masalah, risiko, keputusan untuk pemilik, langkah berikutnya. Status: BELUM DIMULAI / SEDANG DIKERJAKAN / SELESAI / PERLU PERBAIKAN / MENUNGGU PERSETUJUAN.

## 7. Kriteria Selesai Tahap

- **Tahap 1 dan 2 (penutupan):** E2E lokal lulus pasca-`091000`; login 4 peran lulus di browser staging; import produksi diuji di salinan.
- **Tahap 3:** Guru dan Siswa login di browser; rombel terisi dengan anggota; penugasan guru dan wali kelas berfungsi; RLS terbukti (guru hanya kelasnya, siswa hanya dirinya); Operator mengelola lewat UI tanpa SQL.
- **Tahap 4 dan seterusnya:** setiap tahap wajib punya tujuan, ruang lingkup, tabel, UI, hak akses, uji, dokumentasi, dan kriteria selesai yang ditulis di bagian ini sebelum dikerjakan.

## 8. Checklist Menuju Produksi

- [ ] Putuskan target Supabase (proyek sama atau baru; baru: ikuti `CLONE_GUIDE.md`)
- [ ] E2E lokal lulus; login 4 peran lulus di browser
- [ ] Nonaktifkan akun uji, hapus `.test-accounts.local`
- [ ] Jangan jalankan `seed.sql` di produksi
- [ ] Buat akun nyata dengan identitas tanpa spasi, password acak, wajib ganti password
- [ ] Ganti label STAGING di workflow dan UI
- [ ] Cadangan database dan prosedur restore teruji
- [ ] Persetujuan sekolah: kebijakan rollback dan data pribadi

## 9. Log Pembaruan

| Tanggal | Perubahan | Oleh |
|---|---|---|
| 2026-12-01 | Dokumen dibuat dari audit repo: Tahap 0 selesai; Tahap 1-2 sebagian teruji; Tahap 3 berjalan di `tahap-b` | Asisten |
| 2026-12-01 | B-12: manajemen akun real (RPC + UI), 13 migrasi, sekolah SMPN 2 Karawang Barat; E2E 75 PASS; 5 akun staging login OK | Asisten |
| 2026-12-01 | B-15..B-18: periode login, profil/menu, generator akun, modal Rombel & pagination; 14 migrasi; E2E 93 PASS; smoke test browser | Asisten |
| 2026-12-01 | B-19: Ubah Tampilan (aksen, ukuran teks, kerapatan, terang/gelap); tanpa migrasi; smoke test | Asisten |
| 2026-12-01 | B-20..B-22: Email Belajar, fondasi Ekskul + Pembina, generator pilih semua; E2E 106 PASS; 15 migrasi; 9 ekskul staging | Asisten |
| 2026-12-01 | Validasi email belajar (domain/nama/NIPD), format file sekolah, fetchAll 1.000+ baris; import 1.281 email staging; E2E 109 PASS | Asisten |
| 2026-12-02 | Hotfix permission denied tabel baru: grant DML + default privileges; SELECT/DELETE OK; 18 migrasi | Asisten |
| 2026-12-02 | B-23: total akun 1.333, Peserta Didik kelas/filter/sort/export, Rombel guru, email longgar; 20 migrasi | Asisten |
| 2026-12-02 | B-24: Email NIPD >1.000, kelas/filter/sort/export; Pembelajaran/Mapel filter-sort-export; Rombel tingkat; modal resizable | Asisten |
| 2026-12-02 | Fase A: Data Ruang, Foto Profil (bucket privat), Monitoring Pengguna; 23 migrasi, 23 tabel, 45 policy, 64 fungsi; E2E 120 PASS; rancangan LJO 4.5 | Asisten |
| 2026-12-02 | LJO Fase B: Kegiatan Penilaian, jadwal mapel, kunci admin-only, peserta/No. Peserta/ruang, kartu; 24 migrasi, 29 tabel, 56 policy, 76 fungsi; E2E 132 PASS | Asisten |
| 2026-12-02 | LJO Fase C: `/ljo` siswa, 4 halaman, draf, review, submit + skor, read-only, rekap, kartu, esai/survey, susulan; 25 migrasi, 82 fungsi; E2E 148 PASS | Asisten |
| 2026-12-02 | Perketat akses LJO: guru hanya kelas/mapel yang diampu, kartu peserta & jawaban difilter; 26 migrasi, 84 fungsi; E2E 149 PASS | Asisten |
| 2026-12-02 | LJO Fase D: hasil Guru/Walas, filter mapel/kelas, rekap/export, guru buat PH/PTS kelasnya; 27 migrasi, 86 fungsi; E2E 160 PASS | Asisten |
| 2026-12-02 | Guard mapel PH/PTS guru: hanya mapel yang diampu + filter UI; 28 migrasi, 87 fungsi; E2E 160 PASS | Asisten |
| 2026-12-02 | Nomor peserta `YY-GGGG-KKK-T` + renumber PSAS 1.286, hapus filter periode, Uji Coba LJO 1; 29 migrasi, 88 fungsi; E2E 161 PASS | Asisten |
| 2026-12-02 | Impor Ruang, ruang/no meja-kursi otomatis, impor peserta lengkap; 30 migrasi, 89 fungsi; E2E 165 PASS | Asisten |
| 2026-12-02 | Hasil Penilaian jadi tab, filter/sort Peserta & Kartu, foto preview, cetak 12/A4, export tiap tab | Asisten |
| 2026-12-02 | Analisis Butir Soal (P/D/validitas/KR-20/pengecoh) + reset jawaban; 31 migrasi, 91 fungsi; E2E 173 PASS | Asisten |
| 2026-12-02 | Mapel agama sesuai agama peserta (PAIDBP hanya Muslim); 32 migrasi, 93 fungsi; E2E 184 PASS | Asisten |
| 2026-12-03 | Foto peserta + filter/JK, monitoring perangkat, email guru (39), tab Rekap; 34 migrasi, 98 fungsi; E2E 189 PASS | Asisten |
| 2026-12-04 | Kunci dianulir + skor ulang, filter Tingkat, sort semua kolom, pivot, pembuat, foto guru; 36 migrasi, 102 fungsi; E2E 196 PASS | Asisten |
| 2026-12-07 | Import Jadwal Mapel Excel/CSV; 37 migrasi, 103 fungsi; E2E 200 PASS | Asisten |
| 2026-12-08 | KKM/remedial, download standarisasi, hasil publik, pivot 3 tabel; 38 migrasi, 105 fungsi; E2E 200 PASS | Asisten |
| 2026-12-02 | LJO Fase E selesai: build/typecheck, E2E 160 PASS, dokumentasi, migrasi 28 terpasang, deploy `fa85b84` sukses | Asisten |
