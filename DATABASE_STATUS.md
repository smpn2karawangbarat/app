# DATABASE STATUS — Tahap 1

**Proyek:** SIM Sekolah (WebApp Digitalisasi Sekolah)
**Tanggal verifikasi:** 2026-12-14
**Database:** PostgreSQL 17 (Supabase lokal)
**Status:** **SIAP UNTUK PENGUJIAN IMPORT DATA SEKOLAH** — skema inti, RLS, audit, mesin import, serta Fase A (Ruang, Foto Profil, Monitoring) sudah dibuat dan diuji end-to-end.

---

## 1. Ringkasan

| Item | Nilai |
|---|---|
| Migrasi | **64 file** (50 lama + `20261211140000_makeup_all_perf2.sql` + 6 migrasi Fase 1 `20261213090000`-`20261213090500` + 3 migrasi Fase 2 `20261213100000`-`20261213110000` + 1 migrasi Fase 3 `20261213120000_biodata_rpc_and_regions.sql` + 1 migrasi Fase 4 `20261213130000_guardian_portal_rpc.sql` + 2 migrasi ekspansi `20261214020000_batch_reset_password.sql` & `20261214030000_biodata_category2_expansion.sql`) |
| Tabel `public` | **47** (33 lama + 14 tabel Fase 1; terukur di database lokal setelah `db reset`) |
| Fungsi `public` | **163** (124 lama + 4 Fase 2 + 21 Fase 3: 11 RPC pengaturan + 10 RPC biodata RBAC + 10 Fase 4: RPC portal orang tua + 1 batch reset password + 3 ekspansi Kategori 2) |
| RLS aktif | **47 / 47 tabel** (terukur di database lokal) |
| Policy RLS | **95** (terukur di database lokal setelah `db reset`; +1 `student_photos_select_ortu` untuk foto anak tertaut) |
| Storage bucket | **2** (terukur): `student-photos` (privat, JPG/JPEG/PNG, maks 2 MB) dan `school-assets` (privat, Fase 1.4; logo/stempel/TTD PNG) |
| Seed demo | 1 sekolah (**SMPN 2 Karawang Barat**, NPSN 20217931), 1 tahun, 2 semester, 3 rombel, 3 mapel, 3 guru, 6 siswa, 6 anggota rombel, 4 pembelajaran, 5 akun, **48 wilayah Karawang** (Fase 3) |
| Uji E2E | **282 lulus, 0 gagal** (lokal, setelah `db reset` dengan 61 migrasi Fase 1-3; Fase 2 +30 uji, Fase 3 +27 uji: settings/RBAC/workflow/audit) (`node scripts/test-e2e.mjs`) |
| Build frontend | `npm run typecheck` & `npm run build` lulus (Vite + TypeScript; bundle 1.42 MB) |

---

## 2. Daftar Migrasi

| File | Isi |
|---|---|
| `20261201090000_init_extensions_enums.sql` | `pgcrypto`, enum `app_role`, `gender_type`, `import_status`, `import_entity`, `identity_type`, trigger `set_updated_at()` |
| `20261201090100_core_reference.sql` | `schools`, `academic_years`, `semesters` + index + trigger |
| `20261201090200_academic_structure.sql` | `teachers`, `subjects`, `classrooms`, `students`, `class_memberships`, `teaching_assignments` + unique/partial index + trigger |
| `20261201090300_identity_auth.sql` | `users`, `user_identities`, `roles`, `user_roles`; FK guru/siswa ke user; seed 6 role |
| `20261201090400_import_audit.sql` | `dapodik_imports`, `import_issues`, `audit_logs`; index idempotensi file |
| `20261201090500_helpers_rls.sql` | Helper akses + RLS semua tabel |
| `20261201090600_rpc_auth.sql` | `normalize_name`, `resolve_login_identifier`, `current_user_context` |
| `20261201090700_import_apply.sql` | Helper JSON, `_import_guard`, `import_apply` untuk 8 entitas |
| `20261201090800_import_rollback.sql` | `import_rollback` dengan jendela 7 hari kalender |
| `20261201090900_security_overview.sql` | `security_overview()` untuk halaman Keamanan & RLS |
| `20261201091000_tahapA_login_normalize.sql` | Normalisasi pencarian login (trim/lower) |
| `20261201100000_account_management.sql` | **B-12**: `require_superadmin`, `admin_create_account`, `admin_update_account`, `admin_set_password`, `admin_set_account_active`, `admin_set_account_role`, `admin_delete_account`, `admin_link_account` + audit |
| `20261201100500_school_identity.sql` | Ganti sekolah placeholder menjadi SMPN 2 Karawang Barat (NPSN 20217931) |
| `20261201110000_accounts_periods_homeroom.sql` | `login_period_options`, `slugify_username`, `admin_set_homeroom`, `admin_generate_person_accounts`; penyiapan 2026/2027 + 20261/20262 |
| `20261201120000_email_ekskul_foundation.sql` | `student_learning_emails` + sinkronisasi identity; `extracurriculars` + `extracurricular_members` + RLS + RPC ekskul |
| `20261201130000_learning_email_validation.sql` | `learning_email_check` (domain `@smp.belajar.id`, nama/NIPD) + validasi import email |
| `20261202100000_grant_new_table_privileges.sql` | Grant DML `authenticated` untuk `student_learning_emails`, `extracurriculars`, `extracurricular_members` |
| `20261202100100_default_privileges.sql` | Default privileges tabel/sequence baru untuk `authenticated`/`service_role` |
| `20261202110000_learning_email_loose_validation.sql` | Validasi email longgar: token mana pun cocok, nama file beda jadi warning |
| `20261202120000_learning_email_score_tuning.sql` | Skor akhir: 2+ token cocok valid, 1 token warning, 0 token ditolak |
| `20261202130000_rooms_photos_presence.sql` | **Fase A**: `rooms`, `classrooms.room_id`, `student_photos`, bucket privat `student-photos` + policy Storage, `user_presence`, `user_login_events`, helper cohort/walas/presence, RPC foto & monitoring |
| `20261202140000_fix_presence_login.sql` | Event login tidak lagi menimpa `current_path/current_label` (heartbeat yang mengisi) |
| `20261202150000_fix_academic_year_dates.sql` | Koreksi tanggal 2026/2027 ke `2026-07-01`–`2027-06-30`; semester 20261/20262; cohort foto benar |
| `20261202160000_assessment_core.sql` | **LJO Fase B**: `assessment_events`, `assessment_subjects`, `assessment_answer_keys`, `assessment_participants`, `assessment_answers`, `assessment_makeups` + RLS/RPC |
| `20261202170000_ljo_student.sql` | **LJO Fase C**: `ljo_student_overview`, `ljo_get_paper`, `ljo_save_answers`, `ljo_submit`, `ljo_results`, `ljo_open_makeup` |
| `20261202180000_ljo_access_tightening.sql` | Perketat akses: guru hanya peserta/answer mapel & kelas yang diampu; kartu peserta difilter; susulan hanya kelas sendiri |
| `20261202190000_ljo_results_teacher.sql` | **LJO Fase D**: `can_manage_assessment_event`, guru boleh PH/PTS kelasnya, `assessment_results_rows` |
| `20261202200000_assessment_subject_guard.sql` | Trigger guard: guru hanya boleh menambah mapel yang diampu pada kelas PH/PTS |
| `20261202210000_participant_numbering.sql` | Format nomor peserta `YY-GGGG-KKK-T` + `assessment_renumber_participants` |
| `20261202220000_room_seat_generation.sql` | Ruang dari Rombel + no. meja/kursi otomatis + impor peserta lengkap |
| `20261202230000_item_analysis.sql` | Analisis butir soal (`assessment_analysis_runs`, `assessment_item_stats`) + `ljo_reset_answer` |
| `20261202240000_religion_subject_eligibility.sql` | `subjects.religion`, `normalize_religion`, `subject_applies_to_student`, filter mapel agama di LJO & hasil |
| `20261203090000_teacher_emails_monitoring_recap.sql` | `teacher_learning_emails`, impor email guru, `monitoring_presence` + user agent, `assessment_recap` |
| `20261203091000_photo_limit_2mb.sql` | Batas foto profil 2 MB (bucket + `save_student_photo`) |
| `20261204090000_annulled_key_creator_photo_matrix.sql` | Kunci `-` dianulir, `assessment_recompute_scores`, pembuat kegiatan, foto guru, matriks rekap |
| `20261204091000_classroom_homerooms_rpc.sql` | `classroom_homerooms` untuk nama wali kelas di Rombel |
| `20261207090000_assessment_import_subjects.sql` | `assessment_import_subjects` — impor jadwal mapel idempoten |
| `20261208090000_kkm_remedial_public_results.sql` | KKM, remedial, publikasi hasil, `public_assessment_results` |
| `20261208091000_subject_save_preserve_kkm.sql` | Pertahankan KKM saat jadwal disimpan tanpa field `kkm` |
| `20261208092000_results_visibility_fast.sql` | Percepat izin hasil per baris (satu `EXISTS`, tanpa fungsi berlapis) |
| `20261208093000_recap_visibility_fast.sql` | Percepat `assessment_recap` + `can_view_assessment_answer` |
| `20261208094000_public_scheduled_subjects.sql` | Hasil publik menandai mapel yang dijadwalkan per tingkat |
| `20261208095000_answer_key_pipe_delimiter.sql` | Normalisasi pemisah `|` pada kunci jawaban menjadi koma |
| `20261208096000_students_rls_fast.sql` | RLS daftar siswa lebih cepat (`my_student_ids`, policy tulis dipecah) |
| `20261208097000_sljo_public.sql` | RPC publik sLJO berbagi `assessment_answers` dengan aplikasi |
| `20261208098000_import_ljo_results.sql` | Impor hasil LJO alternatif (CSV/Sheets) + validasi & skor otomatis |
| `20261208099000_import_ljo_allow_e.sql` | Terima token E sebagai jawaban kosong pada impor |
| `20261211120000_makeup_all_and_pin.sql` | PIN tanggal lahir LJO/sLJO (5 percobaan, kunci 5 menit) + susulan semua mapel setelah jadwal terakhir (`assessment_pin_attempts`, `assessment_verify_pin`, `sljo_check_pin`, `assessment_makeup_all_status`, `assessment_set_makeup_all`) |
| `20261211130000_makeup_all_perf.sql` | Percepat `assessment_set_makeup_all` (join langsung + CTE, tanpa `subject_applies_to_student` per baris) agar tidak kena statement timeout; policy baca `assessment_pin_attempts` untuk admin sekolah |
| `20261211140000_makeup_all_perf2.sql` | Penyusulan perf kedua `assessment_set_makeup_all`: CTE `submitted` + LEFT JOIN dari 0050 di-inline planner menjadi anti-join lambat (tetap kena timeout 8 detik); diganti `NOT EXISTS` pada unique index `assessment_answers(assessment_subject_id, student_id)`. |
| `20261213090000_ortu_enum_role.sql` | Fase 1.0: nilai enum `app_role` `orang_tua` |
| `20261213090100_sync_core.sql` | Fase 1.1: `dapodik_sync_runs`, `dapodik_id_map` + RLS |
| `20261213090200_profile_biodata.sql` | Fase 1.2: `profile_field_values`, `profile_compare_status`, `student_guardians`, `biodata_supplements` + RLS |
| `20261213090300_field_lock_trigger.sql` | Fase 1.3: trigger `students_lock_category1` (kunci kolom Kategori 1 kecuali sinkron/definer) |
| `20261213090400_biodata_workflow.sql` | Fase 1.4: `kepala_sekolah_periode`, `biodata_periods`, `biodata_status`, `biodata_print_settings`, `region_reference`, bucket `school-assets` |
| `20261213090500_guardian_accounts.sql` | Fase 1.5: seed role `orang_tua`, `guardian_accounts`, `guardian_student_links`, `guardian_link_codes`, `is_guardian_of`, `my_children` |
| `20261213100000_sync_category2_fields.sql` | Fase 2.0: perluasan `field_key` Kategori 2 ortu/wali, `student_guardians.is_alive`, `biodata_supplements.has_guardian` |
| `20261213100100_sync_rpc_student.sql` | Fase 2.2-2.3: RPC `dapodik_sync_preview` & `dapodik_sync_apply` (Peserta Didik) |
| `20261213110000_sync_compare_rpc.sql` | Fase 2.6: RPC `dapodik_compare_rows` & `dapodik_compare_resolve` |
| `20261213120000_biodata_rpc_and_regions.sql` | Fase 3: `biodata_supplements.dusun`, seed 43 wilayah Karawang (Perda 16/2023), 11 RPC pengaturan (`biodata_settings_get`, `biodata_period_upsert`, `biodata_print_settings_save`, `biodata_kepsek_save/delete`, `biodata_region_upsert/delete`), 10 RPC biodata RBAC (`biodata_list`, `biodata_detail`, `biodata_batch_print_data`, `biodata_save_student/guardian`, `biodata_submit`, `biodata_validate`, `biodata_finalize`, `biodata_unlock`), policy baca foto untuk orang tua tertaut |
| `20261213130000_guardian_portal_rpc.sql` | Fase 4: 10 RPC portal orang tua (`guardian_generate_accounts`, `guardian_reset_password`, `guardian_list_accounts`, `guardian_create_link_code`, `guardian_redeem_link_code`, `guardian_set_active`, `parent_children_overview`, `parent_child_profile`, `parent_child_biodata`, `parent_child_assessment_results`) |
| `20261214020000_batch_reset_password.sql` | Blok B2: RPC `admin_batch_reset_password(user_ids[], password)` untuk batch reset Guru/Siswa/Orang Tua (maks 100 akun/batch, tolak admin/superadmin, audit per akun) |
| `20261214030000_biodata_category2_expansion.sql` | Blok C: 7 field Kategori 2 baru (`admitted_date`, `admitted_class`, `dusun`, `jenis_tinggal`, `kode_pos`, `alat_transportasi`, `jenis_pendaftaran`), `CREATE OR REPLACE` untuk `dapodik_compare_rows`, `biodata_save_student`, `dapodik_sync_preview`, `dapodik_sync_apply`, RPC `dapodik_import_kelengkapan_biodata` untuk import manual Excel Kelengkapan-Biodata, helper `_biodata_sync_compare_status` |

Semua migrasi bersifat **idempotent-safe** pada objek utama (`if not exists`, `create or replace`) dan dapat dijalankan ulang dari database kosong dengan `supabase db reset`.

---

## 3. Inventaris Tabel

### 3.1 `schools`
- PK `id uuid` (default `gen_random_uuid()`).
- `npsn text not null unique` — kunci bisnis sekolah.
- Profil publik: `name`, `level`, `status`, `address`, `kelurahan`, `kecamatan`, `kabupaten`, `provinsi`, `kode_pos`, `phone`, `email`, `is_active`.
- Timestamps + trigger `updated_at`.
- RLS: `schools_select` (anggota sekolah), `schools_update` (SuperAdmin/Operator). Insert/delete hanya via migrasi/service role.

### 3.2 `academic_years`
- FK `school_id` → `schools` (cascade).
- `code` (mis. `2026/2027`), `name`, `start_date`, `end_date`, `is_active`.
- Unique `(school_id, code)`.
- RLS: select anggota sekolah; tulis SuperAdmin/Operator.

### 3.3 `semesters`
- FK `school_id`, `academic_year_id` (cascade).
- `code` (Dapodik: `20261`), `semester_no` (1/2), `name`, tanggal, `is_active`.
- Unique `(academic_year_id, code)` dan `(academic_year_id, semester_no)`.
- RLS: select anggota sekolah; tulis SuperAdmin/Operator.

### 3.4 `teachers`
- FK `school_id`; `user_id` → `users` (set null, unik parsial).
- `nuptk` **nullable** (audit: 0/36 terisi di sheet Daftar Guru), `nip` nullable.
- `full_name`, `normalized_name`, `gender`, `employment_type`, `ptk_type`, `email`, `needs_review`, `is_active`.
- Unique parsial: `(school_id, nuptk)` bila terisi; `(school_id, nip)` bila terisi.
- Index nama: `(school_id, normalized_name, gender)`.
- RLS: staf + guru/wali kelas + diri sendiri; tulis SuperAdmin/Operator.

### 3.5 `subjects`
- FK `school_id`; `code`, `name`, `curriculum`, `is_active`.
- Unique `(school_id, code)`.
- RLS: select anggota sekolah; tulis SuperAdmin/Operator.

### 3.6 `classrooms`
- FK `school_id`, `academic_year_id` (cascade).
- `grade_level` (7–9 untuk SMP), `parallel` (A–J), `name` (`7.A`), `class_type`, `curriculum`, `student_count`.
- Unique `(academic_year_id, grade_level, parallel)` — mendukung **30 rombel** hasil audit.
- RLS: select anggota sekolah; tulis SuperAdmin/Operator.

### 3.7 `students`
- FK `school_id`; `user_id` → `users` (set null, unik parsial).
- `nisd` (NIPD) **wajib**, `nisn` nullable (audit: 0/1.285 terisi).
- `full_name`, `normalized_name`, `gender`, `birth_place`, `birth_date`, `religion`, `status`, `is_active`.
- Unique `(school_id, nisd)`; unique parsial `(school_id, nisn)` bila terisi.
- RLS: staf semua; guru/wali kelas hanya siswa di kelas yang diampu; siswa hanya dirinya.
- **Catatan:** kolom sensitif (NIK, KK, alamat, kontak, ortu) **tidak ada** di skema.

### 3.8 `class_memberships`
- FK `student_id`, `classroom_id`, `academic_year_id`, `school_id` (cascade).
- `start_date`, `end_date`, `is_active`.
- Unique `(student_id, classroom_id)`.
- Unique parsial `(student_id, academic_year_id) where is_active` — satu rombel aktif per tahun.
- RLS: staf; guru yang mengajar rombel; siswa anggota rombel.

### 3.9 `teaching_assignments`
- FK `school_id`, `semester_id`, `classroom_id`, `subject_id`, `teacher_id` (restrict).
- Kunci bisnis: **unique `(semester_id, classroom_id, subject_id, teacher_id)`**.
- Kolom audit: `teacher_nuptk_raw`, `teacher_name_raw`.
- `is_homeroom`, `jjm >= 0`, `sk_number`, `sk_date`, `curriculum_status`.
- Unique parsial: satu wali kelas (`is_homeroom`) per `(semester_id, classroom_id)`.
- Index: semester, classroom, teacher, subject.
- RLS: staf; guru yang ditugaskan; siswa di rombel terkait.

### 3.10 `users`
- PK/FK `id` → `auth.users` (cascade).
- FK `school_id`; `full_name`, `email`, `primary_role`, `is_active`.
- Unique `lower(email)` bila terisi.
- RLS: diri sendiri; staf membaca sekolahnya; SuperAdmin mengelola.

### 3.11 `user_identities`
- FK `user_id`, `school_id`; `identity_type` (`username`, `nip`, `nisn`, `nipd`, `email`), `value`, `is_primary`.
- Unique `(school_id, identity_type, value)`.
- Dipakai `resolve_login_identifier()` agar siswa/guru login dengan username tanpa email/Google.

### 3.12 `roles`
- Master 6 role: `superadmin`, `operator`, `kepala_sekolah`, `guru`, `wali_kelas`, `siswa`.
- `code` unik (enum `app_role`), nama, deskripsi.

### 3.13 `user_roles`
- FK `user_id`, `role_id`, `school_id`; `scope_classroom_id` untuk wali kelas.
- Unique `(user_id, role_id, school_id, scope_classroom_id)`.
- RLS: diri sendiri/staf; kelola SuperAdmin.

### 3.14 `dapodik_imports`
- FK `school_id`; `entity` (8 jenis), `status` (`draft`, `validating`, `failed`, `completed`, `completed_with_warnings`, `rolled_back`).
- `file_name`, `file_hash` (SHA-256), hitungan baris, `strategy`, `summary jsonb`, **`backup jsonb`** (before-image + inserted + updated), `created_by`, `rolled_back_at/by`.
- Unique parsial `(school_id, entity, file_hash)` **hanya untuk status sukses** → file gagal/rollback boleh diimpor ulang.
- RLS: baca staf; tulis SuperAdmin/Operator.

### 3.15 `import_issues`
- FK `import_id` (cascade); `row_number`, `severity` (`error`/`warning`/`review`), `code`, `message`, `raw_row`.
- RLS mengikuti induk `dapodik_imports`.

### 3.16 `audit_logs`
- `school_id`, `actor_id`, `table_name`, `record_id`, `action`, `old_values`, `new_values`, `metadata`, `ip_address`, `changed_at`.
- Index: sekolah+waktu, tabel+record, aktor+waktu.
- RLS: baca hanya SuperAdmin/Kepala Sekolah; insert hanya service role/fungsi security definer.

### 3.17 `rooms`
- FK `school_id` (cascade). `name`, `code`, `capacity >= 0`, `location`, `is_active`.
- Unique `(school_id, name)`; index `school_id`.
- `classrooms.room_id` → `rooms` (set null) menghubungkan Rombel ke ruang.
- RLS: baca anggota sekolah; tulis `is_admin()` (SuperAdmin/Operator).

### 3.18 `student_photos`
- FK `school_id`, `student_id` (cascade); `uploaded_by` → `users` (set null).
- `photo_type` (`profile`, `photo7`, `photo8`, `photo9`, `lainnya`), `storage_path`, `mime_type`, `size_bytes`.
- Unique `(student_id, photo_type)`. Bucket `student-photos` **privat**; path
  `<cohort>/photo-profil/<nisn-atau-nipd>.<ext>` (cohort `2627`/`2526`/`2425`).
- RLS: baca staf/walas/siswa terkait; tulis Admin atau Walas siswa. Storage policy
  memakai `can_view_student_photo_path` / `can_manage_student_photo_path`.

### 3.19 `user_presence`
- PK `user_id` → `users`; `school_id`; `first_seen_at`, `last_seen_at`,
  `current_path`, `current_label`, `user_agent`, `updated_at`.
- Diisi RPC `touch_presence()` dari heartbeat Layout (pindah menu + tiap 60 detik).
- RLS: diri sendiri, staf, atau guru yang mengajar siswa terkait (`can_view_presence`).

### 3.20 `user_login_events`
- `bigserial` PK; `school_id`, `user_id`, `event` (`login`/`logout`), `user_agent`, `created_at`.
- Index `(user_id, created_at desc)`; RLS mengikuti `can_view_presence`.

### 3.21 `assessment_events`
- Payung kegiatan: `type` (`PSAS/PSAT/PTS/PH/LAINNYA`), `scope` (`SEKOLAH/KELAS`),
  `academic_year_id`, `semester_id`, `classroom_id` (wajib untuk `KELAS`), `title`,
  tanggal, `status` (`draft/active/closed`), `created_by`.
- Unique `(school_id, academic_year_id, semester_id, type, title)`.
- RLS: baca staf/peserta/guru terkait; tulis Admin/Operator (`is_admin()`).

### 3.22 `assessment_subjects`
- Jadwal mapel: `event_id`, `subject_id`, `grade_level` (null = semua tingkat),
  `starts_at/ends_at`, `question_count` (default 40), `per_page` (default 10),
  `options_count` (default 4), `max_score`, `allow_essay`, `essay_prompt`,
  `survey_schema`, `is_active`.
- Unique `(event_id, subject_id, grade_level)` dengan `NULLS NOT DISTINCT`.
- RLS: baca peserta/guru/staf terkait; tulis Admin.

### 3.23 `assessment_answer_keys`
- PK `assessment_subject_id`; `key_mode` (`delimiter/string`), `answer_key`.
- **Admin-only**: siswa/guru tidak memiliki policy baca. Fungsi `assessment_subjects_list`
  hanya mengembalikan `answer_key` bila `is_admin()`.

### 3.24 `assessment_participants`
- `event_id`, `student_id`, `participant_no`, `room_id`, `seat_no`,
  `attendance_status` (`belum/hadir/sakit/izin/alfa`), `is_active`, `notes`.
- Unique `(event_id, student_id)` dan `(event_id, participant_no)`.
- RLS: baca staf/siswa sendiri/guru terkait; tulis Admin atau Walas siswa.

### 3.25 `assessment_answers`
- `event_id`, `assessment_subject_id`, `student_id`, `answers jsonb`, `essay_answer`,
  `survey_answers`, `correct_count`, `score`, `status` (`draft/submitted/graded`),
  `started_at`, `submitted_at`, `graded_by/at`.
- Unique `(assessment_subject_id, student_id)`; dipakai Fase C.
- RLS: baca staf/siswa sendiri/guru terkait; tulis Admin (Fase C memakai RPC).

### 3.26 `assessment_makeups`
- `assessment_subject_id`, `student_id`, `allowed_until`, `reason`, `approved_by`.
- Unique `(assessment_subject_id, student_id)`; membuka akses susulan.
- RLS: baca staf/siswa sendiri/guru terkait; tulis Admin/Walas.

---

## 4. Index Penting

| Index | Tujuan |
|---|---|
| `uq_teachers_school_nuptk`, `uq_teachers_school_nip` | identitas guru unik bila terisi |
| `idx_teachers_name` | resolusi guru via nama + gender |
| `uq_students_school_nisd` | kunci NIPD |
| `uq_class_memberships_active` | satu rombel aktif per siswa per tahun |
| `unique (semester_id, classroom_id, subject_id, teacher_id)` | kunci pembelajaran sesuai audit |
| `uq_teaching_assignments_homeroom` | satu wali kelas per rombel/semester |
| `uq_dapodik_imports_file` (parsial) | cegah file sukses yang sama diimpor ulang |
| `idx_audit_logs_school/table/actor` | penelusuran audit |

---

## 5. Matriks RLS

| Tabel | SuperAdmin | Operator | Kepala Sekolah | Guru/Wali Kelas | Siswa |
|---|---|---|---|---|---|
| schools | baca/tulis | baca/tulis | baca | baca | baca |
| academic_years, semesters, subjects, classrooms | baca/tulis | baca/tulis | baca | baca | baca |
| teachers | baca/tulis | baca/tulis | baca | baca | **tidak** |
| students | baca/tulis | baca/tulis | baca | hanya kelas diampu | hanya diri sendiri |
| class_memberships | baca/tulis | baca/tulis | baca | kelas diampu | kelas sendiri |
| teaching_assignments | baca/tulis | baca/tulis | baca | milik sendiri | kelas sendiri |
| users | kelola | baca staf | baca staf | diri sendiri | diri sendiri |
| user_identities | kelola | baca staf | baca staf | diri sendiri | diri sendiri |
| user_roles | kelola | baca staf | baca staf | diri sendiri | diri sendiri |
| dapodik_imports, import_issues | baca/tulis | baca/tulis | baca | tidak | tidak |
| audit_logs | baca | tidak | baca | tidak | tidak |
| rooms | baca/tulis | baca/tulis | baca | baca | baca |
| student_photos | baca/tulis | baca/tulis | baca | baca (walas tulis) | diri sendiri |
| user_presence, user_login_events | baca | baca | baca | diri/guru terkait | diri sendiri |
| assessment_events/subjects | baca/tulis | baca/tulis | baca | baca terkait | baca peserta |
| assessment_answer_keys | baca/tulis | baca/tulis | tidak | tidak | tidak |
| assessment_participants | baca/tulis | baca/tulis | baca | baca terkait | diri sendiri |
| assessment_answers/makeups | baca/tulis | baca/tulis | baca | baca terkait | diri sendiri |

Semua policy memakai `current_school_id()` sehingga isolasi antar sekolah berlaku di lapisan database, bukan hanya UI.

---

## 6. Fungsi Backend

| Fungsi | Jenis | Kegunaan |
|---|---|---|
| `set_updated_at()` | trigger | update timestamp |
| `current_school_id()` | definer | sekolah pemanggil |
| `has_role()`, `has_any_role()` | definer | cek role |
| `is_staff()`, `is_admin()` | definer | staf vs admin operasional |
| `current_teacher_id()`, `current_student_id()` | definer | entitas terkait user |
| `teaches_classroom()`, `is_homeroom_of()`, `student_in_my_class()` | definer | batas akses guru |
| `normalize_name()` | immutable | normalisasi nama |
| `resolve_login_identifier()` | definer | username/NIP/NIPD/NISN → email auth |
| `current_user_context()` | definer | konteks role/sekolah untuk UI |
| `json_text/int/bool/date`, `normalize_gender()` | immutable | koersi data import |
| `_imp_add()`, `_import_guard()` | internal | backup & otorisasi import |
| `import_apply()` | definer | mesin import atomik 8 entitas |
| `import_rollback()` | definer | rollback 7 hari kalender + restore before-image |
| `security_overview()` | definer | status RLS/policy untuk UI |
| `is_walas_of_student()`, `student_cohort_code()` | definer | walas siswa & kode cohort foto (`2627`/`2526`/`2425`) |
| `student_id_from_photo_path()`, `can_manage_student_photo_path()`, `can_view_student_photo_path()` | definer | otorisasi Storage berdasarkan nama file |
| `student_photo_context()`, `save_student_photo()`, `delete_student_photo()` | definer | konteks & CRUD metadata foto (validasi 1 MB, JPG/JPEG/PNG) |
| `can_view_presence()`, `touch_presence()`, `log_auth_event()`, `monitoring_presence()` | definer | heartbeat, riwayat login, daftar monitoring terfilter per peran |
| `is_assessment_participant()`, `teaches_assessment_event()`, `can_view_assessment_event()` | definer | batas akses kegiatan LJO |
| `assessment_event_save/delete/overview()` | definer | CRUD kegiatan + ringkasan jadwal/peserta |
| `assessment_subject_save/delete/list()` | definer | CRUD jadwal mapel + kunci (kunci hanya admin) |
| `assessment_generate_participants()`, `assessment_import_participant_numbers()`, `assessment_participant_cards()` | definer | peserta, nomor peserta, kartu peserta |
| `ljo_student_overview()`, `ljo_get_paper()`, `ljo_results()` | definer | daftar mapel siswa, kertas jawaban tanpa kunci, hasil pribadi |
| `ljo_save_answers()`, `ljo_submit()` | definer | draf & submit sekali + skor otomatis di server |
| `ljo_open_makeup()` | definer | susulan Admin/Walas/Guru |
| `assessment_verify_pin()`, `sljo_check_pin()` | definer | verifikasi PIN tanggal lahir (maks 5 percobaan, kunci 5 menit) |
| `assessment_makeup_all_status()`, `assessment_set_makeup_all()` | definer | status & aktif/matikan susulan semua mapel setelah jadwal terakhir |
| `can_view_assessment_student()`, `can_view_assessment_answer()` | definer | batas kartu/peserta & jawaban per kelas/mapel |
| `can_manage_assessment_event()`, `assessment_results_rows()` | definer | guru PH/PTS kelasnya + hasil terfilter per peran |

---

## 7. Data Seed (Dummy)

Seed `supabase/seed.sql` **bukan data produksi** dan hanya dijalankan oleh `supabase db reset`/`supabase start` lokal.

| Objek | Jumlah |
|---|---|
| Sekolah (NPSN `00000000`) | 1 |
| Tahun pelajaran | 1 (`2026/2027`) |
| Semester | 1 (`20261`) |
| Rombel | 3 (`7.A`, `7.B`, `8.A`) |
| Mapel | 3 |
| Guru | 3 (1 tanpa NUPTK, `needs_review`) |
| Siswa | 6 |
| Anggota rombel | 6 |
| Pembelajaran | 4 (1 wali kelas) |
| Akun demo | 5 |
| Role master | 6 |
| Identitas login | 7 |

Akun demo: `admin`, `operator`, `kepsek`, `guru`, `siswa` — password `Demo123!`.

---

## 8. Bukti Pengujian

Perintah: `node scripts/test-e2e.mjs` (Supabase lokal berjalan).

Hasil **2026-12-01**: **55 PASS / 0 FAIL**, meliputi:
- Login username 5 peran, konteks role, dan penolakan user tak dikenal.
- Isolasi RLS: guru hanya siswa kelas diampu, siswa hanya dirinya, kepala sekolah baca, guru/kepsek tidak bisa import, siswa tidak baca guru.
- Semua 16 tabel RLS aktif & berpolicy.
- Import & rollback 8 entitas dengan data dummy.
- Duplikasi file sukses ditolak; file boleh diimpor ulang setelah rollback.
- Import gagal bersifat atomik (tidak ada data parsial).
- Riwayat & audit tercatat.
- Isolasi antar sekolah (tenant kedua sementara) lulus.

Detail log tersimpan pada keluaran terminal sesi pengujian; skrip dapat dijalankan ulang kapan saja.

---

## 9. Batasan yang Diketahui

1. **Belum ada import data produksi** — sesuai instruksi, pengujian memakai dummy.
2. NISN dan Rombel pada sumber siswa kosong; `class_memberships` menunggu file “Anggota Rombel”.
3. Audit log saat ini mencatat aksi import/rollback; trigger audit generik untuk semua DML belum dibuat.
4. Belum ada UI kelola pengguna (CRUD) — halaman Pengguna masih baca-saja; pembuatan akun via SQL/Admin API.
5. Rollback dibatasi 7 hari kalender (belum ada persetujuan resmi sekolah; usulan 7 hari kerja perlu perubahan migrasi).
6. Bundle frontend >500 KB karena `xlsx`; code-splitting akan dilakukan tahap berikutnya.
7. Kunci `resolve_login_identifier` dapat dipanggil anon (perlu untuk login); hanya mengembalikan email internal, bukan data pribadi.

---

## 10. Status Database Online — Tahap 2 (selesai 2026-12-01)

| Item | Status |
|---|---|
| Proyek Supabase tujuan | `ivqytkymppcvhbnvexsj` (`https://ivqytkymppcvhbnvexsj.supabase.co`) |
| Auth (GoTrue) | ✅ Reachable, `v2.199.0` |
| Skema `public` | ✅ Ada — 33 tabel terverifikasi |
| Migrasi diterapkan | **50 dari 50** via `supabase db push` (0050 menyusul setelah 0049) |
| Tabel online | 33 |
| Policy RLS online | 63 |
| Fungsi `public` online | 121 |
| Akses CLI | ✅ Berhasil via Supabase Management API (tanpa service role di frontend) |

**Kesimpulan:** database online memiliki skema lengkap (33 tabel, 63 policy RLS, 121 fungsi
`public`) yang identik dengan database lokal. Migrasi B-12, identitas sekolah, periode login,
generator akun, wali kelas, email belajar siswa/guru, ekskul, Fase A (ruang/foto/presence),
LJO Fase B–D, analisis butir soal, mapel agama, rekap penilaian, serta kunci dianulir & skor
ulang diterapkan tanpa menghapus data akademik. Migrasi 0049 menambahkan PIN tanggal lahir
dan susulan semua mapel; migrasi 0050 mempercepat aktivasi susulan semua mapel.

**Verifikasi:**

```sql
-- Hasil query langsung ke proyek online setelah migrasi 0049:
-- 33 tabel public
-- 62 policy RLS
-- 121 fungsi public
-- Setelah migrasi 0050: 33 tabel, 63 policy, 121 fungsi.
```

**Migrasi 0049** (`20261211120000_makeup_all_and_pin.sql`) diterapkan ke
database online pada **2026-12-11** dan menambah `assessment_pin_attempts`
(RLS aktif) serta 4 fungsi PIN/susulan. Verifikasi langsung: 33 tabel,
62 policy, 121 fungsi. Uji RPC PIN (termasuk kunci 5 menit) dan
`assessment_set_makeup_all` (996 akses dibuat lalu dihapus) dilakukan dalam
transaksi yang di-rollback, sehingga data produksi tidak berubah.

**Migrasi 0050** (`20261211130000_makeup_all_perf.sql`) mengganti
`assessment_set_makeup_all` dengan join langsung ke `students`/`subjects`/
`class_memberships` serta CTE jawaban terkirim, sehingga aktivasi susulan
tidak lagi memanggil `subject_applies_to_student()` per baris. Migrasi juga
menambah policy baca `assessment_pin_attempts` untuk admin sekolah. Setelah
diterapkan: 33 tabel, **63 policy**, 121 fungsi.

**Akun:** 5 akun (superadmin, admin, operator, guru, siswa) aktif pada staging.
Kredensial tersimpan di `.test-accounts.local` (gitignored). Login diuji via Supabase Auth
REST API + `current_user_context` — semuanya berhasil dan sesuai peran.

---

## 11. Manajemen Akun Real — B-12 (2026-12-01)

| Item | Detail |
|---|---|
| Migrasi | `20261201100000_account_management.sql` |
| Model | RPC `SECURITY DEFINER`; frontend hanya memakai publishable/anon key |
| Guard | `require_superadmin()` — wajib login & role `superadmin` di sekolah yang sama |
| Fungsi | `admin_create_account`, `admin_update_account`, `admin_set_password`, `admin_set_account_active`, `admin_set_account_role`, `admin_delete_account`, `admin_link_account` |
| Penulisan | `auth.users`, `auth.identities`, `public.users`, `public.user_identities`, `public.user_roles` (atomik) |
| Tautan | Akun guru → `teachers.user_id`; akun siswa → `students.user_id`; identitas NIP/NIPD otomatis |
| Pengamanan | Tidak bisa hapus/nonaktifkan/turunkan role akun sendiri; wajib menyisakan ≥1 SuperAdmin aktif |
| Audit | `audit_logs`: `CREATE_USER`, `UPDATE_USER`, `RESET_PASSWORD`, `ACTIVATE_USER`, `DEACTIVATE_USER`, `CHANGE_ROLE`, `DELETE_USER`, `LINK_ACCOUNT` |
| UI | `src/pages/systems/UsersPage.tsx` (CRUD + modal tambah/aksi) |
| Uji | E2E bagian 6: 17 pengujian; total **75 PASS / 0 FAIL** |
| Staging | `admin`, `operator`, `guru`, `siswa`, `superadmin` login OK; guru/siswa tertaut record |
| Identitas sekolah | `SMPN 2 Karawang Barat`, NPSN `20217931` |

---

## 12. Periode Login, Generator Akun, dan Wali Kelas (2026-12-01)

| Item | Detail |
|---|---|
| Migrasi | `20261201110000_accounts_periods_homeroom.sql` |
| Periode login | `login_period_options()` — security definer, dapat dipanggil `anon`, hanya mengembalikan sekolah/tahun/semester. |
| Penyiapan periode | Memastikan `2026/2027` ada; semester `20261` (aktif) dan `20262`; menjadikan 2026/2027 + Ganjil aktif untuk sekolah proyek. |
| Wali kelas | `admin_set_homeroom(classroom, semester, teacher)` — hanya `is_admin()`; satu wali per kelas/semester; memakai `teaching_assignments.is_homeroom`; membuat subject `WALI-KELAS` + penugasan JJM 0 bila guru belum mengajar di kelas. |
| Generator akun | `admin_generate_person_accounts(kind, ids[], password)` — superadmin; maks 50/batch; username dari NIP/NUPTK/NIPD/NISN, fallback slug nama; skip akun yang sudah ada; hasil `created/skipped/error` per baris. |
| Helper | `slugify_username(text)` untuk fallback username. |
| UI | `LoginPage`, `PeriodContext`, `UsersPage` (tab/profil/generator), `RombelPage` (modal wali/anggota/pembelajaran), `ProfilePage`, `Pagination`, `Modal`. |
| Audit | `SET_HOMEROOM`; pembuatan akun generator memakai audit `CREATE_USER` per akun. |
| Uji | E2E bagian 7; total **93 PASS / 0 FAIL**; smoke test browser lokal. |
| Staging | Migrasi diterapkan; `login_period_options` mengembalikan 2026/2027 + 20261/20262. Generator belum dijalankan massal di staging. |
| Data rombel staging | 30 struktur rombel (7.A–9.J, 2026/2027) dibuat; wali/anggota/pembelajaran **belum diisi** karena menunggu sumber resmi. |
| Ubah Tampilan | Bersifat klien (`localStorage`, CSS variables); **tidak menambah tabel/migrasi**. |

---

## 13. Email Belajar & Ekstrakurikuler (2026-12-01)

| Item | Detail |
|---|---|
| Migrasi | `20261201120000_email_ekskul_foundation.sql` |
| Tabel email | `student_learning_emails` (school_id, student_id unique, email, is_active); unique `(school_id, lower(email))` |
| Login alternatif | Trigger `trg_student_learning_email_sync` + `trg_student_user_email_sync` menambahkan `user_identities` tipe `email`; `resolve_login_identifier` sudah mendukung email |
| Import email | RPC `admin_import_learning_emails(jsonb)` — format `No/NIPD/NAMA/KLS/EMAIL_BELAJAR`; domain `@smp.belajar.id`; **2+ token nama cocok = valid, 1 token = warning, 0 = ditolak**; nama file berbeda = warning |
| Hasil import email | **1.283 email** tersimpan; 31 warning; 2 baris `-` + 1 akun dummy belum punya email; 2 email tertukar (Sekar/Aruna) sudah diperbaiki & diimpor |
| Grant tabel baru | `20261202100000` memberi DML `authenticated`; `20261202100100` default privileges. Verifikasi `SELECT`/`DELETE` langsung: OK |
| Tabel ekskul | `extracurriculars` (nama, kategori, pembina_teacher_id, academic_year_id, aktif) + `extracurricular_members` (ekskul, siswa, aktif, joined_at) |
| RLS ekskul | Baca: anggota sekolah; tulis ekskul: admin/operator; baca anggota: staf/pembina/siswa terkait; tulis anggota: admin/operator/pembina |
| RPC ekskul | `ekskul_overview`, `ekskul_save`, `ekskul_delete`, `ekskul_members`, `ekskul_add_member`, `ekskul_remove_member`, `ekskul_clear_members`, `ekskul_import_members`; helper `is_ekskul_pembina` |
| UI | `EmailBelajarPage.tsx`, `EkskulPage.tsx`; Copy/Excel/Import anggota; menu Email Belajar & Ekstrakurikuler |
| Staging | 9 ekskul + pembina (Basket, Bulu Tangkis, Paduan Suara, Paskibra, PMR, Pramuka, Tari, Tenis Meja, Voli); **Basket 16 anggota** (import file); ekskul lain 0; 0 email belajar (siap diimpor) |
| Uji | E2E bagian 8; total **106 PASS / 0 FAIL** |

---

## 14. Fase A — Ruang, Foto Profil, Monitoring Pengguna (2026-12-02)

| Item | Detail |
|---|---|
| Migrasi | `20261202130000_rooms_photos_presence.sql`, `20261202140000_fix_presence_login.sql`, `20261202150000_fix_academic_year_dates.sql` |
| Tabel baru | `rooms`, `student_photos`, `user_presence`, `user_login_events` (+ `classrooms.room_id`) |
| Storage | Bucket privat `student-photos`; JPG/JPEG/PNG maks 1 MB; path `<cohort>/photo-profil/<nisn-atau-nipd>.<ext>` |
| Cohort | Kelas 7 2026/2027 = `2627`, kelas 8 = `2526`, kelas 9 = `2425`; dihitung `student_cohort_code()` |
| Foto | `student_photo_context`, `save_student_photo`, `delete_student_photo`; otorisasi Walas/Admin; signed URL 1 jam; auto-detect `.jpg/.jpeg/.png` |
| Presence | `touch_presence` (heartbeat pindah menu + 60 detik), `log_auth_event`, `monitoring_presence`; online bila `last_seen_at` ≤ 5 menit |
| RLS | `rooms` tulis admin; `student_photos` tulis admin/walas; presence baca diri/staf/guru terkait |
| UI | `/ruang`, `/sistem/monitoring`, modal foto di `/siswa`, aksi Ruang di `/rombel`, heartbeat di `Layout.tsx` |
| Staging | Migrasi diterapkan; bucket ada; ruang 0 (menunggu data nyata); foto 0; presence 0 sebelum dipakai |
| Uji | E2E bagian 9; total **120 PASS / 0 FAIL**; typecheck/build lulus |
| Catatan koreksi | `2026/2027` sempat `2027-07-01` sehingga cohort menjadi `2728`; sudah dikoreksi ke `2026-07-01`–`2027-06-30` |

---

## 15. LJO Fase B — Kegiatan Penilaian (2026-12-02)

| Item | Detail |
|---|---|
| Migrasi | `20261202160000_assessment_core.sql` |
| Tabel baru | `assessment_events`, `assessment_subjects`, `assessment_answer_keys`, `assessment_participants`, `assessment_answers`, `assessment_makeups` |
| Kunci jawaban | Tabel terpisah `assessment_answer_keys`, **admin-only**; `assessment_subjects_list` menyembunyikan kunci untuk non-admin |
| Peserta | `assessment_generate_participants` (semua siswa / satu kelas), nomor `PREFIX-0001`, ruang default dari ruang rombel |
| Impor nomor | `assessment_import_participant_numbers` berdasarkan NIPD/NISN |
| Kartu | `assessment_participant_cards` mengembalikan identitas, rombel, email belajar, TTL, ruang, no peserta, agama, path foto |
| UI | `/akademik/penilaian` — daftar kegiatan, jadwal mapel, peserta, kartu peserta; modal create/edit/delete |
| Staging | Migrasi 0024 sudah diterapkan; events 0 (siap diisi Admin) |
| Uji | E2E bagian 10; total **132 PASS / 0 FAIL**; smoke test browser (buat kegiatan → jadwal → generate 6 peserta → kartu) |

---

## 16. LJO Fase C — Lembar Jawaban Online Siswa (2026-12-02)

| Item | Detail |
|---|---|
| Migrasi | `20261202170000_ljo_student.sql` |
| RPC siswa | `ljo_student_overview`, `ljo_get_paper`, `ljo_save_answers`, `ljo_submit`, `ljo_results` |
| RPC susulan | `ljo_open_makeup` (Admin/Walas/Guru yang mengajar kegiatan) |
| Penyajian soal | 40 soal/4 halaman (dapat diatur), pilihan A–D, draf, review, submit sekali |
| Skor | Dihitung di server dari `assessment_answer_keys`; delimiter/string; skor = benar/jumlah × maks |
| Kunci | Tidak pernah dikirim ke siswa; `ljo_get_paper`/`ljo_results` tidak memuat kunci |
| Read-only | `assessment_answers.status = submitted`; percobaan edit/submit ulang ditolak |
| Kartu | Halaman `/ljo` menampilkan identitas + foto signed URL + no peserta/ruang |
| Rekap | `ljo_student_overview` menampilkan semua mapel, status, dan nilai |
| Susulan | `assessment_makeups`; tombol **Susulan** di tab Peserta; membuka mapel sampai batas waktu |
| UI | `src/pages/LjoPage.tsx` (menu **LJO** untuk siswa); modal susulan di `AssessmentPage.tsx` |
| Uji | E2E bagian 11; total **148 PASS / 0 FAIL**; smoke test browser (kerjakan, pilih, draf, review) |
| Staging | Migrasi 0025 diterapkan; 1 kegiatan milik Admin sudah ada (bukan data uji) |

---

## 17. Perketat Akses LJO (2026-12-02)

| Item | Detail |
|---|---|
| Migrasi | `20261202180000_ljo_access_tightening.sql` |
| Helper | `can_view_assessment_student`, `can_view_assessment_answer` |
| Peserta/kartu | Staf semua; siswa hanya dirinya; walas kelasnya; guru hanya siswa di kelas yang diampu |
| Jawaban | Guru hanya jawaban pada **mapel yang diampu** di kelas siswa; walas semua mapel kelasnya; staf semua |
| Susulan | Admin, walas siswa, atau guru yang mengajar siswa tersebut |
| RPC kartu | `assessment_participant_cards` memfilter baris dengan `can_view_assessment_student` |
| Uji | E2E bagian 11: siswa hanya menerima 1 kartu (dirinya), bukan seluruh peserta; total **149 PASS / 0 FAIL** |

---

## 18. LJO Fase D — Hasil Guru/Walas & PH/PTS Guru (2026-12-02)

| Item | Detail |
|---|---|
| Migrasi | `20261202190000_ljo_results_teacher.sql` |
| Hasil | `assessment_results_rows(event, subject?, classroom?)`; tabel hasil + filter mapel/kelas |
| Akses hasil | Admin/Operator/Kepsek semua; Guru mapel/kelas diampu; Walas semua mapel kelasnya; siswa diri sendiri |
| Rekap | Jumlah siswa, sudah kirim, rata-rata nilai, status per mapel, Copy/Excel/PDF/Print |
| PH/PTS guru | `assessment_event_save` + `assessment_subject_save` + `assessment_generate_participants` mengizinkan guru untuk **PH/PTS, scope KELAS, kelas yang diampu** |
| Guard | `can_manage_assessment_event`; guru tidak bisa PSAS/PSAT/sekolah/kelas lain |
| UI | Tab **Hasil Penilaian** di `AssessmentPage.tsx` (komponen `ResultsTab`); form Kegiatan Penilaian menyesuaikan peran guru |
| Uji | E2E bagian 12; total **160 PASS / 0 FAIL**; smoke test guru (form hanya PTS/PH, kelas 7.A/7.B, scope terkunci) |

---

## 19. Guard Mapel PH/PTS Guru (2026-12-02)

| Item | Detail |
|---|---|
| Migrasi | `20261202200000_assessment_subject_guard.sql` |
| Trigger | `trg_assessment_subject_guard` pada `assessment_subjects` (insert/update event_id, subject_id) |
| Aturan | Non-admin hanya boleh memakai mapel yang diampu pada kelas event PH/PTS; Admin bebas |
| UI | Pilihan mapel di form jadwal guru difilter ke mapel yang diampu |
| Tujuan | Mencegah guru membuat jadwal mapel yang tidak diampu sehingga hasilnya tidak bisa ia lihat |
| Uji | E2E 160 PASS (guru memakai mapel yang diampu); build/typecheck lulus |

---

## 20. Nomor Peserta Baru, Filter Periode, Uji Coba LJO (2026-12-02)

| Item | Detail |
|---|---|
| Migrasi | `20261202210000_participant_numbering.sql` |
| Format nomor | `YY-GGGG-KKK-T` → contoh `26-0001-001-7` (tahun, urutan semua, urutan kelas, tingkat) |
| Generate | `assessment_generate_participants` otomatis memakai format baru |
| Format ulang | `assessment_renumber_participants`; menolak jika sudah ada jawaban submitted |
| Staging | PSAS Ganjil 2026/2027: **1.286 peserta diformat ulang**; contoh `26-0001-001-7` |
| Filter periode | Tahun/Semester tidak lagi difilter di menu operasional; mengikuti login |
| Uji coba | Kegiatan **Uji Coba LJO 1** (`LAINNYA`, aktif) + mapel dummy `Uji Coba LJO 1` (`UJICOBA1`), 20 soal/4 halaman, **1.286 peserta** |
| Akses uji coba | Seluruh siswa; jadwal dibuka mulai 2026-12-02 selama 7 hari |
| Esai | Rencana satu textarea paragraf per mapel, penilaian manual/Excel/AI; **belum dipakai** |

---

## 21. Impor Ruang, Ruang/Meja/Kursi, Impor Peserta Lengkap (2026-12-02)

| Item | Detail |
|---|---|
| Migrasi | `20261202220000_room_seat_generation.sql` |
| Impor Ruang | UI `/ruang`: CSV/XLSX `Kode Ruang, Nama Ruang, Kapasitas, Lokasi, Status`; mendukung kolom Dapodik |
| Rombel | Klik tombol **Ruang** → dropdown pilih ruang → Simpan |
| Generate ruang | `assessment_generate_participants(... p_use_classroom_room, p_seat_mode)` |
| No. Meja | 2 siswa/meja per kelas berurutan: `Meja-1`, `Meja-2`, … |
| No. Kursi | 1 siswa/kursi: `Kursi-1`, `Kursi-2`, … |
| Impor peserta | `NIPD,NoPeserta,Ruang,No.Meja/Kursi`; ruang boleh kode/nama |
| Staging | Uji Coba LJO 1 sudah diisi `Meja-1/Meja-2` untuk 1.286 peserta |
| Uji | E2E **165 PASS / 0 FAIL** |

---

## 22. Analisis Butir Soal + Reset Jawaban (2026-12-02)

| Item | Detail |
|---|---|
| Migrasi | `20261202230000_item_analysis.sql` |
| Riset/rumus | `docs/ANALISIS-SOAL.md` |
| Tabel | `assessment_analysis_runs`, `assessment_item_stats` |
| RPC | `assessment_item_analysis`, `ljo_reset_answer` |
| Metrik | P (kesukaran), D (27% atas/bawah), validitas butir–total terkoreksi, KR-20, pengecoh ≥5% |
| UI | Tab **Analisis Soal**; reset jawaban di tab **Hasil** |
| Snapshot | Setiap perhitungan disimpan; statistik butir siap dihubungkan ke Bank Soal |
| Uji | E2E **173 PASS / 0 FAIL** |

---

## 23. Mapel Agama Sesuai Agama Peserta (2026-12-02)

| Item | Detail |
|---|---|
| Migrasi | `20261202240000_religion_subject_eligibility.sql` |
| Dokumen | `docs/AGAMA-MAPEL-PSAS.md` |
| Kolom | `subjects.religion` (null = mapel umum) |
| Fungsi baru | `normalize_religion`, `subject_applies_to_student` |
| Mapel PA | Islam, Kristen, Katolik, Hindu, Buddha, Khonghucu (kode Dapodik) |
| LJO | Overview/get-paper/save/submit hanya untuk agama yang sesuai |
| Hasil | `assessment_results_rows` menyaring siswa per agama |
| UI | Badge agama di Jadwal Mapel & Hasil; petunjuk di form jadwal |
| Uji | E2E **184 PASS / 0 FAIL** |

---

## 24. Foto Peserta, Monitoring Perangkat, Email Guru, Rekap (2026-12-03)

| Item | Detail |
|---|---|
| Migrasi | `20261203090000_teacher_emails_monitoring_recap.sql`, `20261203091000_photo_limit_2mb.sql` |
| Tabel baru | `teacher_learning_emails` |
| Fungsi baru | `sync_teacher_learning_email_identity`, `trg_teacher_learning_email_sync`, `trg_teacher_user_email_sync`, `admin_import_teacher_learning_emails`, `assessment_recap` |
| Monitoring | `monitoring_presence` menyertakan `user_agent`, `first_seen_at`, `presence_updated_at` |
| Foto | batas 2 MB; folder repo dipindah ke `files/<cohort>/photo-profil` |
| Email guru | 39 email diimpor; identitas login `email` tersinkron |
| Rekap | peserta sudah/belum kirim, persentase, distribusi nilai, min/max/rata-rata per kelas & mapel |
| UI | Peserta Didik (foto/filter/JK), Monitoring (sort + detail perangkat), Email Belajar (tab Guru), tab Rekap |
| Uji | E2E **189 PASS / 0 FAIL** |

---

## 25. Kunci Dianulir, Sort/Filter, Pembuat, Foto Guru (2026-12-04)

| Item | Detail |
|---|---|
| Migrasi | `20261204090000_annulled_key_creator_photo_matrix.sql`, `20261204091000_classroom_homerooms_rpc.sql` |
| Kunci dianulir | Token `-` = semua jawaban benar; `assessment_recompute_scores` + trigger kunci |
| Pembuat | `assessment_event_overview.created_by_name` |
| Foto guru | `teaches_student` + policy `student_photos_select` + `can_view_student_photo_path` |
| Rombel | RPC `classroom_homerooms` |
| Rekap | `assessment_recap.matrix` untuk pivot kelas × mapel |
| UI | Kunci mode Daftar, filter Tingkat, sort semua kolom, pivot, badge dianulir |
| Desain | `docs/PENGUMUMAN-NOTIFIKASI.md` (belum diimplementasikan) |
| Uji | E2E **196 PASS / 0 FAIL** |

---

## 26. Import Jadwal Mapel Excel/CSV (2026-12-07)

| Item | Detail |
|---|---|
| Migrasi | `20261207090000_assessment_import_subjects.sql` |
| RPC | `assessment_import_subjects(p_event_id, p_rows)` |
| Format | No, Mapel, Kode, Agama, Tingkat, Mulai, Selesai, Soal, Per Halaman, Skor Maks, Esai, Kunci |
| Parsing | Tanggal Indonesia (`8 Des 2026, 10.30`) + serial Excel |
| Idempoten | Mapel + tingkat sama → update, bukan duplikat |
| UI | Tombol **Import Jadwal**, pratinjau, template, hasil per baris |
| Uji | E2E **200 PASS / 0 FAIL** |

---

## 27. KKM, Remedial, Download Standarisasi, Hasil Publik (2026-12-08)

| Item | Detail |
|---|---|
| Migrasi | `20261208090000_kkm_remedial_public_results.sql` |
| Kolom | `assessment_subjects.kkm`, `assessment_events.is_public` |
| Fungsi | `assessment_event_set_public`, `public_assessment_results` |
| RPC hasil | `assessment_results_rows` + `kkm`/`remedial`; LJO + `kkm`/`remedial` |
| Download | Apa adanya / standarisasi min–max per kelas; syarat ≥90% |
| Publik | `/publik/hasil?event=...`; 11 mapel; per tingkat; anon |
| Pivot | 3 tabel per tingkat, tanpa sel kosong `—` |
| Dokumen | `docs/PUBLIKASI-HASIL.md` |
| Uji | E2E **200 PASS / 0 FAIL** |

---

## 28. Fase 1 Sinkron Dapodik, Biodata Rapor, Portal Orang Tua (2026-12-13) - DIJALANKAN LOKAL, E2E 225 LULUS / 0 GAGAL

**Status:** diterapkan dan diuji di database LOKAL (2026-12-13): `supabase db reset --local` dari database kosong menerapkan 57 migrasi tanpa error, lalu `node scripts/test-e2e.mjs` = **225 lulus, 0 gagal**. Belum diterapkan ke database online (`db push` butuh persetujuan). Angka ringkasan di bagian 1 sudah diperbarui dari hasil pengukuran di database lokal (checklist 1.6 dan 1.7 selesai). Dua perbaikan ditemukan saat uji: (1) literal tanpa tipe pada `v_changed || '...'` di `students_lock_category1` dibaca sebagai array sehingga trigger error di setiap UPDATE kolom Kategori 1, kini diberi tipe `text`; (2) tes bagian 14 (mapel agama) menyiapkan agama lewat UPDATE Admin yang kini ditolak trigger, kini memakai klien `service_role` lokal. Rujukan desain: `BLUEPRINT_DAPODIK_BIODATA.md`.

| Migrasi | Isi |
|---|---|
| `20261213090000_ortu_enum_role.sql` | Nilai enum `app_role` `orang_tua` (transaksi terpisah) |
| `20261213090100_sync_core.sql` | `dapodik_sync_runs`, `dapodik_id_map` + RLS (baca staf, tulis admin) |
| `20261213090200_profile_biodata.sql` | `profile_field_values`, `profile_compare_status`, `student_guardians`, `biodata_supplements` + RLS |
| `20261213090300_field_lock_trigger.sql` | Trigger `students_lock_category1`: tolak UPDATE kolom Kategori 1 (nama, NISN, NIPD, tempat/tanggal lahir, JK, agama) dari peran `authenticated`/`anon`; RPC definer dan `app.sync_ctx=on` diizinkan |
| `20261213090400_biodata_workflow.sql` | `kepala_sekolah_periode` (1 Kepsek default + opsional per periode, `signature_path`), `biodata_periods`, `biodata_status`, `biodata_print_settings`, `region_reference`, bucket privat `school-assets` + policy storage |
| `20261213090500_guardian_accounts.sql` | Seed role `orang_tua`, `guardian_accounts`, `guardian_student_links`, `guardian_link_codes`, helper `is_guardian_of`/`my_children`, policy baca orang tua pada tabel biodata |

Tabel baru: 13 (dihitung dari pernyataan `create table` di 5 berkas SQL; seluruh migrasi berhasil diterapkan pada `db reset` lokal tanpa error). Fungsi baru: `students_lock_category1`, `is_guardian_of`, `my_children`.

Catatan penting:
- Pengecualian aturan skema (disetujui sekolah 2026-12-13, D-1/D-3/D-4): alamat, telepon, dan data ayah/ibu/wali hanya di tabel baru terpisah (`profile_field_values`, `student_guardians`, `biodata_supplements`). Tabel inti `students` tetap tanpa kolom sensitif; NIK tidak pernah disimpan (D-2). Catatan "kolom sensitif tidak ada di skema" pada bagian 3.7 berlaku untuk tabel inti.
- Tabel inti tidak mendapat policy orang tua; akses data akademik oleh orang tua lewat RPC definer (Fase 4).
- `profile_compare_status` sengaja tidak dibuka untuk siswa maupun orang tua.
- Data awal `region_reference` belum diisi.
- Tes RLS Fase 1 di `scripts/test-e2e.mjs` sudah dijalankan lokal: seluruhnya lulus (225 lulus, 0 gagal), termasuk trigger kunci Kategori 1 (pesan `FIELD_LOCKED` terverifikasi), constraint `hubungan_wali`, RLS `student_guardians`, `guardian_link_codes`, dan helper `is_guardian_of`/`my_children`. Belum tercakup: tes orang tua login (menunggu RPC Fase 4) dan perilaku `current_user` pada `import_apply` secara eksplisit (tes impor lama tetap hijau, jadi jalur RPC definer lolos).
- Rekonsiliasi jumlah migrasi selesai: ringkasan bagian 1 mencatat 60 file (57 s.d. Fase 1 + 3 migrasi Fase 2), sama dengan jumlah yang diterapkan `db reset` lokal.

---

## 29. Fase 2 Sinkron Dapodik v1 & Halaman Pembanding (2026-12-13) - DIJALANKAN LOKAL, E2E 255 LULUS / 0 GAGAL

**Status:** selesai dan terverifikasi lokal (2026-12-13): `npm run db:reset` menerapkan 60 migrasi tanpa error, `npm run typecheck` bersih, `npm run build` sukses, dan `node scripts/test-e2e.mjs` = **255 lulus, 0 gagal** (+30 uji baru dari Fase 2).

| Komponen | Isi |
|---|---|
| `20261213100000_sync_category2_fields.sql` | Menambah `field_key` Kategori 2 ortu/wali (`father_name`, `father_occupation`, `mother_name`, `mother_occupation`, `guardian_name`, `guardian_occupation`), `student_guardians.is_alive`, dan `biodata_supplements.has_guardian` |
| `20261213100100_sync_rpc_student.sql` | RPC `dapodik_sync_preview` (dry-run) dan `dapodik_sync_apply` (chunk 400 baris, `dapodik_id_map`, `app.sync_ctx=on` untuk Kategori 1, pembandingan Kategori 2 dua nilai, tanpa delete, menandai `is_present`, tidak pernah membuat akun otomatis) |
| `20261213110000_sync_compare_rpc.sql` | RPC `dapodik_compare_rows` (daftar selisih Kategori 2 per tingkat/rombel/status/field dengan cast `c.grade_level::int`) dan `dapodik_compare_resolve` (`copy_to_sim`, `acknowledge`, `pending_dapodik` + audit) |
| Frontend & Navigasi | `src/lib/sync-package.ts` (parser paket v2.0 JSON/CSV + whitelist/forbidden keys), `src/pages/import/SinkronDapodikPage.tsx`, `src/pages/import/DapodikComparePage.tsx`, `src/navigation.ts`, `src/App.tsx` |

---

## 30. Fase 3 Biodata Rapor Digital & Pengaturan Kepala Sekolah (2026-12-13) - DIJALANKAN LOKAL, E2E 282 LULUS / 0 GAGAL

**Status:** selesai dan terverifikasi lokal (2026-12-13): `npm run db:reset` menerapkan 61 migrasi tanpa error, `npm test` = 7 PASS (`biodata-format.test.ts`), `npm run typecheck` bersih, `npm run build` sukses (1.42 MB), dan `node scripts/test-e2e.mjs` = **282 lulus, 0 gagal** (+27 uji baru dari Fase 3).

| Komponen | Isi |
|---|---|
| `20261213120000_biodata_rpc_and_regions.sql` | Kolom `biodata_supplements.dusun`, seed 43 wilayah Karawang (untuk sekolah NPSN 20217931), `can_view_student_photo_path`, policy `student_photos_select_ortu`, 11 fungsi/RPC pengaturan (`_biodata_resolve_ay`, `is_biodata_period_open`, `resolve_active_kepsek`, `biodata_settings_get`, `biodata_period_upsert`, `biodata_print_settings_save`, `biodata_kepsek_save`, `biodata_kepsek_delete`, `biodata_region_upsert`, `biodata_region_delete`, helper internal), 10 RPC biodata RBAC (`biodata_list`, `biodata_detail`, `biodata_batch_print_data`, `biodata_save_student`, `biodata_save_guardian`, `biodata_submit`, `biodata_validate`, `biodata_finalize`, `biodata_unlock`) |
| `supabase/seed.sql` | Seed 48 wilayah Kab. Karawang pada `region_reference` untuk pengujian lokal pasca `db reset` |
| Frontend & Navigasi | `src/lib/biodata-format.ts` (+7 unit tests), `src/lib/biodata-types.ts`, `src/lib/signed-urls.ts`, `src/components/BiodataSheet.tsx` (cetak A4 + watermark `DRAFT`), `src/pages/BiodataPage.tsx`, `src/pages/BiodataFormPage.tsx` (5 tab, Kategori 1 terkunci, Status Hidup Ayah/Ibu, validasi Wali), `src/pages/BiodataPrintPage.tsx` (batch chunk 50), `src/pages/systems/BiodataSettingsPage.tsx` (periode, Kepsek 3 tahun default + TTD PNG transparan di `school-assets`, logo/stempel, wilayah), `src/navigation.ts`, `src/App.tsx`, `src/index.css` |

---

## 31. Fase 4 Portal Orang Tua (2026-12-14) - DIJALANKAN LOKAL, COMMIT `fac88c6`

**Status:** RPC backend selesai dan di-commit (2026-12-14, commit `fac88c6`). Frontend portal orang tua belum diimplementasikan (menunggu sesi berikutnya).

| Komponen | Isi |
|---|---|
| `20261213130000_guardian_portal_rpc.sql` | 10 RPC lengkap untuk portal orang tua: `guardian_generate_accounts` (batch buat akun `ortu-<NIPD>` + link otomatis + audit per siswa), `guardian_reset_password` (reset 1 akun ortu), `guardian_list_accounts` (daftar akun ortu dengan jumlah anak tertaut), `guardian_create_link_code` (buat kode tautan 6 digit, valid 7 hari), `guardian_redeem_link_code` (redeem kode tautan dari UI login ortu), `guardian_set_active` (aktif/nonaktif akun ortu), `parent_children_overview` (daftar anak tertaut dengan biodata ringkas), `parent_child_profile` (detail anak: identitas + foto + biodata + wali), `parent_child_biodata` (form biodata anak untuk ortu), `parent_child_assessment_results` (hasil LJO anak) |
| Kategori 2 untuk ortu | Field yang dapat diedit ortu (via `parent_child_biodata`): `address`, `rt`, `rw`, `kelurahan`, `kecamatan`, `phone_home`, `phone_mobile`, `child_order`, dan data wali (`father_name`, `father_occupation`, `mother_name`, `mother_occupation`, `guardian_name`, `guardian_occupation`) |
| Audit | Semua operasi ortu tercatat di `audit_logs` dengan `metadata.acting_as` (ayah/ibu/wali) |
| Frontend | Belum diimplementasikan; menunggu sesi berikutnya |

---

## 32. Bug Fixes & UI Improvements (2026-12-14) - DIJALANKAN LOKAL, COMMIT TBD

**Status:** Blok A & B selesai diimplementasikan (2026-12-14), siap commit. Blok B2 & C (migrasi DB) siap, frontend implementasi belum dimulai.

### **Blok A: Fix Bug Limit 1000 Baris**

| Komponen | Isi |
|---|---|
| `src/lib/fetch-all.ts` | Fungsi baru `fetchAllRpcRows<T>(rpcName, params, batchSize)` untuk RPC pagination bypass PostgREST `max_rows=1000` dengan `.range()` loop |
| `src/pages/BiodataPage.tsx` | Gunakan `fetchAllRpcRows` untuk `biodata_list` + tambah `onDoubleClick` handler (Admin/Walas only) untuk langsung ke form edit |
| `src/pages/BiodataPrintPage.tsx` | Gunakan `fetchAllRpcRows` untuk load classrooms (ganti `.limit(2000)`) |
| `src/pages/RombelPage.tsx` | MembersModal pakai `fetchAllRows` (ganti `.limit(2000)`) |

### **Blok B: UI/UX Improvements**

| Komponen | Isi |
|---|---|
| `src/components/Layout.tsx` | Hapus watermark "Tahap B": footer "Data dilindungi Row Level Security" (tanpa "· Tahap B"), modal Info "0.4.0" (tanpa "(Tahap B)"), sidebar "Data Referensi & Akun" (tanpa "Tahap B —") |
| `src/components/BiodataSheet.tsx` | Grid 3 kolom (kiri kosong, tengah foto 3x4 left-aligned, kanan TTD Kepsek dengan justify-start) |
| `src/index.css` | CSS print: sembunyikan footer, background putih paksa untuk `main` dan `.biodata-sheet`, border tabel hitam |

### **Blok B2: Database Migration (Reset Password Massal)**

| Migrasi | Isi |
|---|---|
| `20261214020000_batch_reset_password.sql` | RPC `admin_batch_reset_password(user_ids[], password)` untuk batch reset Guru/Siswa/Orang Tua (maks 100 akun/batch, tolak admin/superadmin/operator/kepsek, audit per akun, return hasil detail per user_id) |

**Frontend implementasi:** Belum dimulai. Rencana:
- `src/pages/systems/UsersPage.tsx`: Tambah state multiselect + modal batch reset + cetak kartu akses (untuk Guru & Siswa)
- `src/pages/systems/GuardianManagementPage.tsx`: Enhancement batch reset (untuk Orang Tua)

### **Blok C: Database Migration (Field Mappings v2.0 & Kelengkapan-Biodata)**

| Migrasi | Isi |
|---|---|
| `20261214030000_biodata_category2_expansion.sql` | 7 field Kategori 2 baru: `admitted_date` (tanggal masuk sekolah), `admitted_class` (diterima di kelas), `dusun`, `jenis_tinggal`, `kode_pos`, `alat_transportasi`, `jenis_pendaftaran`. Total field Kategori 2: **22 field** (address, rt, rw, kelurahan, kecamatan, dusun, kode_pos, previous_school, child_order, phone_home, phone_mobile, father_name, father_occupation, mother_name, mother_occupation, guardian_name, guardian_occupation, admitted_date, admitted_class, jenis_tinggal, alat_transportasi, jenis_pendaftaran). `CREATE OR REPLACE` untuk `dapodik_compare_rows` (tambah field labels baru), `biodata_save_student` (terima field baru di Kategori 2), `dapodik_sync_preview` & `dapodik_sync_apply` (perbarui `v_keys` array dengan 20 field Kategori 2 untuk sinkron WebService). RPC `dapodik_import_kelengkapan_biodata(p_rows jsonb)` untuk import manual Excel Kelengkapan-Biodata (key NIPD, 10 field suplemen: RT/RW/Dusun/Kelurahan/Kecamatan/Kode Pos/Jenis Tinggal/Alat Transportasi/Diterima di Kelas/Diterima Pada Tanggal → Kategori 2 source dapodik). Helper `_biodata_sync_compare_status` untuk hitung status banding (match/diff/acknowledged) |

**Frontend implementasi:** Belum dimulai. Rencana:
- Update `D:\GitHub\dokumen\dapodik-dashboard\src\opsia.php`: Map `tanggal_masuk_sekolah` → `admitted_date`, `jenis_pendaftaran_id_str` → `jenis_pendaftaran`
- Update `src/lib/sync-package.ts`: Tambah `admitted_date`, `jenis_pendaftaran` ke `CAT2_KEYS`, fungsi `normDate`
- Buat `src/pages/import/KelengkapanBiodataImportPage.tsx`: Parser Excel/CSV + preview + apply
- Update `src/App.tsx`: Tambah route `/import/kelengkapan-biodata`
- Update `src/navigation.ts`: Tambah menu "Kelengkapan-Biodata" di grup Import Dapodik
- Update `src/pages/import/DapodikComparePage.tsx`: Tambah opsi field baru di FIELD_OPTIONS
- Update `src/pages/BiodataFormPage.tsx`: Tambah input Kode Pos, Alat Transportasi, Jenis Pendaftaran di Tab Alamat
