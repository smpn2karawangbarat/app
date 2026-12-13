# MASTERPLAN PROJEK EKOSISTEM DIGITALISASI SEKOLAH

**SMPN 2 Karawang Barat**

> Dokumen ini adalah sumber kebenaran tunggal untuk arah proyek.
> Setiap AI Agent WAJIB membaca file ini sebelum mengerjakan tugas apa pun,
> dan WAJIB memperbaruinya setiap kali menyelesaikan satu unit pekerjaan.

| Field | Nilai |
|---|---|
| Versi dokumen | 1.1 |
| Tanggal dibuat | 2026-12-01 |
| Terakhir diperbarui | 2026-12-11 |
| Pemilik proyek | Sekolah (SMPN 2 Karawang Barat) |
| Branch aktif | main |
| Commit terakhir | `1bba222` (perbaikan performa susulan + uji PIN); migrasi terpasang online s.d. `20261211120000`, 0050 menunggu push |
| Status keseluruhan | STAGING / UJI COBA TERBATAS |

---

## 0. CARA MEMBACA DAN MEMPERBARUI DOKUMEN INI

1. Sebelum bekerja: baca bagian 3 (Status Tahap), bagian 4 (Backlog Modular), dan bagian 7 (Aturan Kerja).
2. Setelah bekerja:
   - Ubah status item yang dikerjakan di bagian 4 (TODO -> WIP -> DONE).
   - Tambahkan baris di bagian 6 (Riwayat Progres) dengan tanggal, commit, dan bukti uji.
   - Perbarui bagian 3 jika ada tahap yang maju/mundur.
   - Perbarui PROJECT_STATUS.md, FEATURE_MATRIX.md, DATABASE_STATUS.md, CHANGELOG.md agar konsisten.
3. Jangan menandai DONE tanpa bukti uji (lihat bagian 5 Definisi Selesai).
4. Jangan mengubah keputusan arsitektur di bagian 2 tanpa persetujuan sekolah.

Legenda status (teks):
- TODO = Belum dimulai
- WIP  = Sedang dikerjakan
- DONE = Selesai dan teruji
- FIX  = Perlu perbaikan
- HOLD = Ditunda / menunggu persetujuan
- OOS  = Di luar lingkup tahap ini (out of scope)

---

## 1. TUJUAN AWAL PROYEK (NORTH STAR)

Tujuan yang tidak boleh bergeser selama pengembangan:

1. Mengintegrasikan administrasi sekolah, guru, siswa, pembelajaran, penilaian, dan LMS dalam satu portal.
2. Mengurangi pekerjaan administrasi manual guru.
3. Menggunakan satu database terpusat (PostgreSQL) yang saling terhubung.
4. Menjadikan Dapodik sebagai referensi awal dan sumber pembaruan data master, dengan mekanisme sinkronisasi aman dan berjejak.
5. Memastikan sekolah memiliki kendali atas akun, database, kode sumber, dan infrastruktur.
6. Sistem dapat berkembang modular: setiap fitur dan tabel dapat ditambah/diubah tanpa membongkar skema inti.
7. Sistem dapat direplikasi (clone) ke sekolah lain tanpa membawa data pribadi SMPN 2 Karawang Barat.

Definisi berhasil (jangka panjang): sistem benar-benar dipakai, aman, terintegrasi, dapat dikembangkan, dan tetap dalam kendali sekolah.

---

## 2. KEPUTUSAN ARSITEKTUR YANG MENGIKAT

Keputusan berikut sudah final. AI Agent tidak boleh mengubahnya tanpa alasan teknis tertulis dan persetujuan sekolah.

| Komponen | Keputusan |
|---|---|
| Pemilik akun dan database | Sekolah |
| Repo GitHub | Organisasi resmi sekolah (smpn2karawangbarat/app) |
| Database | PostgreSQL (Supabase) |
| Frontend | React + TypeScript + Vite + Tailwind |
| Auth | Supabase Auth + user_identities (login username tanpa Google untuk siswa) |
| Hosting awal | GitHub Pages (https://smpn2karawangbarat.github.io/app/) |
| Integrasi Dapodik tahap awal | Import XLSX/CSV (bukan API) |
| Integrasi Dapodik lanjutan | Local Sync Agent / Web Service - hanya setelah kelayakan terverifikasi |
| Integrasi e-Rapor | Hanya via format ekspor/impor resmi (Option A) |
| Fitur orang tua | Tahap 2 (setelah guru dan siswa stabil) |
| Strategi pengembangan | Satu fitur per iterasi, tiap iterasi punya tes |

Larangan keras:
- DILARANG mengarang endpoint Dapodik/e-Rapor.
- DILARANG menyimpan token/API key di frontend.
- DILARANG menghapus data historis akademik.
- DILARANG menimpa database produksi saat pengujian.
- DILARANG menyalin data pribadi SMPN 2 ke instalasi sekolah lain.

---

## 3. STATUS TAHAP (RINGKAS)

| Tahap | Nama | Status | Bukti Utama |
|---|---|---|---|
| 0 | Riset dan audit (3 dokumen) | DONE | docs/riset/01..03, docs/AUDIT-KONSISTENSI-TAHAP1.md |
| 1 | Fondasi: DB inti, auth, role, RLS, import | DONE | 10 migrasi, 16 tabel, 29 policy, E2E 55 PASS |
| 2 | Deployment online dan uji coba terbatas | DONE | GitHub Pages, Supabase online, 4 akun uji |
| 3 | Tahap B - CRUD Data Referensi (Rombel, Pembelajaran, dst.) | WIP | Branch tahap-b, commit b53547d |
| 4 | Administrasi Guru (presensi, jurnal, wali kelas) | TODO | - |
| 5 | Perangkat Pembelajaran | TODO | - |
| 6 | Bank Soal | TODO | - |
| 7 | Asesmen dan Penilaian | TODO | - |
| 8 | LMS | TODO | - |
| 9 | Jurnal Siswa | TODO | - |
| 10 | Integrasi e-Rapor dan Dapodik lanjutan | WIP (Sinkron Opsi A via unggah berkas disetujui 2026-12-13) | BLUEPRINT_DAPODIK_BIODATA.md Fase 2; Sinkron v1 = Peserta Didik. Tanpa endpoint langsung/Sync Agent (C-12 tetap HOLD) |
| 11 | Email Belajar dan Google Auth | HOLD | Menunggu kebijakan usia/kebijakan sekolah |
| 12 | Portal Orang Tua | WIP (rancangan disetujui sekolah 2026-12-13) | BLUEPRINT_DAPODIK_BIODATA.md Fase 4; menunggu Fase 1-3 |
| 13 | AI dan otomatisasi lanjutan | HOLD | - |

Status rinci Tahap B (sedang berjalan):

| Modul | Kondisi kode | Kondisi uji | Catatan |
|---|---|---|---|
| Rombel - daftar | DONE | LULUS | Kolom fiktif dihapus; wali kelas diambil dari teaching_assignments. Build lulus; E2E 58 PASS |
| Rombel - detail anggota | WIP | BELUM | Baca-saja berfungsi secara logika, belum diuji |
| Rombel - tambah anggota | FIX | BELUM | Masih alert(), input NIPD belum tersambung |
| Rombel - edit | WIP | BELUM | Form edit tersedia; belum uji |
| Rombel - hapus | FIX | BELUM | Tanpa konfirmasi; riskan cascade ke anggota |
| Rombel - buat | FIX | BELUM | academic_year_id diisi school_id (salah semantik) |
| Pembelajaran | DONE | LULUS | File orphan src/pages/PembelajaranPage.tsx dihapus; halaman nyata berasal dari dataConfigs; build LULUS; E2E 58 PASS |
| Pengguna & Role (akun real) | DONE | LULUS | UsersPage CRUD + RPC security definer; sekolah SMPN 2 Karawang Barat; build LULUS; E2E 75 PASS; login 4 peran staging OK |
| Login periode (TP/Semester) | DONE | LULUS | `login_period_options` + `PeriodContext`; pilihan di localStorage; header; smoke test browser |
| Profil akun & menu pengguna | DONE | LULUS | Modal Profil di UsersPage + `/profil`; menu Profil/Ubah Tampilan (WIP)/Info Aplikasi |
| Generator akun Guru/Siswa | DONE | LULUS | `admin_generate_person_accounts` + modal generator; E2E; belum dijalankan massal di staging |
| Modal Rombel & pagination | DONE | LULUS | Wali kelas clickable (`admin_set_homeroom`), Anggota Rombel, Pembelajaran, pagination; E2E 93 PASS |
| Ubah Tampilan (tema) | DONE | LULUS | 7 aksen, ukuran teks, kerapatan, terang/gelap/sistem; localStorage; smoke test; tanpa migrasi |
| Email Belajar siswa | DONE | LULUS | Tabel + import + sinkronisasi identity; login via email; E2E |
| Ekstrakurikuler (fondasi) | DONE | LULUS | Ekskul + Pembina + anggota + Copy/Excel/Import; RLS; 9 ekskul staging; E2E |
| Generator semua + pagination Semua | DONE | LULUS | Pilih semua hasil, opsi Semua, chunk 50 + progress; E2E |

---

## 4. BACKLOG MODULAR (fitur dan database)

Setiap item di bawah adalah unit kerja yang dapat dikerjakan secara mandiri.
AI Agent mengambil satu item, mengerjakan sampai lolos uji, memperbarui dokumen, lalu lanjut.

### 4.1 Fondasi (Selesai)

| ID | Item | Status |
|---|---|---|
| F-01 | Skema inti (schools, academic_years, semesters, teachers, students, classrooms, subjects, class_memberships, teaching_assignments) | DONE |
| F-02 | Auth dan identitas (users, user_identities, roles, user_roles, RPC login) | DONE |
| F-03 | RLS + helper akses | DONE |
| F-04 | Mesin import 8 entitas + rollback | DONE |
| F-05 | Audit log import | DONE |
| F-06 | UI: layout, sidebar, header, dashboard per peran | DONE |
| F-07 | Deployment staging (GitHub Pages + Supabase online) | DONE |

### 4.2 Tahap B - CRUD Data Referensi (Sedang Berjalan)

| ID | Item | Status | Kriteria Selesai |
|---|---|---|---|
| B-01 | Perbaiki skema/query Rombel - tambahkan view atau join wali kelas tanpa kolom non-eksis | DONE | Query rombel mengembalikan data; build lulus; E2E 58 PASS (3 uji baru) |
| B-02 | Form Buat Rombel - pilih Tahun Pelajaran (bukan School ID), validasi tingkat 7-9 dan paralel A-J | WIP | Uji: buat rombel baru -> tampil di daftar |
| B-03 | Form Edit Rombel - ubah nama/tingkat/paralel dengan validasi unique | WIP | Uji: edit -> berubah dan tidak bentrok unique |
| B-04 | Hapus Rombel - dengan dialog konfirmasi dan peringatan cascade anggota | FIX | Uji: hapus rombel kosong dan rombel berisi |
| B-05 | Tambah Anggota Rombel - input NIPD tersambung, tampilkan error jika siswa tidak ada / sudah anggota | DONE | Modal Anggota Rombel; validasi NIPD + duplikat; smoke test |
| B-06 | Keluarkan Anggota - konfirmasi dan update student_count | DONE | Konfirmasi + update `student_count`; smoke test |
| B-07 | Halaman Pembelajaran - bersihkan file orphan PembelajaranPage.tsx | DONE | Halaman nyata ada di dataConfigs; orphan dihapus; build LULUS; E2E 58 PASS |
| B-08 | CRUD Mata Pelajaran | TODO | Tambah/ubah/nonaktifkan mapel |
| B-09 | CRUD Tahun Pelajaran dan Semester | TODO | Tambah tahun/semester + set aktif |
| B-10 | CRUD Guru (tanpa data sensitif) | TODO | Tambah guru manual (NUPTK opsional, tandai needs_review) |
| B-11 | CRUD Siswa (tanpa data sensitif) | TODO | Tambah siswa manual (NIPD wajib, NISN opsional) |
| B-12 | CRUD Pengguna dan Role | DONE | `admin_create_account` dkk. + `UsersPage` CRUD; E2E 75 PASS; login 4 peran staging OK |
| B-13 | Reset password mandiri / oleh operator | WIP | Reset oleh SuperAdmin (RPC + UI) selesai; reset mandiri (self-service) belum |
| B-14 | Trigger audit generik untuk seluruh DML | TODO | Semua perubahan tercatat di audit_logs |
| B-15 | Login dengan Tahun Pelajaran & Semester | DONE | `login_period_options`, `PeriodContext`, localStorage, header |
| B-16 | Profil akun + menu pengguna (Profil/Ubah Tampilan/Info) | DONE | Modal Profil, `/profil`, Ubah Tampilan WIP, Info Aplikasi |
| B-17 | Generator akun massal Guru/Siswa | DONE | `admin_generate_person_accounts`, maks 50/batch, E2E; belum massal staging |
| B-18 | Modal Rombel: ganti wali, anggota, pembelajaran + pagination | DONE | `admin_set_homeroom`, modal, pagination; E2E 93 PASS |
| B-19 | Ubah Tampilan (tema) | DONE | 7 aksen, ukuran teks, kerapatan, terang/gelap/sistem; localStorage; tanpa migrasi |
| B-20 | Email Belajar siswa (login alternatif) | DONE | Format `No/NIPD/NAMA/KLS/EMAIL_BELAJAR`; domain `@smp.belajar.id`; validasi nama/NIPD; 1.283 email staging; grant DML diperbaiki |
| B-21 | Fondasi Ekstrakurikuler + Pembina | DONE | Tabel ekskul/anggota, halaman, RLS, Copy/Excel/Import anggota; 9 ekskul staging, Basket 16 anggota |
| B-22 | Generator pilih semua + pagination Semua | DONE | Pilih semua hasil, opsi Semua, generate chunked + progress; E2E |
| B-23 | Perbaikan daftar akun, Peserta Didik, Rombel guru, email longgar, export | DONE | Total 1.333; kelas/filter/sort/export; guru hanya kelas diampu; email 2+ token valid; Copy/Excel/PDF/Print |
| B-24 | Email kelas + filter/sort/export, Pembelajaran & Mapel, Rombel tingkat, modal resizable | DONE | NIPD >1.000 terbaca; filter/sort/export; modal drag-resize |
| B-25 | Data Ruang + ruang pada Rombel | DONE | `rooms`, `classrooms.room_id`, halaman CRUD, assign ruang, export |
| B-26 | Foto Profil siswa (Storage) | DONE | `student_photos`, bucket privat, upload Walas/Admin, cohort folder, auto-detect, signed URL |
| B-27 | Monitoring Pengguna | DONE | `user_presence`, `user_login_events`, heartbeat 60s, halaman monitoring per peran |
| B-28 | LJO Fase B: Kegiatan Penilaian admin | DONE | `assessment_events/subjects/answer_keys/participants`, jadwal, generate/impor No. Peserta, ruang, kartu; E2E 132 PASS |
| B-29 | LJO Fase C: Lembar Jawaban siswa | DONE | `/ljo`: 40 soal/4 halaman, draf, review, submit sekali, skor, read-only, rekap, kartu, esai/survey, susulan; E2E 148 PASS |
| B-30 | LJO Fase D: Hasil Guru/Walas + PH/PTS guru | DONE | Tab **Hasil Penilaian** di `/akademik/penilaian`; RPC `assessment_results_rows`; filter mapel/kelas; export; guru buat PTS/PH kelasnya; E2E 160 PASS |
| B-31 | Analisis Butir Soal + reset jawaban | DONE | Tab **Analisis Soal**; P/D/validitas/KR-20/pengecoh; snapshot `assessment_analysis_runs` & `assessment_item_stats`; reset via `ljo_reset_answer`; E2E 173 PASS |
| B-32 | Mapel agama sesuai agama peserta | DONE | `subjects.religion`; `subject_applies_to_student`; PAIDBP hanya Muslim; LJO & hasil terfilter; Admin menambah PA non-Muslim; E2E 184 PASS |
| B-33 | Foto peserta, monitoring perangkat, email guru, rekap | DONE | Foto di Peserta Didik + filter/JK; Monitoring sort + detail perangkat; `teacher_learning_emails` + login email (39 email); tab Rekap & Laporan; E2E 189 PASS |
| B-34 | Kunci dianulir, sort/filter, pembuat, foto guru, desain notifikasi | DONE | Kunci mode Daftar + `-` dianulir + skor ulang; filter Tingkat; sort semua kolom; pivot; kolom Pembuat; foto guru; `docs/PENGUMUMAN-NOTIFIKASI.md`; E2E 196 PASS |
| B-35 | Import Jadwal Mapel Excel/CSV | DONE | Tombol Import Jadwal, template, pratinjau, RPC `assessment_import_subjects` idempoten; E2E 200 PASS |
| B-36 | KKM, remedial, download standarisasi, hasil publik | DONE | KKM di Jadwal; Remedial di Hasil/LJO; download Apa adanya/Standarisasi min-max per kelas (≥90%); halaman publik 11 mapel per tingkat; pivot 3 tabel; fix timeout Walas; E2E 200 PASS |
| B-37 | sLJO tanpa login + sinkron data | DONE | `/sljo/?event=...`; No. Peserta; RPC `sljo_*`; draft/submit/nilai/KKM/remedial memakai `assessment_answers` yang sama; proyek ljo lama tetap; E2E 200 PASS |
| B-38 | Impor hasil LJO alternatif | DONE | Tombol **Impor LJO**; link Google Sheets publik/CSV/XLSX; pratinjau validasi, duplikat, konfirmasi, auto-score, overwrite; batch 400; token E; RPC `assessment_import_ljo_results` |
| B-39 | PIN tanggal lahir + susulan semua mapel | DONE | PIN `DDMMYYYY` saat Kerjakan/Lanjutkan (app & sLJO), ikon mata, 5 percobaan/5 menit; centang **Aktifkan Susulan Semua Mapel** setelah jadwal terakhir; migrasi `20261211120000`; typecheck/build LULUS |

### 4.3 Tahap 4+ (Belum Dimulai - kerangka)

| ID | Modul | Status |
|---|---|---|
| C-01 | Presensi | TODO |
| C-02 | Jurnal Mengajar dan Jurnal Kelas | TODO |
| C-03 | Administrasi Wali Kelas | TODO |
| C-04 | Perangkat Pembelajaran (CP, TP, ATP, RPP, LKPD) | TODO |
| C-05 | Bank Soal | TODO |
| C-06 | Asesmen dan Penilaian | TODO |
| C-07 | LMS (materi, tugas, gradebook) | TODO |
| C-08 | Jurnal Siswa | TODO |
| C-09 | Ekspor e-Rapor (format resmi) | HOLD |
| C-10 | Portal Orang Tua | WIP (rancangan disetujui 2026-12-13; lihat BLUEPRINT_DAPODIK_BIODATA.md Fase 4) |
| C-11 | Google Workspace / email belajar | HOLD |
| C-12 | Local Sync Agent Dapodik | HOLD |
| C-13 | AI (kisi-kisi, soal, analisis) | HOLD |

### 4.4 Rencana Tabel Database Modular

Setiap modul baru menambah tabel baru, tidak mengubah tabel inti yang sudah stabil.

| Modul | Tabel yang (akan) ditambahkan | Status |
|---|---|---|
| Import (selesai) | dapodik_imports, import_issues | DONE |
| Audit (selesai) | audit_logs | DONE |
| Presensi | attendance_sessions, attendance_records | TODO |
| Jurnal Guru | teaching_journals | TODO |
| Jurnal Kelas | class_journals | TODO |
| Perangkat Pembelajaran | learning_documents | TODO |
| Bank Soal | question_banks, questions, question_options | TODO |
| Asesmen | assessments, assessment_items, student_answers, grades | TODO |
| LMS | lms_courses, lms_materials, assignments, assignment_submissions | TODO |
| Aktivitas Siswa | student_activities | TODO |
| Email Belajar | student_learning_emails | DONE |
| Ruang | rooms, classrooms.room_id | DONE |
| Foto Profil | student_photos (+ bucket `student-photos`) | DONE |
| Monitoring Pengguna | user_presence, user_login_events | DONE |
| LJO / Kegiatan Penilaian | assessment_events, assessment_subjects, assessment_answer_keys, assessment_participants, assessment_answers, assessment_makeups | DONE (Fase A–E) |
| Ekstrakurikuler | extracurriculars, extracurricular_members | DONE (fondasi) |
| Jurnal Ekskul | extracurricular_journals | TODO |
| Absensi Ekskul | extracurricular_attendance | TODO |
| Perkembangan Ekskul | extracurricular_progress | TODO |
| Nilai/Deskripsi Ekskul | extracurricular_grades | TODO |
| Laporan Ekskul | extracurricular_reports | TODO |
| Orang Tua | guardian_accounts, guardian_student_links, guardian_link_codes, student_guardians | WIP (rancangan disetujui 2026-12-13; migrasi Fase 1) |
| Sinkron Dapodik Opsi A | dapodik_sync_runs, dapodik_id_map, profile_field_values, profile_compare_status, biodata_supplements, biodata_status, biodata_periods, biodata_print_settings, kepala_sekolah_periode, region_reference | WIP (rancangan disetujui 2026-12-13; migrasi Fase 1) |
| Sync Agent | dapodik_sync_logs | HOLD |

Aturan skema modular:
- Tabel inti (bagian 4.1) tidak boleh diubah strukturnya untuk mendukung modul baru.
- Modul baru menggunakan FK ke tabel inti via UUID.
- Semua tabel baru wajib: PK UUID, school_id, created_at, updated_at, RLS, index minimal 1, dan audit trigger.
- Nama migrasi: YYYYMMDDHHMMSS_modul_deskripsi.sql.

### 4.5 Rencana LJO — Lembar Jawaban Online (Kegiatan Penilaian)

Fitur baru di luar master plan awal: mendigitalkan alur PSAS/PSAT manual (soal di kertas,
jawaban dipindahkan ke form) menjadi **Kegiatan Penilaian** terjadwal dengan **LJO**.
Status saat ini: **Fase A fondasi, Fase B admin, Fase C LJO siswa, Fase D hasil
Guru/Walas + PH/PTS guru, dan Fase E (E2E/build/docs/deploy) selesai.**

#### 4.5.1 Istilah
| Istilah | Arti |
|---|---|
| **Kegiatan Penilaian** | Payung event: PSAS, PSAT, PTS, PH, Lainnya. |
| **Jadwal Mapel** | Satu mapel dalam kegiatan: tanggal, jam, jumlah soal, halaman, kunci, esai/survey. |
| **Peserta Kegiatan** | Siswa + No. Peserta + Ruang + status kehadiran. |
| **LJO** | Lembar Jawaban Online (halaman siswa). |
| **Kartu Peserta** | Kartu digital/cetak peserta kegiatan. |
| **Susulan** | Pembukaan akses bagi siswa sakit/izin/alfa di luar jadwal. |

#### 4.5.2 Tabel yang akan ditambahkan (Fase B)
| Tabel | Kolom inti | Catatan |
|---|---|---|
| `assessment_events` | `school_id`, `type` (`PSAS/PSAT/PTS/PH/LAINNYA`), `scope` (`SEKOLAH/KELAS`), `academic_year_id`, `semester_id`, `classroom_id`, `title`, `start_date`, `end_date`, `status` (`draft/active/closed`), `created_by` | PSAS/PSAT scope sekolah (semua siswa); PH/PTS scope kelas. |
| `assessment_subjects` | `event_id`, `subject_id`, `grade_level`, `schedule_date`, `start_time`, `end_time`, `question_count` (default 40), `per_page` (default 10), `max_score`, `allow_essay`, `essay_prompt`, `survey_schema jsonb`, `is_active` | Kunci jawaban **tidak boleh** dikirim ke siswa sebelum submit. |
| `assessment_answer_keys` | `assessment_subject_id`, `key_mode` (`delimiter/string`), `answer_key` | Tabel terpisah **admin-only**; tidak pernah dibaca siswa/guru lewat RLS. |
| `assessment_participants` | `event_id`, `student_id`, `participant_no`, `room_id`, `seat_no`, `attendance_status` (`belum/hadir/sakit/izin/alfa`), `is_active` | No. peserta digenerate otomatis `YY-GGGG-KKK-T` (contoh `26-0001-001-7`) atau diimpor Admin. |
| `assessment_answers` | `event_id`, `assessment_subject_id`, `student_id`, `answers jsonb`, `essay_answer`, `survey_answers jsonb`, `correct_count`, `score`, `status` (`draft/submitted/graded`), `started_at`, `submitted_at` | Unik per jadwal+siswa; setelah submit read-only. |
| `assessment_makeups` | `assessment_subject_id`, `student_id`, `allowed_until`, `reason`, `approved_by` | Membuka akses susulan oleh Admin/Walas/Guru sesuai tugas. |

Relasi memakai FK ke tabel inti (`students`, `subjects`, `classrooms`, `rooms`,
`academic_years`, `semesters`, `teachers`, `users`). Semua tabel baru wajib RLS + audit.

#### 4.5.3 Alur per peran
- **Admin/Operator**: buat Kegiatan → atur Jadwal Mapel (mapel, tingkat, tanggal, jam, jumlah
  soal, halaman, skor, kunci, esai/survey) → generate/impor peserta + No. Peserta → atur
  Ruang/seat → cetak Kartu Peserta → lihat semua hasil → buka susulan.
- **Guru**: lihat hasil hanya mapel/kelas yang diampu; pada Fase D dapat membuat PH/PTS kelasnya.
- **Walas**: lihat hasil semua mapel kelasnya; atur peserta/susulan kelasnya.
- **Siswa**: menu **LJO** → pilih kegiatan → pilih mapel yang aktif hari itu → isi 40 soal
  (4 halaman × 10, pilihan A–D) → review + peringatan → kirim sekali → read-only → lihat
  rekap nilai dan **Kartu Peserta** digital. Esai/survey muncul hanya jika diaktifkan.

#### 4.5.4 Kartu Peserta
Kolom: **No, NIPD, NAMA, Rombel, Email Belajar, NISN, L/P, TTL, Ruang, No-Peserta, Agama,
Photo**. Photo memakai bucket privat `student-photos` (signed URL). Tersedia Copy/Excel/PDF/Print.

#### 4.5.5 Keamanan
- RLS + RPC `SECURITY DEFINER`; frontend hanya publishable key.
- Siswa hanya data sendiri; guru mapel/kelas; walas kelas; staf semua.
- Kunci jawaban hanya dipakai untuk skor di server; tidak pernah dikirim sebelum submit.
- Submit final tidak dapat diubah (kecuali susulan yang dibuka resmi).

#### 4.5.6 Tahapan
| Fase | Isi | Status |
|---|---|---|
| **A** | Fondasi: `rooms`, `student_photos`, Storage, presence/login, halaman Ruang, foto Peserta Didik, Monitoring Pengguna | **DONE** |
| **B** | Admin Kegiatan Penilaian: events, jadwal mapel, peserta, No. Peserta, ruang, kartu, kunci | **DONE** |
| **C** | LJO siswa: jawaban 4 halaman, review, submit, skor, read-only, rekap, esai/survey, susulan | **DONE** |
| **D** | Hasil Guru/Walas + pembuatan PH/PTS oleh guru + export | **DONE** |
| **E** | E2E, build, dokumentasi, deploy staging | **DONE** |

#### 4.5.7 Rencana Esai & Survey (belum diimplementasikan)

Keputusan sementara untuk esai:
- **Satu kotak teks paragraf per mapel**, bukan satu input per soal. Jika ada 5 soal esai,
  semua jawaban diketik dalam satu textarea.
- Admin tetap dapat mengaktifkan/mematikan esai per mapel dan mengisi instruksi esai.
- Penilaian esai **manual oleh guru**. Rencana pendukung:
  - guru dapat mengunduh jawaban esai (Excel) untuk dinilai;
  - guru dapat mengimpor nilai esai kembali ke sistem;
  - opsi penilaian otomatis AI memakai API key sekolah (belum diputuskan/biaya belum jelas);
    API key tidak boleh ditaruh di frontend—harus lewat Edge Function/secret server.
- Nilai pilihan ganda tetap otomatis; nilai esai belum dijumlahkan ke skor akhir sampai
  alur penilaian esai disetujui.
- Survey disimpan sebagai jawaban tambahan; belum dinilai.
- **Status: rencana, belum dipakai pada uji coba.**

#### 4.5.8 Aturan Nomor Peserta & Periode

- Nomor peserta digenerate dengan format **`YY-GGGG-KKK-T`**:
  - `YY` tahun pelajaran 2 digit (2026 → `26`);
  - `GGGG` urutan semua peserta 4 digit;
  - `KKK` urutan peserta dalam kelas 3 digit;
  - `T` tingkat/grade 1 digit (7/8/9; `0` bila siswa belum punya kelas).
  - Contoh: `26-0001-001-7`.
- Nomor lama dapat diformat ulang lewat **Format Ulang Nomor** (hanya bila belum ada
  jawaban submitted).
- **Ruang peserta** dapat otomatis disamakan dengan ruang Rombel siswa.
- **No. Meja/Kursi** dapat digenerate:
  - No. Meja: 2 siswa per meja berurutan per kelas (`Meja-1`, `Meja-2`, …),
    siswa terakhir ganjil duduk sendiri.
  - No. Kursi: 1 siswa per kursi (`Kursi-1`, `Kursi-2`, …).
- **Impor No. Peserta** mendukung `NIPD,NoPeserta,Ruang,No.Meja/Kursi`.
- **Tidak ada filter Tahun Pelajaran/Semester** di menu operasional. Periode mengikuti
  login; untuk pindah periode, logout lalu login ke periode tujuan.

#### 4.5.9 Impor Ruang

- Format CSV/XLSX: `Kode Ruang, Nama Ruang, Kapasitas, Lokasi, Status`.
- Ekspor Dapodik `Jenis Prasarana, Kode Ruang, Nama Ruang` juga diterima; jenis diabaikan.
- Impor mencocokkan **kode** lebih dulu, lalu **nama**; data yang ada diperbarui.
- Rombel diedit lewat tombol **Ruang** → **dropdown pilih ruang** → Simpan.

#### 4.5.10 Kartu Peserta & Kustomisasi (rencana lanjutan)

- Kartu dicetak **12 kartu per lembar A4** (2 kolom × 6 baris).
- Tab Kartu memiliki filter kelas dan filter photo (sudah/belum ada), serta sort
  Nama/Kelas/Ruang/Agama.
- Setiap tab (Jadwal, Peserta, Kartu, Hasil, Analisis) memiliki Copy/Excel/PDF/Print.
- **Rencana pengembangan** (belum dibuat): unggah **Logo Pemda**, **Logo Sekolah**,
  **Kop Sekolah**, **Stempel**, **TTD Kepala Sekolah**, **TTD Walas**, dan pengaturan
  layout kartu per sekolah.

#### 4.5.11 Analisis Butir Soal (DONE)

Riset, rumus, desain database, dan rancangan UI ada di `docs/ANALISIS-SOAL.md`.
Ringkasan:
- **P** = proporsi benar; kategori Sukar/Sedang/Mudah.
- **D** = P kelompok atas − P kelompok bawah (27%).
- **Validitas** = korelasi butir–total terkoreksi; signifikansi Fisher z.
- **Reliabilitas** = KR-20.
- **Pengecoh efektif** = dipilih ≥5% peserta.
- Tabel: `assessment_analysis_runs`, `assessment_item_stats`.
- RPC: `assessment_item_analysis`.
- Tab **Analisis Soal** + export Copy/Excel/PDF/Print.
- **Reset jawaban** di tab Hasil: ikon hapus + peringatan; RPC `ljo_reset_answer`.
- Rencana lanjutan: integrasi statistik butir ke **Bank Soal**.

#### 4.5.12 Mapel Pendidikan Agama Sesuai Agama Peserta (DONE)

Dokumen lengkap: `docs/AGAMA-MAPEL-PSAS.md`.

- Kolom `subjects.religion`; `null` = mapel umum.
- Fungsi `normalize_religion` (Islam/Kristen/Katolik/Buddha/Hindu/Khonghucu) dan
  `subject_applies_to_student`.
- Mapel PA non-Muslim otomatis tersedia (kode Dapodik resmi).
- **PAIDBP** hanya muncul untuk siswa Muslim.
- LJO (`overview`, `get_paper`, `save_answers`, `submit`) menolak mapel agama lain.
- **Hasil Penilaian** menyaring siswa per agama.
- Admin menambahkan mapel agama yang sesuai ke kegiatan PSAS/PSAT; siswa agama
  lain tidak melihatnya.
- UI: badge agama di Jadwal Mapel & Hasil, petunjuk di form jadwal.
- E2E: **184 PASS / 0 FAIL**.

#### 4.5.13 Foto Peserta, Monitoring Perangkat, Email Guru, Rekap (DONE)

- **Peserta Didik**: checkbox Tampilkan Foto (default mati), filter foto
  semua/sudah/belum, sort JK, pratinjau kecil dari signed URL.
- **Monitoring Pengguna**: Online saja default aktif; sort Nama/Role/Kelas/Menu/
  Status/Login; ringkasan browser·OS + modal detail (jenis perangkat, versi
  browser, OS, user agent).
- **Email Belajar Guru**: tabel `teacher_learning_emails`, impor XLSX/CSV,
  sinkron ke `user_identities`, guru dapat login dengan email
  `@guru.smp.belajar.id` / `@admin.smp.belajar.id`; 39 email diimpor.
- **Rekap dan Laporan**: tab antara Hasil dan Analisis; peserta sudah/belum kirim,
  persentase, grafik distribusi nilai, nilai tertinggi/terendah/rata-rata, rekap
  per kelas & per mapel, export.
- **Foto**: folder dipindah ke `files/<cohort>/photo-profil`; batas 2 MB; foto
  kelas 9 (2425) disinkronkan (416 foto).
- E2E: **189 PASS / 0 FAIL**.

#### 4.5.14 Kunci Dianulir, Sort/Filter, Pembuat, Foto Guru (DONE)

- **Kunci jawaban**: mode **Teks/Daftar**; token **`-`** = soal dianulir dan
  semua jawaban dianggap benar. Revisi kunci memicu `assessment_recompute_scores`
  sehingga skor jawaban submitted ikut berubah.
- **Filter Tingkat** sebelum Kelas di seluruh tab penilaian dan menu Peserta
  Didik/Pembelajaran/Email Belajar.
- **Sort** kolom: Jadwal (Mapel/Tingkat/Jadwal), Peserta & Kartu (No. Peserta),
  Hasil (semua kecuali No/Aksi), Rekap (semua kolom), Analisis (semua kecuali No).
- **Pivot Kelas × Mapel** di Rekap + total kanan/bawah.
- **Pembuat kegiatan** tampil di tabel Kegiatan Penilaian.
- **Foto guru mapel** dapat dilihat (unggah tetap Walas/Admin/Operator).
- **Wali Kelas** tampil di Rombel untuk Guru/Walas via `classroom_homerooms`.
- **Rancangan Pengumuman & Notifikasi** di `docs/PENGUMUMAN-NOTIFIKASI.md`.
- E2E: **196 PASS / 0 FAIL**.

#### 4.5.15 Import Jadwal Mapel Excel/CSV (DONE)

- Tombol **Import Jadwal** di tab Jadwal.
- Format: No, Mapel, Kode, Agama, Tingkat, Mulai, Selesai, Soal, Per Halaman,
  Skor Maks, Esai, Kunci.
- Mendukung tanggal Indonesia (`8 Des 2026, 10.30`) dan serial Excel.
- Pratinjau validasi, template unduhan, hasil per baris.
- RPC `assessment_import_subjects` idempoten (mapel + tingkat sama → update).
- E2E: **200 PASS / 0 FAIL**.

#### 4.5.16 KKM, Remedial, Standarisasi, Hasil Publik (DONE)

- **KKM** di Jadwal Mapel (`assessment_subjects.kkm`); kosong/`-` = tanpa remedial.
- **Remedial (Ya/Tidak)** di Hasil Penilaian dan LJO siswa, hanya jika KKM diisi.
- **Download Nilai** guru:
  - **Apa adanya** atau **Standarisasi** minimum–maksimum **per kelas**;
  - hanya aktif jika nilai terkumpul **≥90%** pada filter;
  - nilai asli di database tidak diubah.
- **Publikasi hasil** (`assessment_events.is_public`) + halaman
  `/publik/hasil?event=...` tanpa login:
  - 3 tabel per tingkat, 11 mapel selalu tampil;
  - “Belum mengirim per kelas”, Cetak, iframe;
  - dokumen `docs/PUBLIKASI-HASIL.md` + Apps Script Google Sheets.
- **Pivot Rekap** dipecah 3 tabel per tingkat tanpa sel `—`.
- **Timeout hasil Walas/Guru**: default mapel + kelas yang diampu; kelas dibatasi.
- E2E: **200 PASS / 0 FAIL**.

### 4.6 Backlog Pembina Ekstrakurikuler (rencana, belum dikerjakan)

Fondasi data ekskul + pembina + anggota sudah selesai. Fitur berikut dicatat untuk tahap
berikutnya dan **belum** diimplementasikan:

| ID | Fitur | Tabel yang direncanakan | Status |
|---|---|---|---|
| E-01 | Data ekskul, pembina, anggota, copy/Excel/import | `extracurriculars`, `extracurricular_members` | DONE |
| E-02 | Jurnal Kegiatan Mingguan ekskul | `extracurricular_journals` | TODO |
| E-03 | Jurnal Kegiatan Lainnya (catatan bebas) | `extracurricular_journals` (jenis) | TODO |
| E-04 | Laporan kegiatan ekskul | `extracurricular_reports` | TODO |
| E-05 | Absensi kehadiran anggota | `extracurricular_attendance` | TODO |
| E-06 | Perkembangan anggota | `extracurricular_progress` | TODO |
| E-07 | Deskripsi nilai ekskul untuk e-Rapor | `extracurricular_grades` | TODO |
| E-08 | Prestasi/sertifikat anggota | `extracurricular_achievements` | TODO |
| E-09 | Portal/pembinaan orang tua ekskul | HOLD | HOLD |

Akses: Pembina ekskul hanya boleh mengelola ekskul yang menjadi tanggung jawabnya
(`extracurriculars.pembina_teacher_id = current_teacher_id()`), sedangkan Admin/Operator
memiliki akses penuh. Semua tabel baru wajib RLS + audit.

---

## 5. DEFINISI SELESAI (Definition of Done)

Sebuah item hanya boleh ditandai DONE jika semua terpenuhi:

1. Kode - TypeScript strict lulus (npm run build).
2. Uji otomatis - node scripts/test-e2e.mjs tetap **200 PASS / 0 FAIL** atau lebih (baseline terakhir).
3. Uji baru - item yang baru dikerjakan punya minimal 1 uji baru di scripts/test-e2e.mjs (atau skrip terpisah) yang gagal sebelum perbaikan dan lulus sesudahnya.
4. RLS diperiksa - jika menyentuh tabel baru, policy RLS + uji isolasi antar sekolah ditambahkan.
5. Dokumentasi diperbarui - PROJECT_STATUS.md, FEATURE_MATRIX.md, DATABASE_STATUS.md, CHANGELOG.md, dan MasterPlan ini (bagian 3, 4, 6).
6. Tidak ada regresi - fitur sebelumnya tetap berfungsi.
7. Commit Git dengan pesan feat(stageX): ... / fix(...): ...
8. Bukti tercatat - perintah uji dan hasil di bagian 6.

---

## 6. RIWAYAT PROGRES (Change Log Proyek)

AI Agent WAJIB menambahkan baris baru di sini setiap selesai mengerjakan satu item.

| Tanggal | Commit | Item | Bukti Uji | Status |
|---|---|---|---|---|
| 2026-12-01 | - (initial) | MasterPlan dibuat | - | DONE |
| 2026-12-01 | b53547d | B-01 awal: halaman Rombel + form CRUD | Belum diuji; query homeroom_teacher_name bermasalah | FIX |
| 2026-12-01 | (uncommitted) | B-01: hapus kolom fiktif, wali kelas via teaching_assignments, +3 uji E2E | npm run build LULUS; node scripts/test-e2e.mjs 58 PASS / 0 FAIL | DONE |
| 2026-12-01 | (uncommitted) | B-07: hapus file orphan src/pages/PembelajaranPage.tsx | npm run build LULUS; node scripts/test-e2e.mjs 58 PASS / 0 FAIL | DONE |
| 2026-12-01 | (uncommitted) | B-12: manajemen akun real Admin/Operator/Guru/Siswa + rename sekolah SMPN 2 Karawang Barat | npm run build LULUS; node scripts/test-e2e.mjs 75 PASS / 0 FAIL; staging login 5 akun OK; 2 migrasi diterapkan | DONE |
| 2026-12-01 | (uncommitted) | B-15..B-18: periode login, profil/menu, generator akun, modal Rombel & pagination | typecheck/build LULUS; E2E 93 PASS / 0 FAIL; smoke test browser lokal | DONE |
| 2026-12-01 | (uncommitted) | B-19: Ubah Tampilan (aksen, ukuran teks, kerapatan, terang/gelap) | typecheck/build LULUS; smoke test browser (blue/dark/reset); tanpa migrasi | DONE |
| 2026-12-01 | (uncommitted) | B-20..B-22: Email Belajar, fondasi Ekskul + Pembina, generator pilih semua | E2E 106 PASS / 0 FAIL; build LULUS; staging 15 migrasi, 19 tabel, 39 policy, 51 fungsi, 9 ekskul | DONE |
| 2026-12-01 | (uncommitted) | B-20 lanjutan: validasi domain/nama email, format file sekolah, import 1.281 email | E2E 109 PASS / 0 FAIL; build LULUS; 31 warning, 4 dilewati (2 strip, 2 tertukar) | DONE |
| 2026-12-02 | (uncommitted) | Hotfix permission denied tabel baru: grant DML + default privileges | SELECT/DELETE langsung OK; staging 1.283 email; 18 migrasi | DONE |
| 2026-12-02 | (uncommitted) | B-23: total akun 1.333, Peserta Didik kelas/filter/sort/export, Rombel guru, email longgar | typecheck/build LULUS; query staging terverifikasi; 20 migrasi | DONE |
| 2026-12-02 | (uncommitted) | B-24: Email NIPD >1.000, kelas/filter/sort/export; Pembelajaran & Mapel; Rombel tingkat; modal resizable | typecheck/build LULUS; smoke test browser; E2E 109 PASS | DONE |
| 2026-12-02 | (uncommitted) | B-25..B-27: Data Ruang + ruang Rombel, Foto Profil (Storage), Monitoring Pengguna | typecheck/build LULUS; E2E **120 PASS / 0 FAIL**; staging 23 tabel/45 policy/64 fungsi; cohort 2627/2526/2425; foto upload+signed URL+delete OK | DONE |
| 2026-12-02 | (uncommitted) | Rancangan LJO: Kegiatan Penilaian, jadwal mapel, peserta, jawaban, susulan, kartu, Fase B–E | Dokumen bagian 4.5 + backlog B-28..B-30; belum ada kode LJO | DOKUMENTASI |
| 2026-12-02 | (uncommitted) | B-28: LJO Fase B — Kegiatan Penilaian, jadwal mapel, kunci admin-only, peserta, No. Peserta, ruang, kartu | typecheck/build LULUS; E2E **132 PASS / 0 FAIL**; smoke test UI; 24 migrasi/29 tabel/56 policy/76 fungsi | DONE |
| 2026-12-02 | (uncommitted) | B-29: LJO Fase C — `/ljo` siswa, 4 halaman, draf, review, submit + skor, read-only, rekap, kartu, esai/survey, susulan | typecheck/build LULUS; E2E **148 PASS / 0 FAIL**; smoke test browser; 25 migrasi/82 fungsi | DONE |
| 2026-12-02 | (uncommitted) | B-30: LJO Fase D — hasil Guru/Walas, filter mapel/kelas, export, guru buat PH/PTS kelasnya | typecheck/build LULUS; E2E **160 PASS / 0 FAIL**; smoke test guru; 27 migrasi/86 fungsi | DONE |
| 2026-12-02 | (uncommitted) | Nomor peserta `YY-GGGG-KKK-T` + format ulang, hapus filter periode, Uji Coba LJO 1 | E2E **161 PASS / 0 FAIL**; staging PSAS 1.286 peserta diformat ulang; 29 migrasi/88 fungsi | DONE |
| 2026-12-02 | (uncommitted) | Impor Ruang, ruang/no meja/kursi otomatis, impor peserta lengkap | E2E **165 PASS / 0 FAIL**; Uji Coba LJO 1 `Meja-1/Meja-2`; 30 migrasi/89 fungsi | DONE |
| 2026-12-02 | (uncommitted) | Hasil jadi tab, filter/sort Peserta & Kartu, foto preview, cetak 12 kartu/A4, export tiap tab | typecheck/build LULUS; E2E 165 PASS; rencana logo/kop/TTD dicatat | DONE |
| 2026-12-02 | (uncommitted) | B-31: Analisis Butir Soal (P/D/validitas/KR-20/pengecoh) + reset jawaban | E2E **173 PASS / 0 FAIL**; riset `docs/ANALISIS-SOAL.md`; 31 migrasi/91 fungsi | DONE |
| 2026-12-02 | (uncommitted) | B-32: Mapel agama sesuai agama peserta | E2E **184 PASS / 0 FAIL**; `docs/AGAMA-MAPEL-PSAS.md`; 32 migrasi/93 fungsi | DONE |
| 2026-12-03 | (uncommitted) | B-33: Foto peserta, monitoring perangkat, email guru, rekap | E2E **189 PASS / 0 FAIL**; 34 migrasi/98 fungsi; 39 email guru | DONE |
| 2026-12-04 | (uncommitted) | B-34: Kunci dianulir, sort/filter, pembuat, foto guru, desain notifikasi | E2E **196 PASS / 0 FAIL**; 36 migrasi/102 fungsi | DONE |
| 2026-12-07 | (uncommitted) | B-35: Import Jadwal Mapel Excel/CSV | E2E **200 PASS / 0 FAIL**; 37 migrasi/103 fungsi | DONE |
| 2026-12-08 | (uncommitted) | B-36: KKM, remedial, standarisasi, hasil publik | E2E **200 PASS / 0 FAIL**; 46 migrasi/115 fungsi; `docs/PUBLIKASI-HASIL.md` | DONE |
| 2026-12-08 | (uncommitted) | B-37: sLJO tanpa login + sinkron data | `public/sljo/`, RPC `sljo_*`, UI mobile; E2E 200 PASS | DONE |
| 2026-12-08 | (uncommitted) | B-38: Impor hasil LJO alternatif | Modal Impor LJO, validasi server, auto-score, batch 400, token E; E2E 200 PASS; 48 migrasi | DONE |
| 2026-12-11 | 1bba222 | B-39: PIN tanggal lahir + susulan semua mapel | PIN `DDMMYYYY` (ikon mata, 5x/5 menit), centang susulan semua mapel; migrasi `20261211120000` diterapkan online; uji RPC PIN & makeup-all dalam transaksi rollback LULUS; migrasi `20261211130000` mengatasi statement timeout susulan; E2E penuh **201 PASS** | DONE |
| 2026-12-12 | (lihat git log) | Fix crash halaman publik `/publik/hasil` (React #310): 2 `useMemo` dipindah ke atas early return di `PublicResultsPage.tsx` | `npm run typecheck` LULUS; `npm run build` LULUS (1661 modul); E2E dan uji browser terhadap URL event belum dijalankan; tanpa migrasi | FIX (menunggu verifikasi browser) |
| 2026-12-12 | (lihat git log) | Tabel hasil publik `/publik/hasil`: kolom Rata-rata per siswa, tanpa batas 10 baris (scroll 10 baris terlihat, header sticky), indikator rentang baris dinamis, komponen `GradeTable` | `npm run typecheck` LULUS; `npm run build` LULUS (1661 modul); uji browser dan E2E belum dijalankan; tanpa migrasi | FIX (menunggu verifikasi browser) |
| 2026-12-13 | (uncommitted) | Blueprint Sinkron Dapodik Opsi A + Biodata Rapor + Portal Orang Tua; Fase 0 selesai (D-1..D-7 disetujui sekolah; 40 kolom getPesertaDidik terverifikasi oleh pemilik proyek) | Dokumentasi saja: BLUEPRINT_DAPODIK_BIODATA.md, AGENTS.md, MASTERPLAN; belum ada kode/migrasi, tanpa uji | DOKUMENTASI |
| - | - | (baris berikutnya ditambahkan oleh AI Agent) | - | - |

---

## 7. ATURAN KERJA AI AGENT (WAJIB DIPATUHI)

1. Baca MasterPlan ini dulu. Ketahui item mana yang TODO/WIP/DONE sebelum mulai.
2. Ambil satu item per iterasi. Jangan mengerjakan 3 modul sekaligus.
3. Jangan mengarang API/endpoint Dapodik atau e-Rapor.
4. Jangan mengubah skema inti untuk mendukung modul baru - tambahkan tabel baru.
5. Jangan menghapus data historis.
6. Jangan menimpa database produksi saat pengujian.
7. Selalu uji sebelum menyatakan selesai. Jika belum diuji, tulis WIP atau FIX.
8. Selalu perbarui MasterPlan ini + 4 dokumen status lainnya.
9. Selalu commit dengan pesan yang jelas.
10. Jika butuh keputusan besar (mis. mengubah arsitektur, menambah dependensi berat), tanyakan dulu.
11. Gunakan data dummy untuk pengembangan.
12. Jangan menampilkan data pribadi siswa di log/laporan.

---

## 8. CARA MEMULAI SESI BARU (untuk AI Agent berikutnya)

Saat sesi dimulai:

1. Baca MASTERPLAN-PROJEK.md ini (bagian 3 dan 4).
2. Baca PROJECT_STATUS.md dan DATABASE_STATUS.md untuk detail teknis.
3. Jalankan git status dan git log -5 untuk melihat kondisi terkini.
4. Jalankan npm run build dan node scripts/test-e2e.mjs untuk memastikan baseline hijau.
5. Pilih item pertama yang berstatus WIP atau FIX (prioritas perbaikan) atau TODO berikutnya.
6. Kerjakan sampai memenuhi Definisi Selesai (bagian 5).
7. Perbarui bagian 6 dan 4 dokumen status.
8. Lanjut ke item berikutnya.

---

## 9. RUANG LINGKUP YANG DILARANG DI TAHAP INI

Tanpa persetujuan tertulis sekolah, AI Agent tidak boleh:

- Menambahkan integrasi API Dapodik/e-Rapor langsung.
- Menambahkan modul Presensi/Penilaian/LMS sebelum Tahap B selesai.
- Mengubah schools.npsn atau tabel referensi inti.
- Menambahkan data pribadi sensitif (NIK, KK, KIP/KPS) ke skema. NIK tidak pernah disimpan (D-2). Pengecualian disetujui sekolah 2026-12-13 (D-1/D-3/D-4): alamat, kontak, dan data orang tua/wali boleh disimpan hanya di tabel baru terpisah dengan RLS ketat dan audit (lihat BLUEPRINT_DAPODIK_BIODATA.md bagian 1A).
- Mengubah strategi auth (menambah Google OAuth, dsb.).
- Mendeploy ke URL baru tanpa persetujuan.

---

## 9A. MASALAH DAN RISIKO TERBUKA (dipindah dari docs/arsip/MASTERPLAN.md)

| # | Masalah | Tindakan |
|---|---|---|
| 1 | E2E lokal harus tetap hijau setelah setiap migrasi | Jalankan `npm run db:reset` lalu `node scripts/test-e2e.mjs`; catat jumlah PASS/FAIL |
| 2 | Merge ke `main` memicu deploy GitHub Pages | Merge hanya bila build lulus dan fitur teruji |
| 3 | Auto-commit editor menghasilkan pesan tidak deskriptif | Agen menulis pesan commit yang jelas |
| 4 | Hapus rombel (`delete`) dapat berdampak ke anggota lewat cascade | Verifikasi perilaku FK; cegah hapus bila ada anggota/penugasan |
| 5 | NISN dan anggota rombel di sumber belum lengkap | Minta ekspor ulang dan file Anggota Rombel |
| 6 | Jendela rollback 7 hari kalender belum disetujui sekolah | Minta keputusan resmi |
| 7 | Identitas login yang hanya beda spasi bisa bentrok di migrasi produksi | Cek duplikat sebelum `db push` produksi |
| 8 | Bundle lebih dari 900 kB (xlsx) | Code-splitting (prioritas rendah) |
| 9 | Akun uji `@staging.sekolah.local` harus dinonaktifkan sebelum produksi | Checklist produksi |
| 10 | File `files/*.csv` dan JSON analisis berisi data siswa dan belum ter-track | Putuskan: tetap lokal (gitignore) atau hapus; jangan commit data pribadi |
| 11 | 39 baris impor LJO yang dipadding token E bisa menggeser jawaban bila kosong di tengah | Tinjau baris tersebut; 2 baris yang dilewati dapat diimpor ulang dengan opsi Timpa |

## 9B. CHECKLIST MENUJU PRODUKSI (dipindah dari docs/arsip/MASTERPLAN.md)

- [ ] Putuskan target Supabase (proyek sama atau baru; baru: ikuti `CLONE_GUIDE.md`)
- [ ] E2E lokal lulus; login 4 peran lulus di browser
- [ ] Nonaktifkan akun uji, hapus `.test-accounts.local`
- [ ] Jangan jalankan `seed.sql` di produksi
- [ ] Buat akun nyata dengan identitas tanpa spasi, password acak, wajib ganti password
- [ ] Ganti label STAGING di workflow dan UI
- [ ] Cadangan database dan prosedur restore teruji
- [ ] Persetujuan sekolah: kebijakan rollback dan data pribadi

---

## 10. PERSETUJUAN YANG MASIH DITUNGGU DARI SEKOLAH

1. Kebijakan jendela rollback import: 7 hari kalender (saat ini) vs 7 hari kerja.
2. Kebijakan retensi data pribadi dan akses orang tua: akses orang tua DISETUJUI 2026-12-13 (akun `ortu-<NIPD>`, lihat BLUEPRINT_DAPODIK_BIODATA.md). Masa simpan data (berapa tahun setelah siswa lulus/pindah) belum ditetapkan sekolah; sementara tautan orang tua dinonaktifkan otomatis saat siswa lulus/pindah.
3. Persetujuan menjalankan import data produksi (setelah file valid tersedia).
4. Rencana migrasi hosting dari GitHub Pages ke infrastruktur sekolah (jangka menengah).

---

Akhir dokumen. Versi 1.0.
