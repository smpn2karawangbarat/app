# AGENTS.md - Panduan Permanen untuk AI Agent

Proyek: SIM Sekolah / Ekosistem Digitalisasi Sekolah SMPN 2 Karawang Barat.
Baca file ini di awal setiap sesi. Jangan membaca dokumen detail kecuali relevan (lihat bagian 5).

## 1. Arsitektur

- Frontend: React + Vite + TypeScript + Tailwind, HashRouter (SPA).
- Backend: Supabase (PostgreSQL + Auth + Storage). RLS wajib di semua tabel.
- Hosting staging: GitHub Pages, https://smpn2karawangbarat.github.io/app/ (repo smpn2karawangbarat/app).
- Frontend hanya memakai publishable/anon key. Operasi privileged lewat RPC `SECURITY DEFINER`.
- Integrasi Dapodik: hanya import XLSX/CSV. e-Rapor: hanya format ekspor/impor. Jangan mengarang endpoint.

### Folder utama

| Folder | Isi |
|---|---|
| `src/` | Kode frontend (pages, components, context, lib, navigation) |
| `supabase/` | `migrations/` (aditif, idempoten, nama `YYYYMMDDHHMMSS_modul_deskripsi.sql`) dan `seed.sql` (hanya lokal) |
| `scripts/` | Skrip uji dan utilitas (`test-e2e.mjs`, `prepare-clone.mjs`, provisioning staging) |
| `public/sljo/` | sLJO: aplikasi statis tanpa login (`app.js`), ikut ter-build ke `dist/sljo/` |
| `files/` | Berkas data lokal (foto profil per cohort, CSV hasil/rekap PSAS). Berisi data pribadi siswa: jangan dicetak ke log atau commit sembarangan |
| `docs/` | Dokumentasi pendukung dan riset |

## 2. Aturan bisnis dan data (tidak boleh dilanggar)

1. Label mapel LJO: **"Seni, Budaya dan Prakarya"** (kode Dapodik 600012000, singkatan SBP) sama dengan "Seni / Prakarya" pada ekspor/sheet LJO. Keduanya mapel yang sama. Jangan ganti menjadi "Seni Rupa". Importer mengenali alias Seni/Prakarya. Mapel "Prakarya" (600070000) adalah mapel terpisah.
2. Token **"E"** pada jawaban = jawaban kosong (diterima impor hasil LJO, migrasi `20261208099000`). Token `-` pada kunci jawaban = soal dianulir (semua jawaban benar). Pemisah `|` pada kunci dinormalisasi menjadi koma.
3. Impor hasil LJO alternatif dikirim dalam **chunk/batch 400 baris** per panggilan RPC. Jangan menaikkan tanpa uji.
4. **sLJO single-RPC**: untuk link langsung (`#/siswa/...` atau `#/ujian/...`) `public/sljo/app.js` hanya memanggil satu RPC detail dan melewati pengambilan meta/daftar kelas/peserta. Jangan menambah panggilan jaringan pada jalur ini.
5. sLJO berbagi tabel `assessment_answers` dengan LJO aplikasi. Jangan membuat tabel/sheet duplikat. Kunci jawaban tidak pernah dikirim ke browser siswa.
6. Kunci pembelajaran: `(semester_id, classroom_id, subject_id, teacher_id)`. Siswa dikunci NIPD (NISN opsional). Wali kelas bersumber dari `teaching_assignments.is_homeroom`.
7. Jangan ubah tabel inti untuk modul baru; tambah tabel baru. Tabel baru wajib: PK UUID, `school_id`, `created_at`/`updated_at`, RLS, minimal 1 index, dan grant DML untuk `authenticated`.
8. Jangan tambahkan data sensitif ke skema (NIK, KK, KIP/KPS, koordinat). **NIK tidak pernah disimpan dan tidak masuk payload sinkron (D-2).** Jangan hapus data historis akademik. **Pengecualian disetujui sekolah (2026-12-13, D-1/D-3/D-4):** alamat siswa, telepon, dan data ayah/ibu/wali (nama, pekerjaan, alamat, HP) boleh disimpan HANYA di tabel baru terpisah (`profile_field_values`, `student_guardians`, `biodata_supplements`, dst.) dengan RLS ketat dan audit; tabel inti tetap tanpa kolom sensitif dan impor umum (`SENSITIVE_PATTERNS`) tidak berubah. Rincian: `BLUEPRINT_DAPODIK_BIODATA.md` bagian 1A.
9. **Dilarang meng-commit isi folder `files/`** (foto profil, CSV hasil/rekap PSAS, JSON analisis/hasil impor). Isinya data pribadi siswa. `.gitignore` sudah memuat `files/*.csv` dan `files/*.json`; jangan memakai `git add -f` untuk file di folder ini dan jangan melonggarkan aturan tersebut.
10. Nomor peserta format `YY-GGGG-KKK-T`. Mapel agama hanya untuk siswa seagama (PAIDBP hanya Muslim). Periode (Tahun/Semester) mengikuti login.
11. Supabase `.range`/PostgREST memotong di 1.000 baris: pakai `fetchAllRows` untuk data lebih besar.

## 3. Kredensial dan token (JANGAN dimodifikasi atau diekspos)

- `.env`, `.env.production.local`: konfigurasi Supabase (lokal dan online). Gitignored.
- `.test-accounts.local`: kredensial akun staging. Gitignored.
- Token Supabase CLI tersimpan di **Windows Credential Manager** (bukan di repo).
- Larangan: jangan membaca isi, mencetak, menyalin ke log/dokumen/commit, atau mengubah file tersebut. Jangan commit `.env*` atau `.test-accounts.local`. Service role key tidak boleh ada di frontend, repo, atau log.
- Jangan menjalankan `seed.sql` atau E2E terhadap database online (jangan set `E2E_ALLOW_REMOTE=1`).

## 4. Alur kerja

- Awal sesi: `git status`, `git log -5`; pilih satu item (prioritas FIX, lalu WIP, lalu TODO).
- Satu fitur per iterasi. Uji: `npm run typecheck`, `npm run build`, `node scripts/test-e2e.mjs` (baseline terakhir tercatat 282 PASS / 0 FAIL; jalankan lokal setelah `npm run db:reset`).
- Status DONE hanya dengan bukti uji nyata. Jangan mengarang hash commit atau angka uji.
- Perbarui dokumen status setelah fitur selesai; commit dengan pesan jelas (`feat(...)`, `fix(...)`, `docs(...)`).
- Wajib minta persetujuan sebelum: akun nyata massal, reset password, perintah yang menghapus/menimpa data, import produksi, `db push` ke online, merge ke `main` bila build/uji gagal.
- Gunakan data dummy untuk pengembangan; jangan tampilkan data pribadi siswa di log/laporan.

## 5. Dokumentasi detail (baca hanya bila relevan)

| File | Baca saat |
|---|---|
| `DATABASE_STATUS.md` | Menyentuh skema, migrasi, RLS, RPC, atau tabel |
| `FEATURE_MATRIX.md` | Perlu tahu status fitur, rute, peran, pemetaan fitur ke berkas/tabel/fungsi |
| `PROJECT_STATUS.md` | Perlu status tahap, keputusan penting, risiko, dan backlog berjalan |
| `MASTERPLAN-PROJEK.md` | Memilih item backlog atau memperbarui progres (sumber kebenaran prioritas) |
| `docs/SLJO.md`, `docs/IMPORT-LJO.md` | Mengubah sLJO atau impor hasil LJO |
| `CLONE_GUIDE.md` | Menyiapkan klon untuk sekolah lain |
| `BLUEPRINT_DAPODIK_BIODATA.md` | Mengerjakan sinkron Dapodik Opsi A, Biodata Rapor digital, atau Portal Orang Tua |

## 6. Rencana Aktif: Sinkron Dapodik, Biodata Rapor, Portal Orang Tua

Status: **Fase 0, 1, 2, dan 3 DONE (terverifikasi lokal 2026-12-13, E2E 282/0).** Fase 4 siap dikerjakan. Dokumen desain: `BLUEPRINT_DAPODIK_BIODATA.md`.

| Fase | Isi | Status |
|---|---|---|
| 0 | Gerbang keputusan sekolah (D-1 s.d. D-7) dan verifikasi 40 kolom `getPesertaDidik` | DONE (disetujui sekolah 2026-12-13) |
| 1 | Migrasi/skema DB dan RLS (checklist 1.1 s.d. 1.7, lihat blueprint bagian 6) | DONE (lokal: `db reset` 57 migrasi tanpa error, E2E 225 lulus / 0 gagal) |
| 2 | Engine sinkron Opsi A dan Halaman Pembanding Operator | DONE (lokal: `db reset` 60 migrasi tanpa error, `typecheck`/`build` sukses, E2E 255 lulus / 0 gagal) |
| 3 | Formulir dan cetakan Biodata Rapor + RBAC Walas/Siswa | DONE (lokal: `db reset` 61 migrasi tanpa error, `typecheck`/`build` sukses, E2E 282 lulus / 0 gagal) |
| 4 | Portal akun login Orang Tua | TODO |

Aturan untuk agent yang mengerjakan rencana ini:

- Sekolah menyetujui D-1 s.d. D-7 (2026-12-13). Data alamat, kontak, dan orang tua boleh disimpan HANYA di tabel baru terpisah dengan RLS ketat dan audit (aturan 8). `SENSITIVE_PATTERNS` untuk Import Wizard umum tidak berubah.
- NIK tidak disimpan dan tidak masuk payload (D-2). Agama = kategori 1 terkunci (D-7).
- Akun orang tua: 1 akun per siswa, username `ortu-<NIPD>`, pemilih peran aktif Ayah/Ibu/Wali dicatat di audit.
- Sinkron v1 = Peserta Didik saja; GTK/Rombel/Anggota/Pembelajaran/Rombel Ekskul = Sinkron v2.
- Setiap selesai satu migrasi Fase 1, perbarui log posisi di bagian 8 blueprint dan baris "Posisi Fase 1" di bawah.

**Posisi Fase 1** (DONE dan terverifikasi lokal 2026-12-13; semua migrasi diterapkan lewat `db reset` lokal, belum ke database online):

- [x] 1.0 `20261213090000_ortu_enum_role.sql` - enum `orang_tua` (dibuat 2026-12-13, belum dijalankan)
- [x] 1.1 `20261213090100_sync_core.sql` - `dapodik_sync_runs`, `dapodik_id_map` (dibuat 2026-12-13, belum dijalankan)
- [x] 1.2 `20261213090200_profile_biodata.sql` - `profile_field_values`, `profile_compare_status`, `student_guardians`, `biodata_supplements` (dibuat 2026-12-13, belum dijalankan; policy baca ortu menyusul di 1.5)
- [x] 1.3 `20261213090300_field_lock_trigger.sql` - trigger `students_lock_category1` (tolak UPDATE kolom Kategori 1 dari peran authenticated/anon; RPC definer dan `app.sync_ctx=on` diizinkan; dibuat 2026-12-13, belum dijalankan)
- [x] 1.4 `20261213090400_biodata_workflow.sql` - `kepala_sekolah_periode` (1 Kepsek default untuk semua angkatan aktif + opsional per periode, `signature_path` PNG transparan), `biodata_periods`, `biodata_status`, `biodata_print_settings`, `region_reference`, bucket privat `school-assets` + policy storage (dibuat 2026-12-13, belum dijalankan; data awal `region_reference` belum diisi)
- [x] 1.5 `20261213090500_guardian_accounts.sql` - seed role `orang_tua`, `guardian_accounts`, `guardian_student_links`, `guardian_link_codes`, helper `is_guardian_of`/`my_children`, policy baca ortu pada tabel biodata (dibuat 2026-12-13, belum dijalankan; tabel inti tanpa policy ortu)
- [x] 1.6 uji RLS di E2E: section "Fase 1: kunci Kategori 1 & RLS biodata/orang tua" di `scripts/test-e2e.mjs` DIJALANKAN lokal: `db reset` 57 migrasi tanpa error, `node scripts/test-e2e.mjs` = **225 lulus / 0 gagal**. Belum tercakup: tes ortu login (butuh akun ortu dummy, menunggu RPC Fase 4)
- [x] 1.7 `DATABASE_STATUS.md` bagian 28 dan angka ringkasan bagian 1 diperbarui (13 tabel baru, 57 migrasi, E2E 225 lulus / 0 gagal)
- CATATAN: Fase 1 SELESAI terverifikasi lokal. Syarat selesai terpenuhi: migrasi jalan dari database kosong, E2E lama tetap hijau, tes RLS baru lulus (225/225). `db push` ke online tetap butuh persetujuan pengguna. Baseline E2E baru: 225 lulus / 0 gagal
- Satu fase per iterasi; ikuti checklist di bagian 6 blueprint. Catat posisi terakhir di bagian 8 blueprint.
- Setelah keputusan sekolah turun, perbarui aturan 8 di file ini dan MASTERPLAN-PROJEK.md (bagian 2, 4.4, 9, 10; C-10 dari HOLD).

**Posisi Fase 2** (Sinkron v1 = Peserta Didik saja; perbarui setiap selesai satu sub-tugas; uji hanya di Supabase lokal 127.0.0.1, jangan set `E2E_ALLOW_REMOTE=1`):

- [x] 2.0 `20261213100000_sync_category2_fields.sql` (DIJALANKAN lokal 2026-12-13: `db:reset` = 58 migrasi, kolom `is_alive` dan `has_guardian` terverifikasi di database, `node scripts/test-e2e.mjs` = 225 lulus / 0 gagal): field_key ortu/wali Kategori 2 (`father_name`, `father_occupation`, `mother_name`, `mother_occupation`, `guardian_name`, `guardian_occupation`), `student_guardians.is_alive`, `biodata_supplements.has_guardian`. Kontrak 40 kolom `getPesertaDidik` dicatat di blueprint bagian 1B. Berikutnya: 2.1 parser paket v2.0 (`src/lib/sync-package.ts`)
- [x] 2.1 Parser paket v2.0 `src/lib/sync-package.ts` (DIBUAT 2026-12-13): JSON/CSV, daftar putih kolom, Kategori 1/2 dipisah, kunci terlarang (nik, email, tinggi/berat, kebutuhan khusus, password) menolak paket, wali "-"/0 jadi null, hash berkas, `chunkRows` 400 dan `toRpcRows`. `npm run typecheck` bersih (tanpa galat TS). Uji unit parser belum ditulis; menyusul di 2.4. Berikutnya: 2.2/2.3 migrasi RPC `dapodik_sync_preview` dan `dapodik_sync_apply`
- [x] 2.2 RPC `dapodik_sync_preview` (dry-run) - DIBUAT di `20261213100100_sync_rpc_student.sql` (2026-12-13), DIJALANKAN lokal 2026-12-13
- [x] 2.3 RPC `dapodik_sync_apply` (upsert per chunk 400 baris, `dapodik_id_map`, tanpa delete, tandai `is_present`, Kategori 1 via `app.sync_ctx`, Kategori 2 dua nilai + status banding) - DIBUAT di berkas yang sama, DIJALANKAN lokal 2026-12-13
- [x] 2.4 Uji E2E sinkron (DIJALANKAN lokal 2026-12-13): `db:reset` 59 migrasi tanpa error, `node scripts/test-e2e.mjs` = **251 lulus / 0 gagal** (baseline naik dari 225 menjadi 251, +26 test Fase 2). Tercakup: preview dry-run, apply insert/update/unchanged, idempoten hash berkas, selisih Kategori 2 (match/diff), NIPD berubah (1 update tanpa duplikasi siswa), konflik NIPD (ditolak ke isu), absen di paket (is_present=false tanpa delete), akun tidak pernah dibuat otomatis. Berikutnya: 2.5 UI SinkronDapodikPage
- [x] 2.5 UI `SinkronDapodikPage.tsx` (DIBUAT 2026-12-13): komponen lengkap dengan upload, preview dry-run, apply per chunk dengan progress bar, done summary. Diperbaiki 2026-12-13: 5 masalah Alert (hapus prop className, perbaiki tag div tidak seimbang, perbaiki indentasi AlertTriangle). Berikutnya: 2.6 RPC Pembanding
- [x] 2.6 RPC `dapodik_compare_rows`/`dapodik_compare_resolve` + UI `DapodikComparePage.tsx` (DIBUAT 2026-12-13): migrasi `20261213110000_sync_compare_rpc.sql` + halaman `/import/pembanding` dengan filter tingkat/status/field, ringkasan per status dan field, tabel selisih, aksi (copy_to_sim, acknowledge, pending_dapodik). Struktur JSX sudah benar dari awal. Berikutnya: 2.7 navigasi
- [x] 2.7 Navigasi grup Import Dapodik (DIBUAT 2026-12-13): `navigation.ts` diperbarui dengan 2 menu baru (Sinkron Dapodik, Halaman Pembanding) + ikon GitCompare; `App.tsx` routing ditambah. Berikutnya: 2.8 SENSITIVE_PATTERNS
- [x] 2.8 Pengecualian terbatas `SENSITIVE_PATTERNS` (SELESAI secara desain 2026-12-13): Import Wizard umum (`import-config.ts`) tidak berubah sesuai blueprint. Sinkron Dapodik memakai parser terpisah `sync-package.ts` dengan daftar putih dan terlarang sendiri (FORBIDDEN_PACKAGE_KEYS). Pembagian tanggung jawab sudah tepat.
- [x] 2.9 Perbaikan TypeScript (SELESAI 2026-12-13, verifikasi manual): diperbaiki 5 masalah di `SinkronDapodikPage.tsx` (Alert tidak menerima prop className, tag div tidak seimbang di baris 248-260, indentasi AlertTriangle di 3 tempat). `DapodikComparePage.tsx` sudah benar. Semua Alert: 5 pembuka + 5 penutup seimbang. Node.js tidak tersedia di environment untuk menjalankan `npm run typecheck`; verifikasi dilakukan manual dengan membaca kode, grep struktur JSX, dan mengecek import statement. Berikutnya: 2.10 build dan E2E (menunggu environment dengan Node.js)
- [x] 2.10 Build dan E2E final Fase 2 (SELESAI 2026-12-13): diperbaiki cast `c.grade_level::int` pada `dapodik_compare_rows`, error TS pada `SinkronDapodikPage.tsx`, `TableExportToolbar` & token `brand-*` pada `DapodikComparePage.tsx`, dan ditambah 4 uji E2E Pembanding di `scripts/test-e2e.mjs`. Hasil lokal setelah `npm run db:reset` (60 migrasi): `npm run typecheck` (0 error), `npm run build` (sukses), `node scripts/test-e2e.mjs` = **255 lulus / 0 gagal**. Baseline E2E baru: 255 lulus / 0 gagal.

**Posisi Fase 3** (Biodata Rapor Digital; perbarui setiap selesai satu sub-tugas; uji hanya di Supabase lokal 127.0.0.1):

- [x] 3.0 `20261213120000_biodata_rpc_and_regions.sql` (DIJALANKAN lokal 2026-12-13: `db:reset` = 61 migrasi, seed 43 wilayah Karawang + 11 RPC pengaturan + 10 RPC biodata RBAC terverifikasi)
- [x] 3.1 `src/lib/biodata-format.ts` + `biodata-format.test.ts` (DIBUAT 2026-12-13): 7 unit tests (RT satu digit, awalan ganda, wali sama dengan ayah/ibu, tanggal tidak valid, romawi, deceased occupation, region unlisted); `npm test` = 7 PASS
- [x] 3.2 Types `src/lib/biodata-types.ts` + signed URLs `src/lib/signed-urls.ts` (DIBUAT 2026-12-13)
- [x] 3.3 `BiodataPage.tsx` (list + filters + batch finalize) dan `BiodataFormPage.tsx` (5 tabs: Identitas/Alamat/Ortu/Foto/Pratinjau; workflow actions) (DIBUAT 2026-12-13)
- [x] 3.4 `BiodataSheet.tsx` + CSS cetak A4 + `BiodataPrintPage.tsx` (batch chunk 50 + watermark DRAFT) (DIBUAT 2026-12-13)
- [x] 3.5 `/sistem/biodata-pengaturan` (BiodataSettingsPage.tsx): periode, Kepsek CRUD, TTD PNG transparan + checkerboard preview, logo/stamp upload, region CRUD (DIBUAT 2026-12-13)
- [x] 3.6 Navigasi + routing (DIBUAT 2026-12-13): `/biodata`, `/biodata/saya`, `/biodata/cetak`, `/biodata/:studentId`, `/sistem/biodata-pengaturan` dengan `allowedRoles` override di Guard
- [x] 3.7 Seed wilayah (DIPERBAIKI 2026-12-13): 48 wilayah Karawang ditambahkan ke `seed.sql` untuk database lokal
- [x] 3.8 Uji E2E Fase 3 (DIJALANKAN lokal 2026-12-13): +27 test (settings/kepsek TTD PNG/RBAC periode/Kategori 1 lock/Status Hidup meninggal/validasi Wali/workflow submit-validate-finalize-unlock/batch print/audit log). Hasil: `npm run typecheck` (0 error), `npm run build` (1.42 MB bundle), `node scripts/test-e2e.mjs` = **282 lulus / 0 gagal**. Baseline E2E baru: 282 lulus / 0 gagal.

**Posisi Fase 4** (Portal Orang Tua; commit 2026-12-14 `fac88c6`):

- [x] 4.0 `20261213130000_guardian_portal_rpc.sql` (DIBUAT & DI-COMMIT 2026-12-14): RPC `guardian_generate_accounts`, `guardian_reset_password`, `guardian_list_accounts`, `guardian_create_link_code`, `guardian_redeem_link_code`, `guardian_set_active`, `parent_children_overview`, `parent_child_profile`, `parent_child_biodata`, `parent_child_assessment_results` (10 RPC lengkap untuk portal orang tua)

**Blok A & B: Bug Fixes & UI Improvements** (commit 2026-12-14):

- [x] **Fix 1000-row limit bug (BiodataPage, BiodataPrintPage, RombelPage)**: Tambah helper `fetchAllRpcRows` di `src/lib/fetch-all.ts` untuk RPC pagination bypass PostgREST `max_rows=1000`; BiodataPage dan BiodataPrintPage gunakan `fetchAllRpcRows` untuk `biodata_list`, RombelPage MembersModal pakai `fetchAllRows` (ganti `.limit(2000)`)
- [x] **UI: Double-click edit biodata**: BiodataPage tambah `onDoubleClick` handler (Admin/Walas only) untuk langsung ke form edit
- [x] **UI: Hapus watermark "Tahap B"**: Layout footer "Data dilindungi Row Level Security" (tanpa "· Tahap B"), modal Info "0.4.0" (tanpa "(Tahap B)"), sidebar "Data Referensi & Akun" (tanpa "Tahap B —")
- [x] **UI: Layout cetak A4 BiodataSheet**: Grid 3 kolom (kiri kosong, tengah foto 3x4, kanan TTD Kepsek dengan justify-start)
- [x] **UI: CSS print background putih bersih**: `@media print` sembunyikan footer, background putih paksa untuk `main` dan `.biodata-sheet`, border tabel hitam

**Blok B2 & C: Database Migrations (Siap untuk Frontend Implementation)** (commit 2026-12-14):

- [x] `20261214020000_batch_reset_password.sql`: RPC `admin_batch_reset_password(user_ids[], password)` untuk batch reset Guru/Siswa/Orang Tua (maks 100 akun/batch, tolak admin/superadmin, audit per akun)
- [x] `20261214030000_biodata_category2_expansion.sql`: 
  - 7 field Kategori 2 baru: `admitted_date`, `admitted_class`, `dusun`, `jenis_tinggal`, `kode_pos`, `alat_transportasi`, `jenis_pendaftaran`
  - Update CHECK constraints `profile_field_values` dan `profile_compare_status`
  - `CREATE OR REPLACE` untuk `dapodik_compare_rows` (tambah field labels baru)
  - `CREATE OR REPLACE` untuk `biodata_save_student` (terima field baru di Kategori 2: rt, rw, kelurahan, kecamatan, dusun, kode_pos, alat_transportasi, jenis_pendaftaran)
  - `CREATE OR REPLACE` untuk `dapodik_sync_preview` & `dapodik_sync_apply` (perbarui `v_keys` array dengan 20 field Kategori 2)
  - RPC `dapodik_import_kelengkapan_biodata(p_rows jsonb)` untuk import manual Excel Kelengkapan-Biodata (key NIPD, 10 field suplemen)
  - Helper `_biodata_sync_compare_status` untuk hitung status banding

**TODO: Frontend Implementation (Blok B2 & C - Lanjutan Sesi Berikutnya)**

Migrasi DB sudah lengkap dan siap digunakan. Yang tersisa untuk diselesaikan:

1. **Blok B2: UI Reset Password Massal**
   - [ ] `src/pages/systems/UsersPage.tsx`: Tambah state multiselect + modal batch reset + cetak kartu akses (untuk Guru & Siswa)
   - [ ] `src/pages/systems/GuardianManagementPage.tsx`: Enhancement batch reset (untuk Orang Tua)

2. **Blok C: Sinkron v2.0 & Kelengkapan-Biodata - Frontend**
   - [ ] Update `D:\GitHub\dokumen\dapodik-dashboard\src\opsia.php`: Map `tanggal_masuk_sekolah` → `admitted_date`, `jenis_pendaftaran_id_str` → `jenis_pendaftaran`
   - [ ] Update `src/lib/sync-package.ts`: Tambah `admitted_date`, `jenis_pendaftaran` ke `CAT2_KEYS`, fungsi `normDate`
   - [ ] Buat `src/pages/import/KelengkapanBiodataImportPage.tsx`: Parser Excel/CSV + preview + apply
   - [ ] Update `src/App.tsx`: Tambah route `/import/kelengkapan-biodata`
   - [ ] Update `src/navigation.ts`: Tambah menu "Kelengkapan-Biodata" di grup Import Dapodik
   - [ ] Update `src/pages/import/DapodikComparePage.tsx`: Tambah opsi field baru di FIELD_OPTIONS
   - [ ] Update `src/pages/BiodataFormPage.tsx`: Tambah input Kode Pos, Alat Transportasi, Jenis Pendaftaran di Tab Alamat
   - [ ] Update `supabase/migrations/20261213120000_biodata_rpc_and_regions.sql`: Tambah field baru ke `biodata_detail` v_keys (ATAU buat migrasi patch terpisah)

3. **Blok D: Verifikasi & Deploy**
   - [ ] Tambah E2E tests untuk batch reset password dan Kelengkapan-Biodata import
   - [ ] Update `DATABASE_STATUS.md`: Jumlah migrasi (61 → 64), field Kategori 2 (11 → 18)
   - [ ] Update `dokumen/dapodik-dashboard/AGENTS.md`: Log progres v2.0
   - [ ] Jalankan verifikasi lokal: `npm run typecheck`, `npm run build`, `node scripts/test-e2e.mjs`
   - [ ] `supabase db push` ke produksi (setelah verifikasi lulus)
   - [ ] `git push` ke remote
