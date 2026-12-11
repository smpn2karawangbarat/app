# FEATURE MATRIX — Tahap 1

**Tanggal:** 2026-12-01
**Legenda status:** ✅ Berfungsi & teruji · 🟡 Baca-saja / terbatas · 🧪 Dummy-tested · ⏸️ Dalam Pengembangan · 🚫 Tidak tersedia

> Tidak ada fitur yang ditandai ✅ tanpa pengujian. Item ⏸️ sengaja diberi label
> "Dalam Pengembangan" di aplikasi.

---

## 1. Fondasi & UI

| Fitur | Status | Peran | Rute | Bukti / Catatan |
|---|---|---|---|---|
| Login username + pilih TP/Semester | ✅ | Semua | `/login` | Sekolah read-only, TP & semester dari `login_period_options`; periode tampil di header |
| Logout | ✅ | Semua | header | Browser |
| Dashboard per peran | ✅ | Semua | `/` | Admin/Guru/Siswa diuji |
| Sidebar berkelompok + ikon | ✅ | Semua | — | `src/navigation.ts` |
| Header + menu pengguna | ✅ | Semua | — | Periode kerja; menu Profil, Ubah Tampilan, Info Aplikasi, Keluar |
| Modal resizable (drag) | ✅ | Semua | — | `Modal.tsx`: resize both, overflow auto, maks 95vw/90vh |
| Label "Dalam Pengembangan" | ✅ | Semua | rute WIP | `WipPage.tsx` |
| Guard rute berbasis role | ✅ | Semua | — | `src/App.tsx`; siswa ditolak di `/sekolah` |
| Responsif (mobile/desktop) | ✅ | Semua | — | Tailwind breakpoint |
| Halaman 404 | ✅ | Semua | `*` | `App.tsx` |

---

## 2. Data Referensi

| Fitur | Status | Peran | Rute | Tabel | Catatan |
|---|---|---|---|---|---|
| Profil Sekolah (baca) | 🟡 | SuperAdmin, Operator, Kepala Sekolah | `/sekolah` | `schools` | Edit belum ada |
| Tahun Pelajaran (baca) | 🟡 | Staf | `/tahun-pelajaran` | `academic_years`, `semesters` | Edit belum ada |
| Guru / PTK (baca) | 🟡 | Staf, Guru, Wali Kelas | `/guru` | `teachers` | Guru melihat sesuai kewenangan |
| Peserta Didik | ✅ | Staf, Guru, Wali Kelas | `/siswa` | `students`, `class_memberships`, `classrooms`, `student_photos` | Kolom Kelas, filter kelas, sort Nama/Kelas AZ-ZA, pagination, Copy/Excel/PDF/Print; klik nama → foto profil |
| Rombel & Anggota | ✅ | Staf, Guru, Wali Kelas | `/rombel` | `classrooms`, `class_memberships`, `teaching_assignments`, `rooms` | Filter Tingkat (bukan TP); sort Rombel/Tingkat/Wali; Copy/Excel/PDF/Print; guru hanya kelas diampu; kolom + aksi Ruang |
| Ruang | ✅ | Admin/Operator (tulis), staf (baca) | `/ruang` | `rooms`, `classrooms.room_id` | CRUD + **Impor CSV/XLSX + template**; dipakai Rombel & peserta LJO; Copy/Excel/PDF/Print |
| Mata Pelajaran | ✅ | Staf | `/mapel` | `subjects` | Sort Kode/Nama Mapel; Copy/Excel/PDF/Print |
| Pembelajaran | ✅ | Staf, Guru, Wali Kelas | `/pembelajaran` | `teaching_assignments` | Filter Kelas/Mapel/Guru; sort Kelas/Mapel/Kode/Guru; Copy/Excel/PDF/Print |
| CRUD manual data referensi | ⏸️ | Admin/Operator | — | — | Gunakan import sementara |

---

## 3. Import Dapodik

| Fitur | Status | Peran | Rute | Tabel | Catatan |
|---|---|---|---|---|---|
| Wizard 3 langkah | ✅ | SuperAdmin, Operator | `/import` | `dapodik_imports` | Unggah → petakan → hasil |
| Upload XLSX/XLS/CSV | ✅ | SuperAdmin, Operator | `/import` | — | `src/lib/import-parser.ts` |
| Deteksi header otomatis | ✅ | SuperAdmin, Operator | `/import` | — | Berdasarkan alias kolom |
| Pemetaan kolom otomatis/manual | ✅ | SuperAdmin, Operator | `/import` | — | — |
| Pratinjau data | ✅ | SuperAdmin, Operator | `/import` | — | 5 baris, semua header |
| Validasi tipe & wajib | ✅ | SuperAdmin, Operator | `/import` | — | Error memblokir apply |
| Deteksi duplikat dalam file | ✅ | SuperAdmin, Operator | `/import` | — | Peringatan |
| Tolak file sukses yang sama | ✅ | SuperAdmin, Operator | `/import` | `dapodik_imports` | SHA-256 + unique parsial |
| Filter kolom sensitif | ✅ | SuperAdmin, Operator | `/import` | — | Tidak dipetakan |
| Import atomik | ✅ | SuperAdmin, Operator | `/import` | semua entitas | Gagal = rollback total |
| Import 8 entitas | ✅ | SuperAdmin, Operator | `/import` | 8 tabel | E2E |
| Muat data dummy | ✅ | SuperAdmin, Operator | `/import` | — | Untuk uji mekanisme |
| Unduh template XLSX | ✅ | SuperAdmin, Operator | `/import` | — | Per entitas |
| Riwayat import | ✅ | SuperAdmin, Operator | `/import/riwayat` | `dapodik_imports`, `import_issues` | Filter/urutan waktu |
| Rollback 7 hari kalender | ✅ | SuperAdmin, Operator | `/import/riwayat` | semua entitas | Before-image dipulihkan |
| Laporan issue per baris | ✅ | SuperAdmin, Operator | `/import/riwayat` | `import_issues` | — |
| Backup file asli | 🟡 | — | — | `summary`, `backup jsonb` | Hash + before-image; file fisik tidak disimpan |
| Import produksi nyata | ⏸️ | Operator | — | — | Menunggu file valid & persetujuan |

---

## 4. Sistem & Keamanan

| Fitur | Status | Peran | Rute | Tabel/Fungsi | Catatan |
|---|---|---|---|---|---|
| Pengguna & Role (CRUD) | ✅ | SuperAdmin | `/sistem/pengguna` | `users`, `user_roles`, `user_identities` | Total 1.333 akun (bukan 1.000); tabs; modal Profil; CRUD/role/aktif/hapus/tautkan; pagination |
| Generator akun Guru/Siswa | ✅ | SuperAdmin | `/sistem/pengguna` | `teachers`, `students`, `auth.users` (via RPC) | Pilih semua hasil, pagination **Semua**, username NIP/NUPTK/NIPD/NISN, password batch, chunk 50 + progress, salin CSV |
| Email Belajar siswa | ✅ | Admin/Operator | `/email-belajar` | `student_learning_emails`, `user_identities`, `class_memberships` | Kelas, filter kelas, sort Nama/Kelas; Copy/Excel/PDF/Print; validasi 2+ token valid, 1 warning, 0 ditolak; NIPD di atas 1.000 kini terbaca |
| Profil Saya | ✅ | Semua | `/profil` | `users`, `user_identities`, `teachers`, `students` | Identitas login, data tertaut, periode kerja |
| Ubah Tampilan | ✅ | Semua | `/pengaturan/tampilan` | localStorage | 7 aksen, ukuran teks, kerapatan, mode terang/gelap/sistem; reset default |
| Audit log (baca) | 🟡 | SuperAdmin, Kepala Sekolah | `/sistem/audit` | `audit_logs` | Aksi import/rollback |
| Monitoring Pengguna | ✅ | Admin/Operator/Kepsek; Guru/Walas terbatas | `/sistem/monitoring` | `user_presence`, `user_login_events` | Online/offline, menu aktif, login terakhir; heartbeat saat pindah menu + 60 detik; Copy/Excel/PDF/Print |
| Foto Profil siswa | ✅ | Walas kelas / Admin/Operator (tulis); staf & siswa terkait (baca) | `/siswa` (modal) | `student_photos`, bucket privat `student-photos` | JPG/JPEG/PNG maks 1 MB; folder `<cohort>/photo-profil/<nisn-nipd>.<ext>`; auto-detect file lama; signed URL |
| Ringkasan keamanan & RLS | ✅ | SuperAdmin | `/sistem/keamanan` | `security_overview()` | 16 tabel, 29 policy |
| RLS semua tabel | ✅ | — | — | 16 tabel | E2E |
| Isolasi antar sekolah | ✅ | — | — | semua | E2E tenant kedua |
| CRUD pengguna + generator | ✅ | SuperAdmin | `/sistem/pengguna` | `users`, `auth.users` (via RPC) | E2E B-12 + generator; tanpa service role di browser |
| Reset password | 🟡 | SuperAdmin; mandiri belum | `/sistem/pengguna` | `auth.users` (via RPC) | Reset oleh SuperAdmin selesai; self-service belum |
| Trigger audit semua DML | ⏸️ | — | — | `audit_logs` | Baru import/rollback |

---

## 5. Modul Ditunda (berlabel "Dalam Pengembangan")

| Modul | Status | Peran | Rute | Catatan |
|---|---|---|---|---|
| Penilaian / LJO | ✅ | Admin/Operator (tulis); Kepala Sekolah (baca); Guru/Walas (hasil + PH/PTS); Siswa (kerjakan) | `/akademik/penilaian`, `/ljo` | `assessment_*` | Tab Jadwal/Peserta/Kartu/Hasil/Rekap/Analisis; Fase B–D + analisis + mapel agama + rekap selesai |
| Jurnal Mengajar | ⏸️ | Staf, Guru, Wali Kelas | `/akademik/jurnal` | — |
| Presensi | ⏸️ | Staf, Guru, Wali Kelas | `/akademik/presensi` | — |
| CBT / Ujian | ⏸️ | Staf, Guru | `/akademik/cbt` | Digabung ke rencana LJO (**Kegiatan Penilaian**) |
| Ekstrakurikuler | ✅ | Staf, Guru, Wali Kelas | `/kesiswaan/ekskul` | `extracurriculars`, `extracurricular_members` | Fondasi: ekskul, pembina, anggota, Copy/Excel/Import |
| Jurnal/Absensi/Nilai Ekskul | ⏸️ | Pembina Ekskul | — | — | Direncanakan di MasterPlan (E-02..E-08) |
| Prestasi | ⏸️ | Staf, Guru, Wali Kelas | `/kesiswaan/prestasi` | — |
| Bimbingan Konseling | ⏸️ | Staf, Guru, Wali Kelas | `/kesiswaan/bk` | — |
| Materi & Tugas | ⏸️ | Semua | `/lms/materi` | — |
| Bank Soal | ⏸️ | Staf, Guru | `/lms/bank-soal` | — |
| Rekap Akademik | ⏸️ | Staf | `/laporan/akademik` | — |
| Ekspor e-Rapor | ⏸️ | Staf, Guru | `/laporan/erapor` | Hanya format ekspor/impor (Option A) |
| Local Sync Agent | 🚫 | — | — | Di luar Tahap 1 |
| API langsung Dapodik/e-Rapor | 🚫 | — | — | Di luar Tahap 1 |
| Aplikasi mobile | 🚫 | — | — | Ditunda |

---

## 6. Matriks Peran vs Modul

| Modul | SuperAdmin | Operator | Kepala Sekolah | Guru | Wali Kelas | Siswa |
|---|---|---|---|---|---|---|
| Dashboard | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |
| Data Referensi | ✅ | ✅ | ✅ baca | ✅ terbatas | ✅ terbatas | 🚫 |
| Import Wizard | ✅ | ✅ | 🚫 | 🚫 | 🚫 | 🚫 |
| Riwayat Import | ✅ | ✅ | 🚫 | 🚫 | 🚫 | 🚫 |
| Pengguna & Role | ✅ | 🚫 | 🚫 | 🚫 | 🚫 | 🚫 |
| Monitoring Pengguna | ✅ | ✅ | ✅ | ✅ terbatas | ✅ terbatas | 🚫 |
| Kegiatan Penilaian | ✅ | ✅ | ✅ baca | ✅ baca | ✅ baca | 🚫 |
| LJO | 🚫 | 🚫 | 🚫 | 🚫 | 🚫 | ✅ |
| Hasil Penilaian | ✅ | ✅ | ✅ | ✅ terbatas | ✅ kelasnya | 🚫 |
| Rekap dan Laporan | ✅ | ✅ | ✅ | ✅ terbatas | ✅ kelasnya | 🚫 |
| Analisis Soal | ✅ | ✅ | ✅ | ✅ mapel/kelas | ✅ kelasnya | 🚫 |
| Email Belajar Guru | ✅ | ✅ | ✅ baca | ✅ baca | ✅ baca | 🚫 |
| Mapel agama sesuai agama | ✅ | ✅ | ✅ baca | ✅ baca | ✅ baca | ✅ otomatis |
| PH/PTS oleh guru | ✅ | ✅ | 🚫 | ✅ kelasnya | ✅ kelasnya | 🚫 |
| Ruang | ✅ | ✅ | ✅ baca | ✅ baca | ✅ baca | 🚫 |
| Foto Profil | ✅ | ✅ | ✅ baca | ✅ baca | ✅ tulis kelasnya | ✅ baca diri |
| Audit Log | ✅ | 🚫 | ✅ | 🚫 | 🚫 | 🚫 |
| Keamanan & RLS | ✅ | 🚫 | 🚫 | 🚫 | 🚫 | 🚫 |
| Modul WIP | sesuai rute | sesuai rute | sesuai rute | sesuai rute | sesuai rute | sebagian |

Catatan: "✅ terbatas" berarti RLS membatasi baris (guru hanya kelas diampu; wali kelas kelas tanggung jawabnya).

---

## 7. Pemetaan Fitur → Berkas → Tabel → Fungsi

| Fitur | Berkas utama | Tabel | Fungsi backend |
|---|---|---|---|
| Login | `src/pages/LoginPage.tsx`, `src/context/AuthContext.tsx` | `users`, `user_identities`, `user_roles` | `resolve_login_identifier`, `current_user_context` |
| Dashboard | `src/pages/DashboardPage.tsx` | `teachers`, `students`, `classrooms`, `subjects`, `teaching_assignments`, `dapodik_imports` | helper RLS |
| Data referensi | `src/pages/DataPage.tsx`, `src/pages/dataConfigs.tsx` | 7 tabel referensi | helper RLS |
| Peserta Didik | `src/pages/SiswaPage.tsx` | `students`, `class_memberships`, `classrooms`, `student_photos` | helper RLS, `student_photo_context`, `save_student_photo`, `delete_student_photo` |
| Ruang | `src/pages/RoomsPage.tsx` | `rooms`, `classrooms.room_id` | RLS admin tulis |
| Monitoring | `src/pages/MonitoringPage.tsx`, `src/components/Layout.tsx` | `user_presence`, `user_login_events` | `touch_presence`, `log_auth_event`, `monitoring_presence` |
| Kegiatan Penilaian | `src/pages/AssessmentPage.tsx` | `assessment_events`, `assessment_subjects`, `assessment_answer_keys`, `assessment_participants`, `rooms` | `assessment_event_save/delete/overview`, `assessment_subject_save/delete/list`, `assessment_generate_participants`, `assessment_apply_room_seats`, `assessment_import_participant_numbers`, `assessment_participant_cards` |
| LJO siswa | `src/pages/LjoPage.tsx` | `assessment_participants`, `assessment_subjects`, `assessment_answers`, `assessment_answer_keys`, `assessment_makeups`, `assessment_pin_attempts` | `ljo_student_overview`, `ljo_get_paper` (PIN tanggal lahir), `ljo_save_answers`, `ljo_submit`, `ljo_results`, `assessment_verify_pin` |
| Susulan LJO | `src/pages/AssessmentPage.tsx`, `src/components/ResultsTab.tsx` | `assessment_makeups` | `ljo_open_makeup`, `assessment_makeup_all_status`, `assessment_set_makeup_all` |
| Hasil Penilaian | `src/components/ResultsTab.tsx` | `assessment_answers`, `assessment_participants`, `assessment_subjects`, `teaching_assignments` | `assessment_results_rows`, `ljo_reset_answer`, `assessment_makeup_all_status`, `assessment_set_makeup_all` |
| Analisis Soal | `src/components/AnalysisTab.tsx` | `assessment_analysis_runs`, `assessment_item_stats` | `assessment_item_analysis` |
| PH/PTS guru | `src/pages/AssessmentPage.tsx` | `assessment_events`, `assessment_subjects`, `assessment_participants` | `assessment_event_save`, `assessment_subject_save`, `assessment_generate_participants`, `can_manage_assessment_event` |
| Pembelajaran | `src/pages/PembelajaranPage.tsx` | `teaching_assignments`, `classrooms`, `subjects`, `teachers` | helper RLS |
| Mata Pelajaran | `src/pages/MapelPage.tsx` | `subjects` | helper RLS |
| Import | `src/pages/import/ImportWizard.tsx`, `src/lib/import-parser.ts`, `src/lib/import-config.ts` | semua entitas | `import_apply` |
| Riwayat/rollback | `src/pages/import/ImportHistoryPage.tsx` | `dapodik_imports`, `import_issues` | `import_rollback` |
| Pengguna & generator | `src/pages/systems/UsersPage.tsx` | `users`, `user_roles`, `user_identities`, `teachers`, `students`, `auth.users` | `admin_create_account`, `admin_update_account`, `admin_set_password`, `admin_set_account_active`, `admin_set_account_role`, `admin_delete_account`, `admin_link_account`, `admin_generate_person_accounts` |
| Periode login | `src/context/PeriodContext.tsx`, `src/pages/LoginPage.tsx` | `schools`, `academic_years`, `semesters` | `login_period_options` |
| Rombel & modal | `src/pages/RombelPage.tsx` | `classrooms`, `class_memberships`, `teaching_assignments`, `subjects` | `admin_set_homeroom` |
| Profil | `src/pages/ProfilePage.tsx` | `users`, `user_identities`, `teachers`, `students` | helper RLS |
| Ubah Tampilan | `src/pages/AppearancePage.tsx`, `src/context/ThemeContext.tsx`, `src/index.css`, `tailwind.config.js` | localStorage (tanpa tabel) | — |
| Email Belajar | `src/pages/EmailBelajarPage.tsx` | `student_learning_emails`, `user_identities`, `students` | `admin_import_learning_emails` |
| Ekstrakurikuler | `src/pages/EkskulPage.tsx` | `extracurriculars`, `extracurricular_members`, `students`, `teachers` | `ekskul_overview`, `ekskul_save`, `ekskul_delete`, `ekskul_members`, `ekskul_add_member`, `ekskul_remove_member`, `ekskul_clear_members`, `ekskul_import_members` |
| Audit | `SystemPages.tsx` | `audit_logs` | helper RLS |
| Keamanan | `SystemPages.tsx` | katalog `pg_class`/`pg_policies` | `security_overview` |
| Navigasi/guard | `src/navigation.ts`, `src/App.tsx`, `src/components/Layout.tsx` | — | — |

---

## 8. Status Tahap 2 — Deployment Online (selesai 2026-12-01)

**Status: `STAGING / UJI COBA TERBATAS`.** Status ✅ di atas adalah hasil uji lokal.
Fitur berikut diverifikasi pada URL online:

| Area | Status online | Catatan |
|---|---|---|
| Koneksi frontend → Supabase sekolah | ✅ Berfungsi | URL/key di `.env` (gitignored); build ke GitHub Pages |
| Skema database online | ✅ 20 migrasi diterapkan | 19 tabel, 39 policy RLS, 52 fungsi `public`; termasuk grant DML, default privileges, validasi email longgar |
| RLS online | ✅ Terverifikasi | `security_overview()`: 16 tabel RLS aktif, semua berpolicy |
| Login 5 akun online | ✅ Berhasil | superadmin, admin, operator, guru, siswa — `current_user_context` sesuai peran |
| Identitas sekolah online | ✅ Benar | `SMPN 2 Karawang Barat`, NPSN `20217931` |
| Manajemen akun online | ✅ Berfungsi | RPC B-12 + akun nyata; bukti di `scripts/provision-staging-accounts.mjs` |
| Periode login online | ✅ Berfungsi | `login_period_options`: 2026/2027 + 20261/20262 |
| Generator & wali kelas online | ✅ Tersedia | RPC `admin_generate_person_accounts`, `admin_set_homeroom`; generator pilih semua/opsi Semua; belum dijalankan massal |
| Email Belajar online | ✅ Tersedia | 1.283 email tersimpan; 2 strip + 1 dummy tanpa email; validasi longgar (nama tengah); grant DML terverifikasi |
| Ekstrakurikuler online | ✅ Tersedia | 9 ekskul + pembina; Basket 16 anggota; ekskul lain siap diimpor |
| Hosting / URL publik | ✅ Tersedia | GitHub Pages: `https://smpn2karawangbarat.github.io/app/` |
| Akun online | ✅ Nyata | Kredensial di `.test-accounts.local` (gitignored) |

**URL Deployment:** `https://smpn2karawangbarat.github.io/app/`

**Catatan rilis:** rilis **0.21.0** menambahkan **KKM & Remedial**, **Download Nilai
Apa adanya/Standarisasi** (syarat ≥90%), **hasil publik tanpa login** (11 mapel,
per tingkat, bisa di-iframe), **pivot Rekap 3 tabel**, dan perbaikan timeout hasil
Walas/Guru. Rilis 0.20.0 menambahkan Import Jadwal Mapel. Skema online:
**48 migrasi, 32 tabel, 62 policy, 117 fungsi**.
